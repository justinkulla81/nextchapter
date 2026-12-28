'use server'

// The alum's own actions in the Candidate workspace (HE-06): sharing
// choices, "I'm in transition", "I got a job". Each acts only on the signed-in
// person's own membership at this college.

import { revalidatePath } from 'next/cache'
import type { InstitutionConsentScope } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { requireWorkspace } from '@/lib/higher-ed/access'
import { setConsent } from '@/lib/higher-ed/join'
import { setNameChoice } from '@/lib/workforce/help-request'
import { closeTransitionFlag, graceDaysFrom, openTransitionFlag, reportNewJob } from '@/lib/higher-ed/transition'
import { captureServerEvent } from '@/lib/posthog/server'
import { applyJourneyChange } from '@/lib/journey/apply'
import { syncVentureFlags } from '@/lib/higher-ed/ventures'

const SCOPES: InstitutionConsentScope[] = ['SHARE_ENGAGEMENT', 'SHARE_OUTCOME', 'SHARE_SEARCH_DETAIL_WITH_CAREER', 'SHARE_DOSSIER_WITH_EMPLOYERS', 'SHARE_NEEDS', 'SHARE_VENTURE', 'TALENT_EXCHANGE', 'SHARE_NAME']
const PREVIEW = 'This is a preview: there’s no member record behind it, so nothing was saved.'

async function me(slug: string) {
  const ctx = await requireWorkspace(slug, 'candidate')
  if (!ctx.memberId) return { ctx, member: null }
  const member = await prisma.institutionMember.findUnique({
    where: { id: ctx.memberId },
    select: { id: true, candidateId: true, institution: { select: { enabledFeatures: true } } },
  })
  return { ctx, member }
}

export async function setMyConsent(slug: string, scope: string, granted: boolean, source: 'privacy' | 'home' = 'privacy'): Promise<{ error?: string }> {
  if (!SCOPES.includes(scope as InstitutionConsentScope)) return { error: 'Unknown setting. Reload the page.' }
  const { ctx, member } = await me(slug)
  if (!member) return { error: PREVIEW }
  // "Let <org> see my name and follow up with me": the member row's anonymous flag, the history row, and on yes with a move a Relocator case.
  if (scope === 'SHARE_NAME') {
    const r = await setNameChoice({ memberId: member.id, share: granted, source: 'privacy', distinctId: ctx.userId }).catch(() => null)
    if (!r?.ok) return { error: 'That setting isn’t available for your membership. Reload the page.' }
    revalidatePath(`/i/${slug}/candidate`, 'layout')
    return {}
  }
  try {
    await setConsent(member.id, scope as InstitutionConsentScope, granted)
  } catch (err) {
    // TALENT_EXCHANGE arrives with prisma/manual/2026-12-21-member-loops.sql; before that the write is refused.
    console.error('[consent] write', scope, err)
    return { error: 'That setting isn’t available yet. Try again later.' }
  }
  captureServerEvent(ctx.userId, 'he_consent_changed', { institutionId: ctx.institution.id, scope, granted })
  if (scope === 'TALENT_EXCHANGE') captureServerEvent(ctx.userId, 'talent_exchange_opt_in', { institutionId: ctx.institution.id, memberId: member.id, granted, source })
  // The entrepreneurship center's list follows this switch at once, both ways (a few rows for one institution).
  if (scope === 'SHARE_VENTURE' || scope === 'SHARE_OUTCOME') await syncVentureFlags(ctx.institution.id).catch((err) => console.error('[ventures] sync after consent', err))
  revalidatePath(`/i/${slug}/candidate`, 'layout')
  return {}
}

export async function markInTransition(slug: string): Promise<{ error?: string }> {
  const { ctx, member } = await me(slug)
  if (!member) return { error: PREVIEW }
  const r = await openTransitionFlag(member.id, 'SELF_REPORTED')
  if (r.created) captureServerEvent(ctx.userId, 'he_transition_reported', { institutionId: ctx.institution.id })
  // Same change as "I was laid off" anywhere else in NextChapter (src/lib/journey).
  if (member.candidateId) await applyJourneyChange(member.candidateId, { journey: 'LAID_OFF', stage: 'APPLYING', source: 'COLLEGE' })
  revalidatePath(`/i/${slug}`, 'layout')
  return {}
}

export async function closeMyTransition(slug: string): Promise<{ error?: string }> {
  const { ctx, member } = await me(slug)
  if (!member) return { error: PREVIEW }
  if (await closeTransitionFlag(member.id)) captureServerEvent(ctx.userId, 'he_transition_closed', { institutionId: ctx.institution.id })
  // Closing the flag is this college's own status. It doesn't pause the member's
  // search: their coach, outplacement and plan keep going (src/lib/affiliations).
  revalidatePath(`/i/${slug}`, 'layout')
  return {}
}

export type JobFormState = { error?: string; ok?: boolean } | null

export async function reportMyJob(slug: string, _prev: JobFormState, formData: FormData): Promise<JobFormState> {
  const { ctx, member } = await me(slug)
  if (!member?.candidateId) return { error: PREVIEW }
  const companyName = String(formData.get('companyName') ?? '').trim()
  const title = String(formData.get('title') ?? '').trim()
  const start = String(formData.get('startDate') ?? '').trim()
  if (!companyName || !title) return { error: 'Add the employer and your title.' }
  const startDate = /^\d{4}-\d{2}-\d{2}$/.test(start) ? new Date(`${start}T00:00:00Z`) : null
  const helped = formData.get('helped')
  const r = await reportNewJob({
    memberId: member.id,
    candidateId: member.candidateId,
    companyName,
    title,
    startDate,
    helpedByInstitution: helped === 'yes' ? true : helped === 'no' ? false : null,
    shareMilestone: formData.get('shareMilestone') === 'on',
    graceDays: graceDaysFrom(member.institution.enabledFeatures),
  })
  await applyJourneyChange(member.candidateId, { stage: 'LANDED', source: 'COLLEGE', note: `${title} at ${companyName}` })
  captureServerEvent(ctx.userId, 'he_new_job_reported', {
    institutionId: ctx.institution.id,
    outcomeReportId: r.outcomeReportId,
    helped: helped ?? null,
    flagMoved: r.flagMoved,
  })
  revalidatePath(`/i/${slug}`, 'layout')
  return { ok: true }
}
