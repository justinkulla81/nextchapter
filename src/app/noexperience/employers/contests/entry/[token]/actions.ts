'use server'

import { prisma } from '@/lib/prisma'
import { captureServerEvent } from '@/lib/posthog/server'
import { Prisma } from '@prisma/client'
import { gradeContestEntry } from '@/lib/crucible/employers/contest-ai'
import { CONTEST_ENTRY_GRADE_LIMIT, CONTEST_SUBMISSION_MAX_CHARS, parseStoredBrief } from '@/lib/crucible/employers/contest-brief'

export async function markCrucibleContestEntryOpened(token: string): Promise<void> {
  const entry = await prisma.crucibleContestEntry.findUnique({ where: { token } })
  if (!entry || entry.openedAt) return

  await prisma.crucibleContestEntry.update({ where: { id: entry.id }, data: { openedAt: new Date() } })
  captureServerEvent(entry.sessionId, 'crucible_contest_link_opened', { contestId: entry.contestId })
}

export type SubmitEntryState = { error?: string; success?: boolean } | undefined

export async function submitCrucibleContestEntry(
  token: string,
  _prevState: SubmitEntryState,
  formData: FormData
): Promise<SubmitEntryState> {
  const submission = (formData.get('submission') as string | null)?.trim()
  if (!submission) return { error: 'Please write something before submitting.' }
  if (submission.length > CONTEST_SUBMISSION_MAX_CHARS) {
    return { error: `Your answer is ${submission.length.toLocaleString()} characters. Cut it to ${CONTEST_SUBMISSION_MAX_CHARS.toLocaleString()} or fewer and submit again.` }
  }

  const entry = await prisma.crucibleContestEntry.findUnique({ where: { token }, include: { contest: true } })
  if (!entry) return { error: "This link isn't valid." }
  if (entry.contest.state !== 'OPEN') return { error: 'This contest is no longer accepting entries.' }

  const isResubmission = entry.status === 'SUBMITTED'

  await prisma.crucibleContestEntry.update({
    where: { id: entry.id },
    data: { submission, submittedAt: new Date(), status: 'SUBMITTED' },
  })

  // Scored against the approved rubric, for the first few versions only.
  const brief = entry.contest.briefApprovedAt ? parseStoredBrief(entry.contest.brief) : null
  let graded = false
  if (brief && entry.gradeCount < CONTEST_ENTRY_GRADE_LIMIT) {
    const { score, grade } = await gradeContestEntry(brief, submission)
    await prisma.crucibleContestEntry.update({
      where: { id: entry.id },
      data: {
        aiScore: score,
        aiGrade: grade as unknown as Prisma.InputJsonValue,
        gradedAt: new Date(),
        gradeCount: { increment: 1 },
      },
    })
    graded = score != null
    captureServerEvent(entry.sessionId, 'crucible_contest_entry_graded', {
      contestId: entry.contestId,
      entryId: entry.id,
      score,
      fallback: grade.fallback,
      gradeNumber: entry.gradeCount + 1,
    })
  }

  captureServerEvent(entry.sessionId, 'crucible_contest_entry_submitted', {
    contestId: entry.contestId,
    isResubmission,
    graded,
  })

  return { success: true }
}
