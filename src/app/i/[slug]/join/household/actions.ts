'use server'

import { allowByIp, allowByTarget, DAY_MS, HOUR_MS, RATE_LIMITED_MESSAGE } from '@/lib/security/rate-limit'
import { signUpPartner } from '@/lib/workforce/household'
import { captureServerEvent } from '@/lib/posthog/server'

// A partner's sign-up on a participant's household link. No account needed yet; rate limited by network and by email,
// like the layoff seat sign-up.
export async function signUpHouseholdPartner(slug: string, token: string, input: { firstName: string; lastName: string; email: string }): Promise<{ error?: string; ok?: boolean }> {
  const email = input.email.trim().toLowerCase()
  if (!input.firstName.trim()) return { error: 'Add your first name.' }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: 'Add an email we can reach you at.' }
  if (!(await allowByIp('household-signup', 10, HOUR_MS)) || !(await allowByTarget('household-signup-email', email, 5, DAY_MS))) return { error: RATE_LIMITED_MESSAGE }
  const r = await signUpPartner({ slug, token, firstName: input.firstName.trim().slice(0, 80), lastName: input.lastName.trim().slice(0, 80), email })
  if ('error' in r) return { error: r.error }
  captureServerEvent(`household:${token.slice(0, 8)}`, 'household_partner_signed_up', { slug, already: r.already })
  return { ok: true }
}
