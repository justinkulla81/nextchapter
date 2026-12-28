'use server'

import { revalidatePath } from 'next/cache'
import { invalidateActiveByLevel } from '@/lib/admin/exclusive-jobs-counts'
import { prisma } from '@/lib/prisma'
import { requireAdmin } from '@/lib/admin/auth'
import { captureServerEvent } from '@/lib/posthog/server'
import { validateJobBoardSubmission, reconfirmJobBoardPosting } from '@/lib/jobs/job-board-submission'
import { fetchJobPosting } from '@/lib/jobs/fetch-job-posting'
import { extractPostingFields, type ExtractedPostingFields } from '@/lib/jobs/extract-posting-fields'
import { countPendingJobMatches, loadAdminFitCandidates, type PendingJobMatchCount } from '@/lib/jobs/job-fit-bucket'
import { fixAllCapsCompanyName } from '@/lib/text/org-name-match'
import { linkPostingToCompany } from '@/lib/companies/posting-company'
import { notifyJobsLive } from '@/lib/notifications/org-feed-sources'

export type FormState = { error?: string } | undefined

/** Jobs an organization sent to the public board are confirmed open as of NextChapter's approval (see approveJobPosting). */
async function stampPublicOrgJobsConfirmed(ids: string[]) {
  if (!ids.length) return
  const now = new Date()
  await prisma.exclusiveJobPosting.updateMany({
    where: { id: { in: ids }, postedThroughInstitutionId: { not: null }, institutionScopeId: null, lastVerifiedAt: null },
    data: { lastVerifiedAt: now, lastConfirmedAt: now },
  })
}

export async function createExclusiveJobPosting(_prevState: FormState, formData: FormData): Promise<FormState> {
  const admin = await requireAdmin()

  const input = {
    title: (formData.get('title') as string | null)?.trim() || '',
    companyName: fixAllCapsCompanyName((formData.get('companyName') as string | null)?.trim() || ''),
    location: (formData.get('location') as string | null)?.trim() || null,
    url: (formData.get('url') as string | null)?.trim() || '',
    description: (formData.get('description') as string | null)?.trim() || null,
    postingType: (formData.get('postingType') as string | null) || null,
    contactName: (formData.get('contactName') as string | null)?.trim() || null,
    contactEmail: (formData.get('contactEmail') as string | null)?.trim() || null,
    salaryMin: formData.get('salaryMin') ? Number(formData.get('salaryMin')) : null,
    salaryMax: formData.get('salaryMax') ? Number(formData.get('salaryMax')) : null,
    salaryCurrency: (formData.get('salaryCurrency') as string | null)?.trim() || null,
    audienceTier: 'ALL_CANDIDATES', // every member sees every job (owner's rule, 2026-10-16)
    distribution: (formData.get('distribution') as string | null) || 'OPEN',
    disclosure: 'OPEN', // NC-sourced listings always name the company.
    targetFunction: (formData.get('targetFunction') as string | null)?.trim() || null,
    targetLevel: (formData.get('targetLevel') as string | null)?.trim() || null,
    targetLocation: (formData.get('targetLocation') as string | null)?.trim() || null,
    targetRemotePolicy: (formData.get('targetRemotePolicy') as string | null) || null,
  }

  const error = validateJobBoardSubmission(input, 'admin')
  if (error) return { error }

  // Optional: scope the role to one college's alumni (see src/lib/jobs/alumni-jobs.ts).
  const slug = (formData.get('institutionSlug') as string | null)?.trim().toLowerCase() || ''
  let institutionScopeId: string | null = null
  if (slug) {
    const institution = await prisma.institution.findUnique({ where: { slug }, select: { id: true } })
    if (!institution) return { error: `No college found with the slug "${slug}".` }
    institutionScopeId = institution.id
  }

  const posting = await prisma.exclusiveJobPosting.create({
    data: {
      ...input,
      institutionScopeId,
      companyId: await linkPostingToCompany(input.companyName),
      salaryCurrency: input.salaryCurrency || 'USD',
      status: 'approved', // admin-added postings are trusted immediately, same as before this feature existed
      source: 'admin',
      addedBy: admin?.email ?? 'unknown',
      expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
    },
  })

  captureServerEvent(posting.id, 'exclusive_job_posted', { companyName: input.companyName })

  invalidateActiveByLevel()
  revalidatePath('/support/admin/exclusive-jobs')
}

export async function archiveExclusiveJobPosting(postingId: string) {
  await requireAdmin()

  await prisma.exclusiveJobPosting.update({ where: { id: postingId }, data: { archivedAt: new Date(), closeReason: 'manual' } })
  invalidateActiveByLevel()
  revalidatePath('/support/admin/exclusive-jobs')
}

export async function approveJobPosting(postingId: string) {
  await requireAdmin()

  const posting = await prisma.exclusiveJobPosting.update({
    where: { id: postingId },
    data: { status: 'approved' },
  })
  // A job an organization sent to the public board is confirmed open as of this review (the public board needs a confirmation in
  // the last 14 days; the organization re-confirms it from its Jobs screen after that). src/lib/workforce/public-org-jobs.ts.
  await stampPublicOrgJobsConfirmed([postingId])
  // A job posted through or for an organization tells it that it is live (its "What's happening" feed).
  await notifyJobsLive([postingId])
  captureServerEvent(postingId, 'job_board_posting_approved', {
    postingId,
    source: posting.source,
    companyName: posting.companyName,
    postedThroughInstitutionId: posting.postedThroughInstitutionId,
    publicBoard: !!posting.postedThroughInstitutionId && !posting.institutionScopeId,
  })
  invalidateActiveByLevel()
  revalidatePath('/support/admin/exclusive-jobs')
  // Also refreshes the "Job recommendations" section on every candidate
  // detail page — approving there is a common path into this action too.
  revalidatePath('/support/admin/candidates/[id]', 'page')
}

export async function rejectJobPosting(postingId: string, formData: FormData) {
  await requireAdmin()

  const reason = (formData.get('rejectionReason') as string | null)?.trim() || null
  const posting = await prisma.exclusiveJobPosting.update({
    where: { id: postingId },
    data: { status: 'rejected', rejectionReason: reason },
  })
  captureServerEvent(postingId, 'job_board_posting_rejected', {
    postingId,
    source: posting.source,
    companyName: posting.companyName,
    reason,
  })
  invalidateActiveByLevel()
  revalidatePath('/support/admin/exclusive-jobs')
}

export async function reconfirmJobPostingAdmin(postingId: string) {
  await requireAdmin()

  await reconfirmJobBoardPosting(postingId)
  invalidateActiveByLevel()
  revalidatePath('/support/admin/exclusive-jobs')
}

export type AutofillResult = { status: 'success'; fields: ExtractedPostingFields } | { status: 'error'; error: string }

// Powers the "Autofill from URL" step on the manual-add form — fetches the
// real posting page (same fetch/blocked-domain handling the candidate-facing
// Job Fit tool uses) and runs it through an LLM extraction pass so the admin
// isn't retyping title/company/location/salary by hand. Every field stays
// editable afterward; this only pre-fills a starting point.
export async function autofillJobPosting(url: string): Promise<AutofillResult> {
  await requireAdmin()

  const fetchResult = await fetchJobPosting(url)
  if (fetchResult.status !== 'success' || !fetchResult.text) {
    return { status: 'error', error: fetchResult.error ?? 'Could not fetch that URL.' }
  }

  const fields = await extractPostingFields(fetchResult.text)
  return { status: 'success', fields }
}

// Live fit preview for the manual-add form — the same matched/total/grade
// signal the ATS-sourced pending queue shows, computed on demand from
// whatever the admin has typed so far (title/location/salary), before the
// posting is even created. Manual postings save straight to 'approved' and
// skip the pending queue entirely, so this is the only point they'd ever get
// this signal.
export async function previewJobPostingFit(input: {
  title: string
  location: string | null
  salaryMin: number | null
  salaryMax: number | null
}): Promise<PendingJobMatchCount> {
  await requireAdmin()

  const candidates = await loadAdminFitCandidates()
  return countPendingJobMatches(
    {
      id: '',
      title: input.title,
      companyName: '',
      description: null,
      location: input.location,
      salaryMin: input.salaryMin,
      salaryMax: input.salaryMax,
      targetFunction: null,
      targetLevel: null,
      targetRemotePolicy: null,
      targetLocation: null,
    },
    candidates
  )
}

export async function approveAllPendingJobPostings() {
  await requireAdmin()

  const pending = await prisma.exclusiveJobPosting.findMany({
    where: { status: 'pending', archivedAt: null },
    select: { id: true, source: true, companyName: true },
  })
  if (pending.length === 0) return

  await prisma.exclusiveJobPosting.updateMany({
    where: { id: { in: pending.map((p) => p.id) } },
    data: { status: 'approved' },
  })
  await stampPublicOrgJobsConfirmed(pending.map((p) => p.id))
  await notifyJobsLive(pending.map((p) => p.id))
  for (const posting of pending) {
    captureServerEvent(posting.id, 'job_board_posting_approved', {
      postingId: posting.id,
      source: posting.source,
      companyName: posting.companyName,
      bulk: true,
    })
  }
  invalidateActiveByLevel()
  revalidatePath('/support/admin/exclusive-jobs')
}

export async function approveAllPendingForCompany(companyName: string) {
  await requireAdmin()

  const pending = await prisma.exclusiveJobPosting.findMany({
    where: { status: 'pending', archivedAt: null, companyName },
    select: { id: true, source: true },
  })
  if (pending.length === 0) return

  await prisma.exclusiveJobPosting.updateMany({
    where: { id: { in: pending.map((p) => p.id) } },
    data: { status: 'approved' },
  })
  await stampPublicOrgJobsConfirmed(pending.map((p) => p.id))
  await notifyJobsLive(pending.map((p) => p.id))
  for (const posting of pending) {
    captureServerEvent(posting.id, 'job_board_posting_approved', {
      postingId: posting.id,
      source: posting.source,
      companyName,
      bulk: true,
    })
  }
  invalidateActiveByLevel()
  revalidatePath('/support/admin/exclusive-jobs')
}

export async function rejectAllPendingJobPostings() {
  await requireAdmin()

  const pending = await prisma.exclusiveJobPosting.findMany({
    where: { status: 'pending', archivedAt: null },
    select: { id: true, source: true, companyName: true },
  })
  if (pending.length === 0) return

  await prisma.exclusiveJobPosting.updateMany({
    where: { id: { in: pending.map((p) => p.id) } },
    data: { status: 'rejected' },
  })
  for (const posting of pending) {
    captureServerEvent(posting.id, 'job_board_posting_rejected', {
      postingId: posting.id,
      source: posting.source,
      companyName: posting.companyName,
      bulk: true,
    })
  }
  invalidateActiveByLevel()
  revalidatePath('/support/admin/exclusive-jobs')
}

export async function rejectAllPendingForCompany(companyName: string) {
  await requireAdmin()

  const pending = await prisma.exclusiveJobPosting.findMany({
    where: { status: 'pending', archivedAt: null, companyName },
    select: { id: true, source: true },
  })
  if (pending.length === 0) return

  await prisma.exclusiveJobPosting.updateMany({
    where: { id: { in: pending.map((p) => p.id) } },
    data: { status: 'rejected' },
  })
  for (const posting of pending) {
    captureServerEvent(posting.id, 'job_board_posting_rejected', {
      postingId: posting.id,
      source: posting.source,
      companyName,
      bulk: true,
    })
  }
  invalidateActiveByLevel()
  revalidatePath('/support/admin/exclusive-jobs')
}
