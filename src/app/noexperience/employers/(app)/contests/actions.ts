'use server'

import { redirect, notFound } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { prisma } from '@/lib/prisma'
import { createAdminClient } from '@/lib/supabase/admin'
import { captureServerEvent } from '@/lib/posthog/server'
import { getCrucibleEmployerDashboardData } from '@/lib/crucible/employers/get-employer-dashboard-data'
import { notifyEligibleCandidatesForContest } from '@/lib/crucible/employers/notify-contest'
import { Prisma, type CrucibleFunctionInterest } from '@prisma/client'
import { draftContestBrief } from '@/lib/crucible/employers/contest-ai'
import {
  CONTEST_BRIEF_DRAFT_LIMIT,
  CONTEST_CRITERIA_MAX,
  CONTEST_CRITERIA_MIN,
  contestBriefSchema,
  normalizeWeights,
} from '@/lib/crucible/employers/contest-brief'
import { BROWSER_MAX_UPLOAD_BYTES } from '@/lib/uploads/browser-limit'

const MAX_FILE_SIZE = BROWSER_MAX_UPLOAD_BYTES
const ALLOWED_EXTENSIONS = ['pdf', 'docx', 'csv', 'xlsx', 'txt']

export type CreateContestState = { error?: string } | undefined

export async function createCrucibleContest(
  _prevState: CreateContestState,
  formData: FormData
): Promise<CreateContestState> {
  const employer = await getCrucibleEmployerDashboardData()

  const title = (formData.get('title') as string | null)?.trim()
  const businessProblem = (formData.get('businessProblem') as string | null)?.trim()
  const targetFunctionRaw = formData.get('targetFunction') as string | null
  const targetFunction = targetFunctionRaw && targetFunctionRaw !== 'ALL' ? (targetFunctionRaw as CrucibleFunctionInterest) : null
  const file = formData.get('referenceFile') as File | null

  if (!title || !businessProblem) {
    return { error: 'Title and business problem are required.' }
  }

  let referenceFilePath: string | null = null
  let referenceFileName: string | null = null

  if (file && file.size > 0) {
    if (file.size > MAX_FILE_SIZE) {
      return { error: 'Reference file is too large — please upload a file under 4 MB.' }
    }
    const ext = file.name.split('.').pop()?.toLowerCase()
    if (!ext || !ALLOWED_EXTENSIONS.includes(ext)) {
      return { error: 'Please upload a PDF, DOCX, CSV, XLSX, or TXT file.' }
    }

    const path = `contests/${crypto.randomUUID()}/${crypto.randomUUID()}.${ext}`
    const admin = createAdminClient()
    const { error } = await admin.storage
      .from('crucible-contest-files')
      .upload(path, file, { contentType: file.type || undefined })
    if (!error) {
      referenceFilePath = admin.storage.from('crucible-contest-files').getPublicUrl(path).data.publicUrl
      referenceFileName = file.name
    }
  }

  const contest = await prisma.crucibleContest.create({
    data: {
      employerId: employer.id,
      title,
      businessProblem,
      referenceFilePath,
      referenceFileName,
      targetFunction,
    },
  })

  captureServerEvent(employer.userId, 'crucible_contest_created', {
    contestId: contest.id,
    hasReferenceFile: !!referenceFilePath,
    targetFunction,
  })

  redirect(`/noexperience/employers/contests/${contest.id}`)
}

async function requireOwnedContest(contestId: string, employerId: string) {
  const contest = await prisma.crucibleContest.findUnique({ where: { id: contestId } })
  if (!contest || contest.employerId !== employerId) notFound()
  return contest
}

export async function publishCrucibleContest(contestId: string): Promise<void> {
  const employer = await getCrucibleEmployerDashboardData()
  const contest = await requireOwnedContest(contestId, employer.id)
  if (contest.state !== 'DRAFT') return
  // A drafted brief must be approved first; publishing it unapproved would
  // show candidates the raw problem and leave entries unscored.
  if (contest.brief && !contest.briefApprovedAt) return

  await prisma.crucibleContest.update({
    where: { id: contest.id },
    data: { state: 'OPEN', publishedAt: new Date() },
  })

  const { sent } = await notifyEligibleCandidatesForContest(contest.id)
  captureServerEvent(employer.userId, 'crucible_contest_notification_sent', {
    contestId: contest.id,
    notifiedCount: sent,
    scored: !!contest.briefApprovedAt,
  })

  revalidatePath(`/noexperience/employers/contests/${contest.id}`)
}

export async function closeCrucibleContest(contestId: string): Promise<void> {
  const employer = await getCrucibleEmployerDashboardData()
  const contest = await requireOwnedContest(contestId, employer.id)
  if (contest.state !== 'OPEN') return

  await prisma.crucibleContest.update({
    where: { id: contest.id },
    data: { state: 'CLOSED', closedAt: new Date() },
  })

  revalidatePath(`/noexperience/employers/contests/${contest.id}`)
}

export async function toggleCrucibleContestEntryShortlist(entryId: string): Promise<void> {
  const employer = await getCrucibleEmployerDashboardData()
  const entry = await prisma.crucibleContestEntry.findUnique({
    where: { id: entryId },
    include: { contest: true },
  })
  if (!entry || entry.contest.employerId !== employer.id) notFound()

  const shortlisted = !entry.shortlisted
  await prisma.crucibleContestEntry.update({
    where: { id: entry.id },
    data: { shortlisted, shortlistedAt: shortlisted ? new Date() : null },
  })

  captureServerEvent(employer.userId, 'crucible_contest_entry_shortlisted', {
    contestId: entry.contestId,
    entryId: entry.id,
    shortlisted,
  })

  revalidatePath(`/noexperience/employers/contests/${entry.contestId}`)
}

const BRIEF_DRAFTS_PER_EMPLOYER_PER_DAY = 20

export type ContestBriefState = { error?: string; saved?: boolean } | undefined

// AI turns the employer's pasted problem into a candidate brief and a
// rubric. Draft contests only; a new draft replaces the last and is not
// approved until the employer approves it.
export async function draftCrucibleContestBrief(contestId: string): Promise<ContestBriefState> {
  const employer = await getCrucibleEmployerDashboardData()
  const contest = await requireOwnedContest(contestId, employer.id)
  if (contest.state !== 'DRAFT') return { error: 'The brief can only change before the contest is published.' }
  if (contest.briefDraftCount >= CONTEST_BRIEF_DRAFT_LIMIT) {
    return { error: `You've drafted this brief ${CONTEST_BRIEF_DRAFT_LIMIT} times. Edit the last draft by hand instead.` }
  }
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000)
  const recent = await prisma.crucibleContest.aggregate({
    where: { employerId: employer.id, createdAt: { gte: since } },
    _sum: { briefDraftCount: true },
  })
  if ((recent._sum.briefDraftCount ?? 0) >= BRIEF_DRAFTS_PER_EMPLOYER_PER_DAY) {
    return { error: 'You have reached the daily limit for AI drafts. Try again tomorrow, or edit a draft by hand.' }
  }

  await prisma.crucibleContest.update({ where: { id: contest.id }, data: { briefDraftCount: { increment: 1 } } })
  const brief = await draftContestBrief({
    companyName: employer.companyName,
    title: contest.title,
    businessProblem: contest.businessProblem,
    referenceFileName: contest.referenceFileName,
  })
  captureServerEvent(employer.userId, 'crucible_contest_brief_drafted', {
    contestId: contest.id,
    ok: !!brief,
    draftNumber: contest.briefDraftCount + 1,
    criteria: brief?.criteria.length ?? 0,
  })
  if (!brief) return { error: "The AI couldn't draft a brief just now. Try again in a minute." }

  await prisma.crucibleContest.update({
    where: { id: contest.id },
    data: { brief: brief as unknown as Prisma.InputJsonValue, briefApprovedAt: null },
  })
  revalidatePath(`/noexperience/employers/contests/${contest.id}`)
  return { saved: true }
}

// The employer's edited brief. Approving it is what turns on AI scoring
// for the contest's entries.
export async function approveCrucibleContestBrief(
  contestId: string,
  _prev: ContestBriefState,
  formData: FormData
): Promise<ContestBriefState> {
  const employer = await getCrucibleEmployerDashboardData()
  const contest = await requireOwnedContest(contestId, employer.id)
  if (contest.state !== 'DRAFT') return { error: 'The brief can only change before the contest is published.' }

  const text = (k: string) => ((formData.get(k) as string | null) ?? '').trim()
  const criteria: { name: string; weight: number; lookFor: string }[] = []
  for (let i = 0; i < CONTEST_CRITERIA_MAX; i++) {
    const name = text(`criterion-${i}-name`)
    const lookFor = text(`criterion-${i}-lookFor`)
    if (!name && !lookFor) continue
    if (!name || !lookFor) return { error: `Criterion ${i + 1} needs both a name and what to look for.` }
    const weight = Number(text(`criterion-${i}-weight`))
    criteria.push({ name, lookFor, weight: Number.isFinite(weight) && weight > 0 ? Math.round(weight) : 0 })
  }
  if (criteria.length < CONTEST_CRITERIA_MIN) return { error: `Keep at least ${CONTEST_CRITERIA_MIN} criteria to score on.` }

  const parsed = contestBriefSchema.safeParse({
    brief: text('brief'),
    deliverable: text('deliverable'),
    timeGuide: text('timeGuide') || 'About 60 minutes',
    criteria: normalizeWeights(criteria).map((c) => ({ ...c, weight: Math.max(5, c.weight) })),
    strongAnswer: text('strongAnswer')
      .split('\n')
      .map((l) => l.replace(/^[-•*]\s*/, '').trim())
      .filter(Boolean),
  })
  if (!parsed.success) {
    const field = parsed.error.issues[0]?.path[0]
    const hint: Record<string, string> = {
      brief: 'The brief is empty or longer than 2,500 characters.',
      deliverable: 'Say what candidates hand in (up to 600 characters).',
      strongAnswer: 'Add at least one line on what a strong answer contains.',
      criteria: 'Each criterion needs a name up to 80 characters and a description up to 600.',
    }
    return { error: hint[String(field)] ?? 'Something in the brief is too long. Shorten it and try again.' }
  }

  await prisma.crucibleContest.update({
    where: { id: contest.id },
    data: { brief: parsed.data as unknown as Prisma.InputJsonValue, briefApprovedAt: new Date() },
  })
  captureServerEvent(employer.userId, 'crucible_contest_brief_approved', {
    contestId: contest.id,
    criteria: parsed.data.criteria.length,
    draftCount: contest.briefDraftCount,
  })
  revalidatePath(`/noexperience/employers/contests/${contest.id}`)
  return { saved: true }
}

export async function reopenCrucibleContestBrief(contestId: string): Promise<void> {
  const employer = await getCrucibleEmployerDashboardData()
  const contest = await requireOwnedContest(contestId, employer.id)
  if (contest.state !== 'DRAFT') return
  await prisma.crucibleContest.update({ where: { id: contest.id }, data: { briefApprovedAt: null } })
  revalidatePath(`/noexperience/employers/contests/${contest.id}`)
}
