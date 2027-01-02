import 'server-only'
import { prisma } from '@/lib/prisma'
import { captureServerEvent } from '@/lib/posthog/server'
import { linkPostingsToCompanies } from '@/lib/companies/posting-company'
import { boardRow, dedupeKey, judge, THIRTY_DAYS_MS, USER_AGENT, type KeptJob } from '@/lib/jobs/gov-feed-core'
import { stampVerified } from '@/lib/jobs/liveness-store'
import { BOARD_OPEN_JOBS_CAP_DEFAULT, newRowsAllowed, type BoardJob } from '@/lib/jobs/board-discovery-rules'
import { BOARD_REVIVE_REASONS } from '@/lib/jobs/board-revive-rules'
import {
  WORKABLE_GAP_MS, WORKABLE_PAGES_PER_RUN, WORKABLE_SEARCH, workableBlockedUntil, workableJobs, workableResume, workableWait,
} from '@/lib/jobs/workable-feed-rules'

// The Workable feed (2026-12-21). Workable's public job search (jobs.workable.com, robots.txt allows it) lists every published US job of
// the employers on Workable, ~73k, with their text, 20 to a page. On Dec 18-19 ~21k of them we held from the November bulk import
// reached the 30-day expiry while still listed. Each hourly run reads up to WORKABLE_PAGES_PER_RUN pages, one every WORKABLE_GAP_MS,
// starting where the last run stopped (its nextPageToken is in its recorded answer), so a full pass takes about two days:
//   - every job we hold under its address is confirmed and kept open 30 more days;
//   - a row closed only for age ('expired', 'aged_out') or one of ours that closed is reopened;
//   - new jobs pass the same import screen as every feed and are added unless we hold the same employer and title elsewhere.
// Jobs that leave Workable are not archived here: they stop being confirmed and expire after 30 days, as every feed's rows do.
// A 429 stops the run and the feed waits out the Retry-After. Database reads per run: the held rows by address (id, url, archivedAt,
// addedBy, closeReason, ~200 B) for ~1,500 jobs and an employer-and-title check for the new ones = under 1 MB a run, ~20 MB a day.

const ADDED_BY = 'workable_feed'
const BUDGET_MS = 250_000

export interface WorkableFeedResult {
  /** First, so the next run finds it in the recorded answer (CronRun.detail keeps the first 2,000 characters). */
  nextPageToken: string | null
  blockedUntil: string | null
  pages: number
  listed: number
  confirmed: number
  revived: number
  candidates: number
  created: number
  skippedByScreen: number
  skippedHeldElsewhere: number
  openJobsEstimate: number | null
  passComplete: boolean
  restarted: boolean
}

async function openJobsEstimate(): Promise<number | null> {
  try {
    const r = await prisma.$queryRawUnsafe<{ 'QUERY PLAN': { Plan: { 'Plan Rows': number } }[] }[]>(
      'EXPLAIN (FORMAT JSON) SELECT 1 FROM "ExclusiveJobPosting" WHERE "archivedAt" IS NULL',
    )
    const n = r[0]?.['QUERY PLAN']?.[0]?.Plan?.['Plan Rows']
    return typeof n === 'number' ? n : null
  } catch { return null }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

export async function runWorkableFeed(now = new Date(), opts: { pages?: number } = {}): Promise<WorkableFeedResult> {
  const started = Date.now()
  const last = await prisma.cronRun.findFirst({ where: { job: 'workable-feed', status: 'OK' }, orderBy: { startedAt: 'desc' }, select: { detail: true } })
  const resume = workableResume(last?.detail)
  const res: WorkableFeedResult = {
    nextPageToken: resume.pageToken, blockedUntil: null, pages: 0, listed: 0, confirmed: 0, revived: 0, candidates: 0, created: 0,
    skippedByScreen: 0, skippedHeldElsewhere: 0, openJobsEstimate: null, passComplete: false, restarted: false,
  }
  // A block that ends within two minutes is waited out; a longer one skips the run.
  const wait = workableWait(resume.blockedUntil, new Date())
  if (wait === null) {
    res.blockedUntil = resume.blockedUntil!.toISOString()
    return res
  }
  if (wait > 0) await sleep(wait)

  // Read the pages: stop at the page cap, the time budget, a 429 or the end of the list.
  const jobs = new Map<string, BoardJob>()
  let token = resume.pageToken
  const pages = opts.pages ?? WORKABLE_PAGES_PER_RUN
  for (let p = 0; p < pages && Date.now() - started < BUDGET_MS - 30_000; p++) {
    if (p > 0) await sleep(WORKABLE_GAP_MS)
    let r: Response
    try {
      r = await fetch(WORKABLE_SEARCH + (token ? `&pageToken=${encodeURIComponent(token)}` : ''), {
        headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' }, signal: AbortSignal.timeout(30_000),
      })
    } catch {
      break
    }
    if (r.status === 429) { res.blockedUntil = workableBlockedUntil(r.headers.get('retry-after'), new Date()).toISOString(); break }
    if (!r.ok) {
      // A stale page token: start the pass again on the next run.
      if (token && r.status >= 400 && r.status < 500) { token = null; res.restarted = true }
      break
    }
    const d = (await r.json()) as { jobs?: unknown[]; nextPageToken?: string | null }
    res.pages += 1
    for (const j of workableJobs(d as Parameters<typeof workableJobs>[0])) jobs.set(j.url, j)
    token = d.nextPageToken ?? null
    if (!token || !d.jobs?.length) { res.passComplete = true; token = null; break }
  }
  res.nextPageToken = token
  res.listed = jobs.size
  if (!jobs.size) { captureServerEvent('system', 'workable_feed_run', { ...res }); return res }

  // What we hold under these addresses.
  const urls = [...jobs.keys()]
  const held: { id: string; url: string; archivedAt: Date | null; addedBy: string | null; closeReason: string | null }[] = []
  for (let i = 0; i < urls.length; i += 2000) {
    held.push(...await prisma.exclusiveJobPosting.findMany({
      where: { url: { in: urls.slice(i, i + 2000) } },
      select: { id: true, url: true, archivedAt: true, addedBy: true, closeReason: true },
    }))
  }
  const at = new Date()
  const expiresAt = new Date(at.getTime() + THIRTY_DAYS_MS)
  const reopen = held.filter((r) => r.archivedAt && (r.addedBy === ADDED_BY || (BOARD_REVIVE_REASONS as readonly (string | null)[]).includes(r.closeReason)))
  const openHeld = held.filter((r) => !r.archivedAt)
  res.confirmed = await stampVerified(openHeld.map((r) => ({ url: r.url, at })))
  // This list is the job's own source: a job it still lists is kept open, whoever added the row.
  for (let i = 0; i < openHeld.length; i += 1000) {
    await prisma.exclusiveJobPosting.updateMany({ where: { id: { in: openHeld.slice(i, i + 1000).map((r) => r.id) } }, data: { lastConfirmedAt: at, expiresAt } })
  }
  for (let i = 0; i < reopen.length; i += 1000) {
    const r = await prisma.exclusiveJobPosting.updateMany({
      where: { id: { in: reopen.slice(i, i + 1000).map((x) => x.id) }, archivedAt: { not: null } },
      data: { archivedAt: null, closeReason: null, lastVerifiedAt: at, lastConfirmedAt: at, expiresAt },
    })
    res.revived += r.count
  }

  // New jobs: no row of ours holds the address.
  const heldUrls = new Set(held.map((r) => r.url))
  res.openJobsEstimate = await openJobsEstimate()
  const maxNew = newRowsAllowed(res.openJobsEstimate, Number(process.env.BOARD_OPEN_JOBS_CAP) || BOARD_OPEN_JOBS_CAP_DEFAULT)
  const judged: KeptJob[] = []
  for (const j of jobs.values()) {
    if (heldUrls.has(j.url)) continue
    if (judged.length >= maxNew) break
    res.candidates += 1
    const v = judge(j.posting, now)
    if (!v.keep) { res.skippedByScreen += 1; continue }
    judged.push({ url: j.url, posting: j.posting, level: v.level, location: v.location })
  }
  const kept: KeptJob[] = []
  if (judged.length) {
    const employers = [...new Set(judged.map((k) => k.posting.employer))]
    const seen = new Set<string>()
    for (let i = 0; i < employers.length; i += 200) {
      const chunk = new Set(employers.slice(i, i + 200))
      const others = await prisma.exclusiveJobPosting.findMany({
        where: { companyName: { in: [...chunk] }, title: { in: [...new Set(judged.filter((k) => chunk.has(k.posting.employer)).map((k) => k.posting.title))] }, archivedAt: null },
        select: { title: true, companyName: true },
        take: 5000,
      })
      others.forEach((o) => seen.add(dedupeKey(o.companyName, o.title)))
    }
    for (const k of judged) {
      const key = dedupeKey(k.posting.employer, k.posting.title)
      if (seen.has(key)) { res.skippedHeldElsewhere += 1; continue }
      seen.add(key)
      kept.push(k)
    }
  }
  if (kept.length) {
    const companyIds = await linkPostingsToCompanies([...new Set(kept.map((k) => k.posting.employer))])
    for (let i = 0; i < kept.length; i += 500) {
      const r = await prisma.exclusiveJobPosting.createMany({
        skipDuplicates: true,
        data: kept.slice(i, i + 500).map((k) => ({
          ...boardRow(k, { addedBy: ADDED_BY, sourceName: 'Workable', sourceCategory: 'employer' }, now, expiresAt),
          companyId: companyIds.get(k.posting.employer) ?? null,
        })),
      })
      res.created += r.count
    }
  }
  captureServerEvent('system', 'workable_feed_run', { ...res, nextPageToken: res.nextPageToken ? 'set' : null })
  return res
}
