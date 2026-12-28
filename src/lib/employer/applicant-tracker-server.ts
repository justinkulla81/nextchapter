import 'server-only'
import { randomUUID } from 'crypto'
import { prisma } from '@/lib/prisma'
import { employerRoles } from '@/lib/higher-ed/employers'
import { fromSnapshot, hiredAtFor, isApplicantStage, type ApplicantStage, type TrackedApplicant } from './applicant-tracker-rules'
import { sampleApplicants } from './applicant-tracker-sample'
import { flaggedForTracker } from '@/lib/get-noticed/server'

// The light applicant tracker, stored (EmployerApplicant, prisma/manual/2026-12-21-employer-plans.sql), raw SQL and fail-soft.
// Applicants come from two places: applications sent on NextChapter to the employer's jobs (NativeJobApplication, only what the
// person sent), and people the employer adds by hand. Only the employer's own jobs are read: the organization-scoped list
// (employerRoles, indexed by institution) and its talent-portal postings (submittedByEmployerId index), at most 100 each.
//
// Data use per tracker view: up to 200 narrow posting rows (~120 B), the applications to them (at most 1,000, ~1 KB each with the
// snapshot; today there are none) and the employer's tracker rows (~300 B). A busy employer is under 1.5 MB a view; a few dozen
// views a day across all employers is under 0.05 GB a day.

export type { TrackerJob } from './applicant-tracker-sample'
import type { TrackerJob } from './applicant-tracker-sample'

export interface TrackerData {
  jobs: TrackerJob[]
  applicants: TrackedApplicant[]
  /** True when the tracker table is not there yet: stages cannot be saved. */
  notOn: boolean
  /** A demo with no applications: sample people, nothing saved. */
  sample: boolean
}

type Stored = { id: string; applicationId: string | null; postingId: string; name: string | null; email: string | null; stage: string; note: string | null; hiredAt: Date | null; createdAt: Date; source: string | null }

export async function employerJobs(institutionId: string, employerProfileId: string): Promise<TrackerJob[]> {
  const [scoped, own] = await Promise.all([
    employerRoles(institutionId, employerProfileId),
    prisma.exclusiveJobPosting.findMany({
      where: { submittedByEmployerId: employerProfileId, archivedAt: null },
      orderBy: { createdAt: 'desc' },
      take: 100,
      select: { id: true, title: true, location: true, status: true, createdAt: true },
    }),
  ])
  const seen = new Set<string>()
  return [...scoped.slice(0, 100), ...own]
    .filter((j) => (seen.has(j.id) ? false : (seen.add(j.id), true)))
    .map((j) => ({ id: j.id, title: j.title, location: j.location, status: j.status, createdAt: j.createdAt }))
}

async function stored(employerProfileId: string): Promise<{ rows: Stored[]; notOn: boolean }> {
  try {
    const rows = await prisma.$queryRaw<Stored[]>`
      SELECT "id", "applicationId", "postingId", "name", "email", "stage", "note", "hiredAt", "createdAt", "source"
      FROM "EmployerApplicant" WHERE "employerProfileId" = ${employerProfileId} ORDER BY "createdAt" DESC LIMIT 2000`
    return { rows, notOn: false }
  } catch {
    return { rows: [], notOn: true }
  }
}

const stageOf = (s: string | undefined): ApplicantStage => (s && isApplicantStage(s) ? s : 'NEW')

/**
 * `flagged`: the member company and its portal address, so applicants who flagged an application made in the company's own system
 * (src/lib/get-noticed/) show with the board job they applied to, even when the company did not post that job here.
 */
export async function trackerData(args: { institutionId: string; employerProfileId: string; isDemo: boolean; flagged?: { memberCompanyId: string; slug: string; orgType: Parameters<typeof flaggedForTracker>[2] } }): Promise<TrackerData> {
  const [own, flags] = await Promise.all([
    employerJobs(args.institutionId, args.employerProfileId),
    args.flagged ? flaggedForTracker(args.flagged.memberCompanyId, args.flagged.slug, args.flagged.orgType) : Promise.resolve(new Map() as Awaited<ReturnType<typeof flaggedForTracker>>),
  ])
  const ownIds = new Set(own.map((j) => j.id))
  const flaggedJobs = new Map<string, TrackerJob>()
  for (const f of flags.values()) if (!ownIds.has(f.postingId) && !flaggedJobs.has(f.postingId)) flaggedJobs.set(f.postingId, { id: f.postingId, title: f.jobTitle, location: null, status: 'approved', createdAt: f.appliedAt })
  const jobs = [...own, ...flaggedJobs.values()]
  if (!jobs.length) return { jobs, applicants: [], notOn: false, sample: false }
  const ids = jobs.map((j) => j.id)
  const [apps, mine] = await Promise.all([
    prisma.nativeJobApplication.findMany({
      where: { postingId: { in: ids }, partnerType: 'employer', partnerId: args.employerProfileId },
      orderBy: { createdAt: 'desc' },
      take: 1000,
      select: { id: true, postingId: true, shared: true, createdAt: true },
    }),
    stored(args.employerProfileId),
  ])
  const byApp = new Map(mine.rows.filter((r) => r.applicationId).map((r) => [r.applicationId!, r]))
  const jobIds = new Set(ids)
  const applicants: TrackedApplicant[] = [
    ...apps.map((a): TrackedApplicant => {
      const t = byApp.get(a.id)
      return { id: `app:${a.id}`, postingId: a.postingId, source: 'APPLIED', ...fromSnapshot(a.shared), stage: stageOf(t?.stage), note: t?.note ?? null, appliedAt: a.createdAt, hiredAt: t?.hiredAt ?? null }
    }),
    ...mine.rows
      .filter((r) => !r.applicationId && jobIds.has(r.postingId))
      .map((r): TrackedApplicant => {
        const f = r.source === 'FLAGGED' ? flags.get(r.id) : undefined
        return {
          id: `row:${r.id}`, postingId: r.postingId, source: f ? 'FLAGGED' : 'ADDED', name: r.name ?? 'Applicant', email: r.email, phone: null, linkedInUrl: null, location: null,
          stage: stageOf(r.stage), note: r.note, appliedAt: f?.appliedAt ?? r.createdAt, hiredAt: r.hiredAt, ...(f ? { dossierUrl: f.dossierUrl, seen: !!f.seenAt } : {}),
        }
      }),
  ]
  if (!applicants.length && args.isDemo) return { jobs, applicants: sampleApplicants(jobs), notOn: mine.notOn, sample: true }
  return { jobs, applicants, notOn: mine.notOn, sample: false }
}

const NOT_ON = 'The applicant tracker is not switched on yet. Your change was not saved; try again later or tell your NextChapter contact.'

type Scope = { institutionId: string; employerProfileId: string; memberCompanyId: string; by: string }

/** Is this posting one of the employer's own jobs here? */
async function ownsPosting(s: Scope, postingId: string): Promise<boolean> {
  const jobs = await employerJobs(s.institutionId, s.employerProfileId)
  return jobs.some((j) => j.id === postingId)
}

/** Save a stage and note for one applicant. `key` is the tracker row id: app:<application> or row:<added person>. */
export async function saveApplicant(s: Scope, key: string, stage: ApplicantStage, note: string | null): Promise<{ ok: true; hired: boolean } | { error: string }> {
  try {
    if (key.startsWith('app:')) {
      const applicationId = key.slice(4)
      const app = await prisma.nativeJobApplication.findFirst({ where: { id: applicationId, partnerType: 'employer', partnerId: s.employerProfileId }, select: { postingId: true } })
      if (!app || !(await ownsPosting(s, app.postingId))) return { error: 'That application is not on one of your jobs. Reload the page.' }
      const prev = await prisma.$queryRaw<{ hiredAt: Date | null }[]>`SELECT "hiredAt" FROM "EmployerApplicant" WHERE "applicationId" = ${applicationId} LIMIT 1`
      const hiredAt = hiredAtFor(stage, prev[0]?.hiredAt ?? null)
      await prisma.$executeRaw`
        INSERT INTO "EmployerApplicant" ("id", "applicationId", "postingId", "employerProfileId", "memberCompanyId", "institutionId", "stage", "note", "hiredAt", "updatedBy", "updatedAt")
        VALUES (${randomUUID()}, ${applicationId}, ${app.postingId}, ${s.employerProfileId}, ${s.memberCompanyId}, ${s.institutionId}, ${stage}, ${note}, ${hiredAt}, ${s.by}, now())
        ON CONFLICT ("applicationId") DO UPDATE SET "stage" = EXCLUDED."stage", "note" = EXCLUDED."note", "hiredAt" = EXCLUDED."hiredAt", "updatedBy" = EXCLUDED."updatedBy", "updatedAt" = now()`
      return { ok: true, hired: stage === 'HIRED' }
    }
    if (key.startsWith('row:')) {
      const id = key.slice(4)
      const prev = await prisma.$queryRaw<{ hiredAt: Date | null }[]>`SELECT "hiredAt" FROM "EmployerApplicant" WHERE "id" = ${id} AND "employerProfileId" = ${s.employerProfileId} LIMIT 1`
      if (!prev.length) return { error: 'That person is not in your tracker any more. Reload the page.' }
      const hiredAt = hiredAtFor(stage, prev[0].hiredAt)
      await prisma.$executeRaw`
        UPDATE "EmployerApplicant" SET "stage" = ${stage}, "note" = ${note}, "hiredAt" = ${hiredAt}, "updatedBy" = ${s.by}, "updatedAt" = now()
        WHERE "id" = ${id} AND "employerProfileId" = ${s.employerProfileId}`
      return { ok: true, hired: stage === 'HIRED' }
    }
    return { error: 'That applicant could not be found. Reload the page.' }
  } catch (e) {
    console.error('[applicant-tracker] save failed', key, e)
    return { error: NOT_ON }
  }
}

/** Add someone who applied elsewhere (the employer's own site, a job fair) to one of its jobs. */
export async function addApplicant(s: Scope, postingId: string, person: { name: string; email: string | null }): Promise<{ ok: true; id: string } | { error: string }> {
  if (!(await ownsPosting(s, postingId))) return { error: 'Pick one of your jobs.' }
  const id = randomUUID()
  try {
    await prisma.$executeRaw`
      INSERT INTO "EmployerApplicant" ("id", "postingId", "employerProfileId", "memberCompanyId", "institutionId", "name", "email", "stage", "updatedBy", "updatedAt")
      VALUES (${id}, ${postingId}, ${s.employerProfileId}, ${s.memberCompanyId}, ${s.institutionId}, ${person.name}, ${person.email}, 'NEW', ${s.by}, now())`
    return { ok: true, id: `row:${id}` }
  } catch (e) {
    console.error('[applicant-tracker] add failed', postingId, e)
    return { error: NOT_ON }
  }
}
