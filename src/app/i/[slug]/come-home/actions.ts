'use server'

import { getCurrentUser } from '@/lib/supabase/get-current-user'
import { captureServerEvent } from '@/lib/posthog/server'
import { allowByIp, allowByTarget, DAY_MS, HOUR_MS, RATE_LIMITED_MESSAGE } from '@/lib/security/rate-limit'
import { signUpComeHome, type ComeHomeSignUp } from '@/lib/alumni/come-home-server'

// "Send me my link" on the Come home page. Public: limited to 10 an hour per network and 3 a day per address.
export async function comeHomeSignUpAction(slug: string, key: string, input: { firstName: string; lastName: string; email: string; website: string }): Promise<ComeHomeSignUp> {
  if (input.website?.trim()) return { ok: true, emailed: true } // a field people cannot see: a bot filled it
  const email = input.email.trim().toLowerCase().slice(0, 200)
  const firstName = input.firstName.trim().slice(0, 80)
  if (!firstName) return { ok: false, error: 'Add your first name.' }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, error: 'Add an email you read.' }
  if (!(await allowByIp('come-home-signup', 10, HOUR_MS)) || !(await allowByTarget('come-home-signup', email, 3, DAY_MS))) return { ok: false, error: RATE_LIMITED_MESSAGE }
  const user = await getCurrentUser().catch(() => null)
  const r = await signUpComeHome({ orgSlug: slug, key, firstName, lastName: input.lastName.trim().slice(0, 80), email, signedInEmail: user?.email ?? null })
  captureServerEvent(user?.id ?? `come-home:${key}`, 'come_home_signup', { slug, campaignLink: key, ok: r.ok, emailed: r.ok ? r.emailed : false, signedIn: !!user })
  return r
}
