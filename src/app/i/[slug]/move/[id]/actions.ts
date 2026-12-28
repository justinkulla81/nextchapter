'use server'

import { answerEmployerConfirmation, answerMover, type MoverAnswerInput, type MoverAnswerResult } from '@/lib/workforce/move-verification-data'
import { isEmployerAnswer } from '@/lib/workforce/move-verification'

// "Send my answers" on a mover check-in page. The signed link proves which check-in it is; nothing is recorded on page load, so a
// link scanner opening the email's links cannot answer for anyone.
export async function submitMoverAnswer(slug: string, id: string, sig: string, input: MoverAnswerInput): Promise<MoverAnswerResult> {
  return answerMover(slug, id, sig, {
    moved: typeof input.moved === 'string' ? input.moved : null,
    job: typeof input.job === 'string' ? input.job : null,
    zip: typeof input.zip === 'string' ? input.zip : null,
    county: typeof input.county === 'string' ? input.county : null,
    employer: typeof input.employer === 'string' ? input.employer : null,
    startMonth: typeof input.startMonth === 'string' ? input.startMonth : null,
    employerConsent: input.employerConsent === true,
  })
}

// The employer's one question, on its own signed link.
export async function submitEmployerAnswer(slug: string, id: string, sig: string, answer: string): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!isEmployerAnswer(answer)) return { ok: false, error: 'Pick Yes, No or Not sure.' }
  return answerEmployerConfirmation(slug, id, sig, answer)
}
