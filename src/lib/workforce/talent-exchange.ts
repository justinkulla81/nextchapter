// Talent exchange (owner, 2026-12-21; rules in member-loops.ts): people a member company laid off who switched it on are
// shown first, without their names, to the other member companies hiring in their field, inside the Employer view. An
// "Interested" is a DossierIntroRequest, the same yes-or-no the member already answers for Dossier intros; the person
// sees the company's contact and the company sees the person's name and email only after a yes.
//
// Data use: one bounded read per Hiring tab view (at most EXCHANGE_TAKE narrow rows: ids, function, years, skills;
// ~1 KB each), plus counts for the organization. Tens of views a day: well under 0.01 GB a day.
//
// Fail-soft: the TALENT_EXCHANGE consent value is added by prisma/manual/2026-12-21-member-loops.sql. Until it runs,
// every read here answers "nobody has switched it on" instead of throwing.

import 'server-only'
import { prisma } from '@/lib/prisma'
import { inferFunctionFromTitle } from '@/lib/jobs/infer-job-function'
import { visibleIdsForInstitution } from '@/lib/plans/visible-members'
import { EMPLOYER_TAG } from '@/lib/higher-ed/employers'
import { sendCampaign } from '@/lib/higher-ed/outreach'
import { cardSkills, exchangeListFor, hiringFields, type ExchangePerson } from './member-loops'

export const EXCHANGE_SCOPE = 'TALENT_EXCHANGE' as const
const EXCHANGE_TAKE = 300

function appUrl(): string {
  return process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'
}

/** The member's own choice: off unless their newest row says on. Null when the consent value isn't in the database yet. */
export async function exchangeChoice(memberId: string): Promise<boolean | null> {
  try {
    const row = await prisma.institutionConsent.findFirst({ where: { memberId, scope: EXCHANGE_SCOPE }, orderBy: { changedAt: 'desc' }, select: { granted: true } })
    return row ? row.granted : false
  } catch {
    return null
  }
}

/** Whether a member has answered at all (so the home card asks once). */
export async function exchangeAnswered(memberId: string): Promise<boolean> {
  try {
    return (await prisma.institutionConsent.count({ where: { memberId, scope: EXCHANGE_SCOPE } })) > 0
  } catch {
    return true // the value isn't there yet: don't ask
  }
}

async function poolMembers(institutionId: string) {
  const visible = await visibleIdsForInstitution(institutionId)
  try {
    const rows = await prisma.institutionMember.findMany({
      where: {
        institutionId,
        ...(visible ? { id: { in: visible } } : {}),
        affiliation: 'PARTICIPANT',
        status: { in: ['CLAIMED', 'ACTIVE'] },
        memberCompanyId: { not: null },
        candidateId: { not: null },
        consents: { some: { scope: EXCHANGE_SCOPE } },
      },
      orderBy: { claimedAt: 'desc' },
      take: EXCHANGE_TAKE,
      select: {
        id: true,
        memberCompanyId: true,
        claimedAt: true,
        lastKnownTitle: true,
        consents: { where: { scope: EXCHANGE_SCOPE }, orderBy: { changedAt: 'desc' }, take: 1, select: { granted: true } },
        candidate: { select: { targetFunction: true, primaryFunction: true, yearsExperience: true, confirmedSkillsHave: true, resumeKeywords: true } },
      },
    })
    return rows.filter((r) => r.consents[0]?.granted)
  } catch {
    return []
  }
}

function toPerson(r: Awaited<ReturnType<typeof poolMembers>>[number]): ExchangePerson {
  const c = r.candidate
  return {
    memberId: r.id,
    fromCompanyId: r.memberCompanyId,
    roleFamily: c?.targetFunction || c?.primaryFunction || (r.lastKnownTitle ? inferFunctionFromTitle(r.lastKnownTitle) : null),
    years: c?.yearsExperience ?? null,
    skills: cardSkills(c?.confirmedSkillsHave ?? [], c?.resumeKeywords ?? []),
    joinedAt: r.claimedAt,
  }
}

/**
 * The anonymous list for one hiring member company. People already on its named Dossier list (they share their Dossier
 * with names) are left off, so a card can't be matched to a name on the same page.
 */
export async function exchangeFor(args: { institutionId: string; companyId: string | null; employerProfileId: string | null; excludeMemberIds: string[] }) {
  const [pool, roles] = await Promise.all([
    poolMembers(args.institutionId),
    args.employerProfileId
      ? prisma.exclusiveJobPosting.findMany({
          where: { institutionScopeId: args.institutionId, addedBy: `${EMPLOYER_TAG}${args.employerProfileId}`, archivedAt: null },
          orderBy: { createdAt: 'desc' },
          take: 50,
          select: { title: true },
        })
      : Promise.resolve([]),
  ])
  const skip = new Set(args.excludeMemberIds)
  const fields = hiringFields(
    roles.map((r) => r.title),
    inferFunctionFromTitle,
  )
  const people = exchangeListFor(
    pool.filter((r) => !skip.has(r.id)).map(toPerson),
    { companyId: args.companyId, fields },
  )
  return { fields, people }
}

/** A hiring member company says "Interested": the person is asked by email and on their page. */
export async function sendInterest(args: { institutionId: string; employerProfileId: string; companyId: string | null; memberId: string; requestedBy: string }) {
  const pool = await poolMembers(args.institutionId)
  const p = pool.find((r) => r.id === args.memberId)
  if (!p) return { error: 'This person no longer shares their profile with member companies.' }
  if (args.companyId && p.memberCompanyId === args.companyId) return { error: 'This person was at your company.' }
  const existing = await prisma.dossierIntroRequest.findUnique({
    where: { employerProfileId_memberId: { employerProfileId: args.employerProfileId, memberId: args.memberId } },
    select: { status: true },
  })
  if (existing) return { error: existing.status === 'DECLINED' ? 'They said no to an earlier request.' : 'You already said you’re interested.' }
  const [req, company, inst] = await Promise.all([
    prisma.dossierIntroRequest.create({
      data: { institutionId: args.institutionId, employerProfileId: args.employerProfileId, memberId: args.memberId, requestedBy: args.requestedBy },
      select: { id: true },
    }),
    prisma.employerProfile.findUniqueOrThrow({ where: { id: args.employerProfileId }, select: { companyName: true } }),
    prisma.institution.findUniqueOrThrow({ where: { id: args.institutionId }, select: { slug: true } }),
  ])
  await sendCampaign({
    institutionId: args.institutionId,
    type: 'CUSTOM',
    subject: '{{company}} is interested in you',
    body: `Hi {{firstName}},

{{company}}, a {{college}} member company that is hiring, saw your profile without your name and would like to talk.

Say yes or no on your {{college}} page. They see your name and email only if you say yes, and you see who to contact there: {{link}}

{{college}}`,
    createdBy: args.requestedBy,
    recipients: [{ memberId: args.memberId, extra: { company: company.companyName } }],
    linkFor: () => `${appUrl()}/i/${inst.slug}/candidate`,
  }).catch((err) => console.error('[talent-exchange] interest email', err))
  return { id: req.id }
}

/** What the company sees on each card it asked about: waiting, a no, or the person's name and email after a yes. */
export async function interestStatus(employerProfileId: string | null, memberIds: string[]) {
  if (!employerProfileId || !memberIds.length) return new Map<string, { status: string; name: string | null; email: string | null }>()
  const rows = await prisma.dossierIntroRequest.findMany({
    where: { employerProfileId, memberId: { in: memberIds } },
    select: { memberId: true, status: true, member: { select: { email: true, firstName: true, lastName: true } } },
  })
  return new Map(
    rows.map((r) => [
      r.memberId,
      r.status === 'ACCEPTED'
        ? { status: r.status, name: [r.member.firstName, r.member.lastName].filter(Boolean).join(' ') || null, email: r.member.email }
        : { status: r.status, name: null, email: null },
    ]),
  )
}

/** The member side, after a yes: who to contact at each company that asked. */
export async function acceptedContacts(institutionId: string, memberId: string) {
  const rows = await prisma.dossierIntroRequest.findMany({
    where: { memberId, institutionId, status: 'ACCEPTED' },
    orderBy: { respondedAt: 'desc' },
    take: 10,
    select: { id: true, employerProfileId: true, employerProfile: { select: { companyName: true, contactName: true } } },
  })
  if (!rows.length) return []
  const companies = await prisma.memberCompany.findMany({
    where: { institutionId, employerProfileId: { in: rows.map((r) => r.employerProfileId) } },
    select: { employerProfileId: true, name: true, contactName: true, contactEmail: true },
  })
  const by = new Map(companies.map((c) => [c.employerProfileId, c]))
  return rows.map((r) => {
    const c = by.get(r.employerProfileId)
    return { id: r.id, company: c?.name ?? r.employerProfile.companyName, contactName: c?.contactName ?? r.employerProfile.contactName ?? null, contactEmail: c?.contactEmail ?? null }
  })
}

/** Whether an accepted request was a talent-exchange one: the person is in the exchange and was laid off by a member company. */
export async function isExchangeMember(memberId: string): Promise<boolean> {
  const m = await prisma.institutionMember.findUnique({ where: { id: memberId }, select: { memberCompanyId: true } })
  return !!m?.memberCompanyId && (await exchangeChoice(memberId)) === true
}

/** The organization's view: counts only, each shown once it reaches 10 (exchangeCell). */
export async function exchangeTotals(institutionId: string) {
  const pool = await poolMembers(institutionId)
  const ids = pool.map((p) => p.id)
  const [asked, accepted] = ids.length
    ? await Promise.all([
        prisma.dossierIntroRequest.count({ where: { institutionId, memberId: { in: ids } } }),
        prisma.dossierIntroRequest.count({ where: { institutionId, memberId: { in: ids }, status: 'ACCEPTED' } }),
      ])
    : [0, 0]
  return { optedIn: pool.length, asked, accepted }
}
