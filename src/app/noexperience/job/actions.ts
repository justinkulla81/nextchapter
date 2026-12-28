'use server'

import { prisma } from '@/lib/prisma'
import { captureServerEvent } from '@/lib/posthog/server'
import { verifyEmployedReportToken } from '@/lib/crucible/weekly-token'

export type EmployedFromEmailResult = { ok?: boolean; error?: string } | undefined

// The weekly email's "Got a job? Tell us" link. Recorded on the button press, never on the page load (mail scanners open links).
// Marks the attempt the email was sent for; the partner dashboard reads any attempt in the chain.
export async function reportEmployedFromEmail(token: string, _prev: EmployedFromEmailResult): Promise<EmployedFromEmailResult> {
  const sessionId = verifyEmployedReportToken(token)
  if (!sessionId) return { error: 'This link is not valid. Open the latest weekly email and use its link.' }
  const session = await prisma.crucibleSession.findUnique({ where: { id: sessionId }, select: { id: true, candidateId: true, cohortId: true, employedReportedAt: true } })
  if (!session) return { error: 'We could not find your challenge. Open the latest weekly email and use its link.' }
  if (!session.employedReportedAt) {
    await prisma.crucibleSession.update({ where: { id: session.id }, data: { employedReportedAt: new Date() } })
    captureServerEvent(session.candidateId ?? session.id, 'crucible_employment_reported', { sessionId: session.id, via: 'weekly_email', cohortId: session.cohortId })
  }
  return { ok: true }
}
