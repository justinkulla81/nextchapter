import 'server-only'
import { recordReferral } from '@/lib/candidates/referral'
import { prisma } from '@/lib/prisma'
import { createAdminClient } from '@/lib/supabase/admin'
import { normalizeEmail } from '@/lib/crm/sync-matching'
import { captureServerEvent } from '@/lib/posthog/server'
import { findCrmInviteMatches } from '@/lib/candidates/lead-source'
import { findEmailOwner } from '@/lib/crm/email-owner'

const MEMBERSHIP_PIPELINE_KEY = 'candidate_membership'

export interface CandidateSyncResult {
  personId: string
  personCreated: boolean
  opportunityCreated: boolean
  opportunityAdvanced: boolean
}

/**
 * Mirrors one real candidate into the CRM as a CrmPerson, and makes sure
 * they have a membership-upgrade opportunity that reflects their real
 * MembershipSubscription status.
 *
 * A CrmPerson is not exclusively a candidate — the same person can be a BD
 * contact, an investor, etc. — so this only ever adds the JOB_SEEKER role
 * and the membership pipeline on top of whatever else is already on the
 * record; it never replaces roles or touches unrelated opportunities.
 *
 * Returns null for sample/system/test candidates and for a candidate with
 * neither a name nor a resolvable email — nothing real to file a CRM row
 * under.
 */
export async function syncCandidateToCrm(candidateId: string): Promise<CandidateSyncResult | null> {
  const candidate = await prisma.candidateProfile.findUnique({
    where: { id: candidateId },
    select: {
      id: true,
      userId: true,
      firstName: true,
      lastName: true,
      isSampleData: true,
      isSystemAccount: true,
      membershipSubscription: { select: { status: true } },
    },
  })
  if (!candidate || candidate.isSampleData || candidate.isSystemAccount) return null

  // Real email lives in Supabase auth, not on CandidateProfile itself.
  const { data, error: authError } = await createAdminClient().auth.admin.getUserById(candidate.userId)
  // A failed lookup is not "no email": carrying on would file the candidate under their name alone, and
  // that second record is how Andrew Cantle ended up twice (2026-11-01). Stop; the next sync retries.
  if (authError || !data.user) {
    console.error('Candidate CRM sync skipped: could not read the account email', authError)
    return null
  }
  const email = normalizeEmail(data.user.email)
  const fullName = [candidate.firstName, candidate.lastName].filter(Boolean).join(' ').trim()
  if (!fullName && !email) return null

  let person = await prisma.crmPerson.findFirst({ where: { candidateId: candidate.id, deletedAt: null } })
  if (!person && email) {
    const owner = await findEmailOwner(email)
    if (owner) person = await prisma.crmPerson.findUnique({ where: { id: owner.id } })
  }

  // An exact email match to someone the admin invited is the referral itself —
  // no review needed to know how this candidate got here. A name-only
  // resemblance is flagged for review instead (findCrmInviteMatches below).
  if (person?.candidateInvitedAt) {
    await prisma.candidateProfile.updateMany({
      where: { id: candidate.id, OR: [{ leadSource: null }, { leadSourceSetBy: 'auto' }] },
      data: { leadSource: 'REFERRAL_ADMIN', leadSourceDetail: person.candidateInvitedBy ?? 'Invited from the CRM', leadSourceSetBy: 'invite', leadSourceSetAt: new Date() },
    })
    await recordReferral({ candidateId: candidate.id, kind: 'FOUNDER', channel: 'CRM_INVITE', setBy: 'invite', referrerName: person.candidateInvitedBy ?? 'Justin' })
  } else if (!person) {
    // The name is usually only known after the resume is read — which is
    // when this runs — so this is the reliable moment to look for invites.
    await findCrmInviteMatches(candidate.id).catch((e) => console.error('Failed to check CRM invites:', e))
  }

  let personCreated = false
  if (!person) {
    person = await prisma.crmPerson.create({
      data: {
        fullName: fullName || email || 'Unnamed candidate',
        firstName: candidate.firstName ?? null,
        lastName: candidate.lastName ?? null,
        email,
        emails: email ? [email] : [],
        candidateId: candidate.id,
        roles: ['JOB_SEEKER'],
        goals: ['MEMBERSHIP_UPGRADE'],
      },
    })
    personCreated = true
  } else {
    const patch: { candidateId?: string; email?: string; emails?: string[]; roles?: { push: 'JOB_SEEKER' }; goals?: { push: 'MEMBERSHIP_UPGRADE' } } = {}
    if (!person.candidateId) patch.candidateId = candidate.id
    // A candidate's record always carries the email they signed up with.
    if (email && !person.email) patch.email = email
    if (email && !person.emails.includes(email)) patch.emails = [...person.emails, email]
    if (!person.roles.includes('JOB_SEEKER')) patch.roles = { push: 'JOB_SEEKER' }
    if (!person.goals.includes('MEMBERSHIP_UPGRADE')) patch.goals = { push: 'MEMBERSHIP_UPGRADE' }
    if (Object.keys(patch).length > 0) {
      person = await prisma.crmPerson.update({ where: { id: person.id }, data: patch })
    }
  }

  const pipeline = await prisma.crmPipeline.findUniqueOrThrow({
    where: { key: MEMBERSHIP_PIPELINE_KEY },
    select: { id: true, stages: { select: { id: true, key: true, isWon: true, isLost: true } } },
  })
  const stage = (key: string) => pipeline.stages.find((s) => s.key === key)!

  const status = candidate.membershipSubscription?.status ?? null
  const startingStage = status === 'ACTIVE' ? stage('won') : status ? stage('dormant') : stage('identified')

  const existingOpp = await prisma.crmOpportunity.findFirst({
    where: { pipelineId: pipeline.id, primaryPersonId: person.id },
    select: { id: true, stageId: true },
  })

  let opportunityCreated = false
  let opportunityAdvanced = false

  if (!existingOpp) {
    await prisma.crmOpportunity.create({
      data: {
        pipelineId: pipeline.id,
        stageId: startingStage.id,
        primaryPersonId: person.id,
        title: `${person.fullName} — membership`,
        outcome: startingStage.isWon ? 'WON' : startingStage.isLost ? 'LOST' : 'OPEN',
        closedAt: startingStage.isWon || startingStage.isLost ? new Date() : null,
      },
    })
    opportunityCreated = true
  } else {
    // Only ever move the stage on an objective fact (a real subscription
    // state), and never backwards over a stage the admin set by hand while
    // actually working the deal — a nightly re-sync must not fight a
    // manual judgment call.
    const currentKey = pipeline.stages.find((s) => s.id === existingOpp.stageId)?.key
    let target: typeof startingStage | null = null
    if (status === 'ACTIVE' && currentKey !== 'won') target = stage('won')
    else if ((status === 'LAPSED' || status === 'CANCELLED') && currentKey === 'won') target = stage('dormant')

    if (target) {
      await prisma.crmOpportunity.update({
        where: { id: existingOpp.id },
        data: {
          stageId: target.id,
          outcome: target.isWon ? 'WON' : target.isLost ? 'LOST' : 'OPEN',
          closedAt: target.isWon || target.isLost ? new Date() : null,
        },
      })
      await prisma.crmActivity.create({
        data: {
          type: 'STAGE_CHANGED', direction: 'INTERNAL', opportunityId: existingOpp.id, personId: person.id,
          subject: `Membership status changed → ${target.key}`, isAutoLogged: true,
        },
      })
      opportunityAdvanced = true
    }
  }

  captureServerEvent('system', 'crm_candidate_synced', { candidateId, personId: person.id, personCreated, opportunityCreated, opportunityAdvanced })
  return { personId: person.id, personCreated, opportunityCreated, opportunityAdvanced }
}
