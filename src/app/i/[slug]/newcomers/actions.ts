'use server'

// The welcome page's requests to the organization: "Talk to <org>" (an introduction) and "Apply through <org>" (an application for
// one published incentive that the org marked as taking applications). Both are stored for the org's staff as a to-do with a
// one-business-day reply target (Talent Hub › Newcomer welcome) and handed to the org feed hook. The mover's "Am I eligible?"
// answers ride along; "keeping my remote job" puts them on the remote-worker track. Public: limited to 5 an hour per network and
// 3 a day per address, shared by both kinds.

import { prisma } from '@/lib/prisma'
import { getCurrentUser } from '@/lib/supabase/get-current-user'
import { captureServerEvent } from '@/lib/posthog/server'
import { allowByIp, allowByTarget, DAY_MS, HOUR_MS, RATE_LIMITED_MESSAGE } from '@/lib/security/rate-limit'
import { addBusinessDays, readAnswers, trackOf, validateIntro, type EligibilityAnswers } from '@/lib/newcomers/core'
import { isMissingColumn, isMissingTable, notifyOrgOfIntro } from '@/lib/newcomers/store'
import { heldFeatureOn } from '@/lib/workforce/held-features'
import { metroOptions } from '@/lib/market/area-costs'

export type IntroResult = { ok: boolean; message: string }

type Input = { name: string; email: string; note: string; fromCbsa: string | null; website: string; answers?: unknown }

async function submit(slug: string, input: Input, kind: 'intro' | 'application', resourceId: string | null): Promise<IntroResult> {
  const inst = await prisma.institution.findUnique({ where: { slug }, select: { id: true, name: true, programBrandName: true, enabledFeatures: true } })
  if (!inst) return { ok: false, message: 'This welcome page is no longer available.' }
  const orgName = inst.programBrandName ?? inst.name
  // A filled hidden field is a bot: say thanks, store nothing.
  if (input.website?.trim()) return { ok: true, message: `Thanks. ${orgName} will write back by email.` }
  const v = validateIntro(input)
  if (!v.ok) return { ok: false, message: v.error }
  let resource: { id: string; title: string } | null = null
  if (kind === 'application') {
    // On hold unless the organization turned it on (src/lib/workforce/held-features.ts).
    if (!heldFeatureOn(inst.enabledFeatures, 'newcomerApplyThrough')) return { ok: false, message: `Use "Talk to ${orgName}" below instead.` }
    try {
      resource = resourceId
        ? await prisma.newcomerResource.findFirst({ where: { id: resourceId, institutionId: inst.id, active: true, acceptsApplications: true }, select: { id: true, title: true } })
        : null
    } catch (err) {
      if (isMissingTable(err)) return { ok: false, message: 'Applications are being switched on. Try again in a few minutes, or use "Talk to" below.' }
      throw err
    }
    if (!resource) return { ok: false, message: `${orgName} is no longer taking applications for this one. Use "Talk to ${orgName}" below instead.` }
  }
  if (!(await allowByIp('newcomer-intro', 5, HOUR_MS)) || !(await allowByTarget('newcomer-intro', v.value.email, 3, DAY_MS))) return { ok: false, message: RATE_LIMITED_MESSAGE }
  const from = input.fromCbsa && /^\d{5}$/.test(input.fromCbsa) ? metroOptions().find((m) => m.code === input.fromCbsa) ?? null : null
  const answers: EligibilityAnswers = readAnswers(input.answers)
  const hasAnswers = Object.values(answers).some(Boolean)
  const track = trackOf(answers)
  const user = await getCurrentUser().catch(() => null)
  const now = new Date()
  const base = { institutionId: inst.id, name: v.value.name, email: v.value.email, note: v.value.note, fromCbsa: from?.code ?? null, fromName: from?.name ?? null, userId: user?.id ?? null }
  try {
    const row = await prisma.newcomerIntroRequest
      .create({
        data: { ...base, kind, resourceId: resource?.id ?? null, resourceTitle: resource?.title ?? null, answers: hasAnswers ? { ...answers } : undefined, track, replyBy: addBusinessDays(now, 1) },
        select: { id: true },
      })
      // Before the part-2 SQL: an introduction is still stored, without the answers; an application is not.
      .catch((err) => (isMissingColumn(err) && kind === 'intro' ? prisma.newcomerIntroRequest.create({ data: base, select: { id: true } }) : Promise.reject(err)))
    const distinct = user?.id ?? `newcomer-intro:${row.id}`
    const props = { orgId: inst.id, fromCbsa: from?.code ?? null, requestId: row.id, signedIn: !!user, hasNote: !!v.value.note, track, answered: hasAnswers }
    if (kind === 'application') captureServerEvent(distinct, 'newcomer_application_sent', { ...props, resourceId: resource!.id })
    else captureServerEvent(distinct, 'newcomer_intro_requested', props)
    await notifyOrgOfIntro({ institutionId: inst.id, requestId: row.id, name: v.value.name, fromName: from?.name ?? null, kind, resourceTitle: resource?.title ?? null, track }).catch(() => {})
  } catch (err) {
    if (isMissingTable(err)) return { ok: false, message: kind === 'application' ? 'Applications are being switched on. Try again in a few minutes.' : 'Introductions are being switched on. Try again in a few minutes.' }
    throw err
  }
  const first = v.value.name.split(' ')[0]
  return kind === 'application'
    ? { ok: true, message: `Sent, ${first}. ${orgName} has your application for ${resource!.title} and aims to write back to ${v.value.email} within one business day. The program decides who qualifies.` }
    : { ok: true, message: `Thanks, ${first}. ${orgName} has your request and aims to write back to ${v.value.email} within one business day.` }
}

export async function requestNewcomerIntroAction(slug: string, input: Input): Promise<IntroResult> {
  return submit(slug, input, 'intro', null)
}

export async function applyNewcomerIncentiveAction(slug: string, resourceId: string, input: Input): Promise<IntroResult> {
  return submit(slug, input, 'application', resourceId)
}
