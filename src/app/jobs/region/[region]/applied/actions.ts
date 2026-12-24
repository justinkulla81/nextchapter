'use server'

import { answerSubscriberAsk } from '@/lib/regions/apply-confirm-server'

// "Yes, I applied" / "No" on the alert email's "Did you apply?" page. The signed link says which job; nothing is saved on opening
// it, so a mail scanner following the email's links answers nothing.
export async function submitApplyAnswer(token: string, answer: string): Promise<{ ok: true } | { ok: false; error: string }> {
  if (typeof token !== 'string' || typeof answer !== 'string') return { ok: false, error: 'Pick Yes or No.' }
  return answerSubscriberAsk(token, answer)
}
