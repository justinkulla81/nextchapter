'use server'

// The welcome page's "Talk to <org>" request: stored for the organization's staff as a to-do (Talent Hub › Newcomer welcome),
// and handed to the organization feed hook. Public: limited to 5 an hour per network and 3 a day per address.

import { prisma } from '@/lib/prisma'
import { getCurrentUser } from '@/lib/supabase/get-current-user'
import { captureServerEvent } from '@/lib/posthog/server'
import { allowByIp, allowByTarget, DAY_MS, HOUR_MS, RATE_LIMITED_MESSAGE } from '@/lib/security/rate-limit'
import { validateIntro } from '@/lib/newcomers/core'
import { isMissingTable, notifyOrgOfIntro } from '@/lib/newcomers/store'
import { metroOptions } from '@/lib/market/area-costs'

export type IntroResult = { ok: boolean; message: string }

export async function requestNewcomerIntroAction(slug: string, input: { name: string; email: string; note: string; fromCbsa: string | null; website: string }): Promise<IntroResult> {
  const inst = await prisma.institution.findUnique({ where: { slug }, select: { id: true, name: true } })
  if (!inst) return { ok: false, message: 'This welcome page is no longer available.' }
  // A filled hidden field is a bot: say thanks, store nothing.
  if (input.website?.trim()) return { ok: true, message: `Thanks. ${inst.name} will write back by email.` }
  const v = validateIntro(input)
  if (!v.ok) return { ok: false, message: v.error }
  if (!(await allowByIp('newcomer-intro', 5, HOUR_MS)) || !(await allowByTarget('newcomer-intro', v.value.email, 3, DAY_MS))) return { ok: false, message: RATE_LIMITED_MESSAGE }
  const from = input.fromCbsa && /^\d{5}$/.test(input.fromCbsa) ? metroOptions().find((m) => m.code === input.fromCbsa) ?? null : null
  const user = await getCurrentUser().catch(() => null)
  try {
    const row = await prisma.newcomerIntroRequest.create({
      data: { institutionId: inst.id, name: v.value.name, email: v.value.email, note: v.value.note, fromCbsa: from?.code ?? null, fromName: from?.name ?? null, userId: user?.id ?? null },
      select: { id: true },
    })
    captureServerEvent(user?.id ?? `newcomer-intro:${row.id}`, 'newcomer_intro_requested', { orgId: inst.id, fromCbsa: from?.code ?? null, requestId: row.id, signedIn: !!user, hasNote: !!v.value.note })
    await notifyOrgOfIntro({ institutionId: inst.id, requestId: row.id, name: v.value.name, fromName: from?.name ?? null }).catch(() => {})
  } catch (err) {
    if (isMissingTable(err)) return { ok: false, message: `Introductions are being switched on. Try again in a few minutes.` }
    throw err
  }
  return { ok: true, message: `Thanks, ${v.value.name.split(' ')[0]}. ${inst.name} has your request and will write back to ${v.value.email}.` }
}
