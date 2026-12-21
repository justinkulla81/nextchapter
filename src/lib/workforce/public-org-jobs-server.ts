import 'server-only'
import { prisma } from '@/lib/prisma'
import { assessJobPosting } from '@/lib/scam-shield/assess-job-posting'
import { captureServerEvent } from '@/lib/posthog/server'
import { reconfirmJobBoardPosting } from '@/lib/jobs/job-board-submission'
import { sameJobKey } from '@/lib/workforce/public-org-jobs'

// Jobs an organization posts to the public board, database side. The pure rules are public-org-jobs.ts.

/**
 * A job already on the public board with the same company, title and city (one we crawl from the employer's own site, usually), so
 * the organization links to it instead of adding a second copy. Reads through the companyId index and returns one narrow row
 * (~60 bytes); a submit that names an unknown company (no companyId) is not checked, since a crawled job always has one.
 */
export async function findSamePublicJob(p: { companyId: string | null; companyName: string; title: string; city: string | null }): Promise<{ id: string; title: string } | null> {
  if (!p.companyId) return null
  const rows = await prisma.exclusiveJobPosting.findMany({
    where: {
      companyId: p.companyId,
      status: 'approved',
      archivedAt: null,
      closeReason: null,
      institutionScopeId: null,
      title: { equals: p.title, mode: 'insensitive' },
      ...(p.city ? { locationCity: { equals: p.city, mode: 'insensitive' } } : {}),
    },
    orderBy: { createdAt: 'desc' },
    take: 5,
    select: { id: true, title: true, companyName: true, locationCity: true },
  })
  const want = sameJobKey(p.companyName, p.title, p.city)
  const hit = rows.find((r) => !p.city || sameJobKey(p.companyName, r.title, r.locationCity) === want) ?? rows[0]
  return hit ? { id: hit.id, title: hit.title } : null
}

/** The scam check every hand-posted job gets; NextChapter's review card shows the same check. Records that it fired. */
export function screenPosting(distinctId: string, postingId: string, p: { title: string; companyName: string; url: string; contactEmail: string | null; description: string | null; salaryMax: number | null }, source: string) {
  const scam = assessJobPosting({ ...p, postingType: 'direct' })
  if (scam.level !== 'none') {
    captureServerEvent(distinctId, 'job_posting_scam_flagged', { postingId, source, level: scam.level, score: scam.score, signalCodes: scam.signals.map((s) => s.code), flaggedDomains: scam.flaggedDomains })
  }
  return scam.level
}

/**
 * The organization says one of its public jobs is still open: another 30 days (reconfirmJobBoardPosting) and confirmed now, so the
 * public board keeps it (it hides a job not confirmed in 14 days). Only a live job the organization posted.
 */
export async function confirmOrgJobOpen(institutionId: string, postingId: string): Promise<boolean> {
  const job = await prisma.exclusiveJobPosting.findFirst({
    where: { id: postingId, postedThroughInstitutionId: institutionId, status: 'approved', archivedAt: null },
    select: { id: true },
  })
  if (!job) return false
  await reconfirmJobBoardPosting(job.id, { verified: true })
  return true
}

/**
 * The organization a public job was posted through, for the job page's "Posted through" line. Read only for a hand-posted job
 * (source 'employer'; crawled jobs are 'ats_feed' and never have one), one row of two short columns. Fails soft to null.
 */
export async function postedThroughFor(job: { id: string; source: string }): Promise<{ name: string; slug: string } | null> {
  if (job.source !== 'employer') return null
  try {
    const rows = await prisma.$queryRaw<{ name: string; slug: string }[]>`
      SELECT COALESCE(i."programBrandName", i.name) AS name, i.slug FROM "ExclusiveJobPosting" e
      JOIN "Institution" i ON i.id = e."postedThroughInstitutionId"
      WHERE e.id = ${job.id} AND e."institutionScopeId" IS NULL
      LIMIT 1`
    return rows[0] ?? null
  } catch {
    return null
  }
}
