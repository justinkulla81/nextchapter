'use server'

import { allowByIp, allowByTarget, DAY_MS, HOUR_MS, RATE_LIMITED_MESSAGE } from '@/lib/security/rate-limit'
import { signUpForRapidResponse, signUpForSeat } from '@/lib/higher-ed/rapid-response'
import { captureServerEvent } from '@/lib/posthog/server'
import { sendSignUpLink } from '@/lib/workforce/rapid-onboarding'

type SignUpResult = { error?: string; ok?: boolean; already?: boolean; emailed?: boolean; joined?: boolean }

// Onboarding starts from the sign-up (owner brief, 2026-12-21): the organization emails the person's own join link, which signs
// them in as that address and opens the question flow with the layoff filled in. Fail-soft: a mail problem never undoes a sign-up.
async function linkAfterSignUp(id: string, institutionId: string, email: string): Promise<{ emailed: boolean; joined: boolean }> {
  try {
    const r = await sendSignUpLink({ institutionId, rapidResponseId: id, email })
    return { emailed: r.sent, joined: r.joined }
  } catch (err) {
    console.error('[rapid] sign-up link', err)
    return { emailed: false, joined: false }
  }
}

// The public sign-up on a rapid-response page. No account needed; rate
// limited by network and by email so it can't be used to flood the roster.
export async function signUpRapid(slug: string, id: string, input: { cohortId: string; firstName: string; lastName: string; email: string; note: string }): Promise<SignUpResult> {
  const email = input.email.trim().toLowerCase()
  if (!input.firstName.trim()) return { error: 'Add your first name.' }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: 'Add an email we can reach you at.' }
  if (!(await allowByIp('rapid-signup', 10, HOUR_MS)) || !(await allowByTarget('rapid-signup-email', email, 5, DAY_MS))) return { error: RATE_LIMITED_MESSAGE }
  const r = await signUpForRapidResponse({ slug, id, cohortId: input.cohortId, firstName: input.firstName.trim().slice(0, 80), lastName: input.lastName.trim().slice(0, 80), email, note: input.note })
  if ('error' in r) return { error: r.error }
  const link = await linkAfterSignUp(id, r.institutionId, email)
  captureServerEvent(`rapid:${id}`, 'he_rapid_response_signup', { slug, rapidResponseId: id, cohortId: input.cohortId, already: r.already, ...link })
  return { ok: true, already: r.already, ...link }
}

// A layoff seat on a workforce org's offer: name and email only.
export async function claimSeat(slug: string, id: string, input: { firstName: string; lastName: string; email: string }): Promise<SignUpResult> {
  const email = input.email.trim().toLowerCase()
  if (!input.firstName.trim()) return { error: 'Add your first name.' }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: 'Add an email we can reach you at.' }
  if (!(await allowByIp('rapid-signup', 10, HOUR_MS)) || !(await allowByTarget('rapid-signup-email', email, 5, DAY_MS))) return { error: RATE_LIMITED_MESSAGE }
  const r = await signUpForSeat({ slug, id, firstName: input.firstName.trim().slice(0, 80), lastName: input.lastName.trim().slice(0, 80), email })
  if ('error' in r) return { error: r.error }
  const link = await linkAfterSignUp(id, r.institutionId, email)
  captureServerEvent(`rapid:${id}`, 'hub_layoff_seat_claimed', { slug, rapidResponseId: id, already: r.already, ...link })
  return { ok: true, already: r.already, ...link }
}
