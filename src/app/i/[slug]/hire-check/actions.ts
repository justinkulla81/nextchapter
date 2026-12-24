'use server'

import { saveHireCheck } from '@/lib/regions/apply-confirm-server'

// "Send my answer" on the monthly note's "Did you hire anyone through the board?" page. The signed link says which company and
// month; nothing is saved on opening it, so a mail scanner following the email's links answers nothing.
export async function submitHireCheck(slug: string, token: string, input: { answer: string; postingId: string | null; memberId: string | null; startMonth: string | null }) {
  return saveHireCheck(slug, token, {
    answer: typeof input?.answer === 'string' ? input.answer : '',
    postingId: typeof input?.postingId === 'string' && input.postingId ? input.postingId : null,
    memberId: typeof input?.memberId === 'string' && input.memberId ? input.memberId : null,
    startMonth: typeof input?.startMonth === 'string' && input.startMonth ? input.startMonth : null,
  })
}
