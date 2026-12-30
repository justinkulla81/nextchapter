import 'server-only'
import { prisma } from '@/lib/prisma'
import { recordReaderRead } from '@/lib/jobs/reader-health'
import { lastFailureFor, noteAnswer } from '@/lib/jobs/reader-health-rules'
import { captureServerEvent } from '@/lib/posthog/server'
import { linkPostingsToCompanies } from '@/lib/companies/posting-company'
import { boardRow, htmlToText, judge, THIRTY_DAYS_MS, USER_AGENT, type FeedPosting, type KeptJob } from '@/lib/jobs/gov-feed-core'
import { screenImportedJob } from '@/lib/jobs/import-screen'
import { recordCoverage } from '@/lib/jobs/employer-coverage'
import { stampVerified } from '@/lib/jobs/liveness-store'
import { splitByExisting } from '@/lib/jobs/phenom-feed-rules'
import { EIGHTFOLD_BOARDS, type EightfoldBoard } from '@/lib/jobs/eightfold-boards'
import {
  EIGHTFOLD_LIST_BUDGET_MS, EIGHTFOLD_MAX_NEW_PER_BOARD, fromV2, isSearchNotEnabled, type EightfoldV2Job, EIGHTFOLD_PAGE, EIGHTFOLD_SPACING_MS, EIGHTFOLD_TOTAL_BUDGET_MS, eightfoldJobUrl,
  isRateLimited, listLocation, pagesForRun, usPlace, type EightfoldListJob,
} from '@/lib/jobs/eightfold-feed-rules'

// The Eightfold feed (2026-12-19). Microsoft, Lockheed Martin, Northrop Grumman, Qualcomm, Applied Materials, Eaton, Starbucks and about
// 25 more large employers run their career sites on Eightfold, whose site search (/api/pcsx/search, the request the site's own search
// page makes) lists open jobs 10 at a time, and whose position_details answer carries the full text. Eightfold answers 429 to a site
// called faster than about every 4 seconds, so each board is read on its own at that pace, all boards at once, every hour:
//   - page 0 (the newest jobs) and one 12-page window of the rest, a different window each hour, so a whole list is covered in
//     ceil(pages / 12) hours (Microsoft ~10, Northrop ~29, Lockheed ~53);
//   - jobs we already hold under any source (the crawler writes the same /careers/job/<id> links) are confirmed open;
//   - a board small enough to read whole in one run archives our own rows it no longer lists;
//   - up to 12 new US jobs a board whose title passes the import screen are fetched (full text) and added through the same screen as
//     every feed.
// Database reads per run: the listed links of each board (id, url, archivedAt, addedBy; ~130 a board), or the board's url-prefix
// range when it was read whole: ~33 boards x ~130 narrow rows (~120 B) = ~0.5 MB a run; boards read whole (11 pages or fewer) read their range, a few hundred rows.
// About 15-40 MB a day in all.

const ADDED_BY = 'eightfold_feed'
const SRC = { addedBy: ADDED_BY, sourceName: 'Eightfold', sourceCategory: 'employer' }

export interface EightfoldFeedResult {
  boards: number
  boardsWhole: number
  pages: number
  usJobs: number
  confirmed: number
  archived: number
  revived: number
  /** Archived rows of other sources at a listed job's address, reopened with the text just read. */
  reopened: number
  candidates: number
  fetched: number
  created: number
  skippedByScreen: number
  rateLimited: number
  stoppedAtBudget: boolean
  failedHosts: string[]
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/**
 * One paced JSON request to a board; on a 429 waits and tries once more. null when it cannot be read, or when its wait and request
 * would not finish by `deadline`: a request started just before the budget used to run on for up to ~65 s (spacing, a 429, a 20 s
 * wait, a second try) and took the run to 291 s of its 300 s (2026-12-20).
 */
async function getJson<T>(url: string, res: EightfoldFeedResult, deadline: number): Promise<T | null> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const wait = attempt ? 20_000 : EIGHTFOLD_SPACING_MS
    if (Date.now() + wait + 2_000 > deadline) return null
    await sleep(wait)
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), Math.min(20_000, deadline - Date.now()))
    try {
      const r = await fetch(url, { signal: controller.signal, headers: { 'User-Agent': USER_AGENT, Accept: 'application/json', 'Accept-Language': 'en-US' } })
      noteAnswer(url, r.status, r.headers.get('cf-mitigated'))
      const body = await r.text()
      if (isRateLimited(r.status, body)) { res.rateLimited += 1; continue }
      if (isSearchNotEnabled(r.status, body)) { olderApiHosts.add(new URL(url).host); return null }
      if (!r.ok) return null
      return JSON.parse(body) as T
    } catch {
      noteAnswer(url, 0)
      return null
    } finally {
      clearTimeout(timer)
    }
  }
  return null
}

type SearchAnswer = { data?: { count?: number; positions?: EightfoldListJob[] } }

/** Sites that answered "PCSX is not enabled": read through the older job API (also allowed by their robots.txt) from then on. */
const olderApiHosts = new Set<string>()

async function searchPage(board: EightfoldBoard, page: number, res: EightfoldFeedResult, deadline: number): Promise<SearchAnswer['data'] | null> {
  const q = new URLSearchParams({ domain: board.domain, query: '', location: 'United States', start: String(page * EIGHTFOLD_PAGE), sort_by: 'timestamp' })
  if (!olderApiHosts.has(board.host)) {
    const d = await getJson<SearchAnswer>(`https://${board.host}/api/pcsx/search?${q}`, res, deadline)
    if (d?.data?.positions) { res.pages += 1; return d.data }
    if (!olderApiHosts.has(board.host)) return null
  }
  q.set('num', String(EIGHTFOLD_PAGE))
  const v2 = await getJson<{ count?: number; positions?: EightfoldV2Job[] }>(`https://${board.host}/api/apply/v2/jobs?${q}`, res, deadline)
  if (!v2?.positions) return null
  res.pages += 1
  return { count: v2.count, positions: v2.positions.map(fromV2) }
}

/** The run's pages of a board; whole is true only when every page of a board small enough for one run was read. */
async function listBoard(board: EightfoldBoard, now: Date, deadline: number, res: EightfoldFeedResult): Promise<{ jobs: EightfoldListJob[]; whole: boolean; count: number } | null> {
  const first = await searchPage(board, 0, res, deadline)
  if (!first) return null
  const all = new Map<string, EightfoldListJob>()
  const add = (js: EightfoldListJob[]) => js.forEach((j) => { if (j.id != null && usPlace(j)) all.set(String(j.id), j) })
  add(first.positions!)
  const plan = pagesForRun(first.count ?? 0, now)
  let whole = plan.whole
  for (const page of plan.pages.slice(1)) {
    if (Date.now() > deadline) { whole = false; break }
    const p = await searchPage(board, page, res, deadline)
    if (!p) { whole = false; break }
    add(p.positions!)
    if (p.positions!.length < EIGHTFOLD_PAGE) break
  }
  return { jobs: [...all.values()], whole, count: first.count ?? 0 }
}

async function readBoard(board: EightfoldBoard, now: Date, started: number, expiresAt: Date, res: EightfoldFeedResult, kept: KeptJob[]): Promise<void> {
  const listed = await listBoard(board, now, started + EIGHTFOLD_LIST_BUDGET_MS, res)
  const siteUrl = `https://${board.host}/`
  await recordReaderRead({ url: siteUrl, employer: board.employer, ok: !!listed, failure: listed ? null : lastFailureFor(siteUrl) })
  if (!listed) { res.failedHosts.push(board.host); return }
  res.usJobs += listed.jobs.length
  const listedUrls = new Set(listed.jobs.map((j) => eightfoldJobUrl(board.host, j.id!)))
  const prefix = `https://${board.host}/careers/job/`
  const onSite = await prisma.exclusiveJobPosting.findMany({
    where: listed.whole ? { url: { gte: prefix, lt: prefix + '\uffff' } } : { url: { in: [...listedUrls] } },
    select: { id: true, url: true, archivedAt: true, addedBy: true },
  })
  const at = new Date()
  res.confirmed += await stampVerified(onSite.filter((r) => !r.archivedAt && listedUrls.has(r.url)).map((r) => ({ url: r.url, at })))
  const ours = onSite.filter((r) => r.addedBy === ADDED_BY)
  const revive = ours.filter((r) => r.archivedAt && listedUrls.has(r.url)).map((r) => r.id)
  if (revive.length) {
    const r = await prisma.exclusiveJobPosting.updateMany({ where: { id: { in: revive } }, data: { archivedAt: null, closeReason: null, lastVerifiedAt: at, lastConfirmedAt: at, expiresAt } })
    res.revived += r.count
  }
  const ourLive = ours.filter((r) => !r.archivedAt && listedUrls.has(r.url)).map((r) => r.id)
  if (ourLive.length) await prisma.exclusiveJobPosting.updateMany({ where: { id: { in: ourLive } }, data: { lastConfirmedAt: at, expiresAt } })
  await recordCoverage({ system: 'eightfold', host: board.host, employer: board.employer, siteJobs: listed.count, prefix })
  if (listed.whole) {
    res.boardsWhole += 1
    const open = ours.filter((r) => !r.archivedAt)
    const gone = open.filter((r) => !listedUrls.has(r.url)).map((r) => r.id)
    // A list that suddenly holds none of our jobs is a broken read, not every job closing.
    if (gone.length && gone.length < open.length) {
      const g = await prisma.exclusiveJobPosting.updateMany({ where: { id: { in: gone } }, data: { archivedAt: at, closeReason: 'removed' } })
      res.archived += g.count
    }
  }
  // New: no open row of any source holds the link (our own archived rows count as held: they are revived above).
  const held = new Set(onSite.filter((r) => !r.archivedAt || r.addedBy === ADDED_BY).map((r) => r.url))
  const candidates = listed.jobs
    .filter((j) => !held.has(eightfoldJobUrl(board.host, j.id!)) && j.name && screenImportedJob(j.name, listLocation(j), { companyName: board.employer }).keep)
    .slice(0, EIGHTFOLD_MAX_NEW_PER_BOARD)
  res.candidates += candidates.length
  for (const job of candidates) {
    if (Date.now() - started > EIGHTFOLD_TOTAL_BUDGET_MS) { res.stoppedAtBudget = true; return }
    // The older API's list carries the full text; the newer one needs the job's own record.
    const q = new URLSearchParams({ position_id: String(job.id), domain: board.domain, hl: 'en' })
    const older = olderApiHosts.has(board.host)
    const v2 = older && !job.description
      ? await getJson<{ job_description?: string; name?: string }>(`https://${board.host}/api/apply/v2/jobs/${encodeURIComponent(String(job.id))}?${new URLSearchParams({ domain: board.domain, hl: 'en' })}`, res, started + EIGHTFOLD_TOTAL_BUDGET_MS)
      : null
    const d = job.description ? { data: { jobDescription: job.description, name: job.name } }
      : older ? { data: { jobDescription: v2?.job_description, name: v2?.name ?? job.name } }
      : await getJson<{ data?: { jobDescription?: string; name?: string } }>(`https://${board.host}/api/pcsx/position_details?${q}`, res, started + EIGHTFOLD_TOTAL_BUDGET_MS)
    const desc = d?.data?.jobDescription
    if (!desc) continue
    res.fetched += 1
    const place = usPlace(job)
    const posting: FeedPosting = {
      title: d.data?.name ?? job.name!,
      employer: board.employer,
      location: listLocation(job),
      state: place?.state ?? null,
      city: place?.city ?? null,
      description: htmlToText(desc),
      postedAt: job.postedTs ? new Date(job.postedTs * 1000) : null,
      employmentType: null,
      salaryMin: null,
      salaryMax: null,
    }
    const v = judge(posting, now)
    if (!v.keep) { res.skippedByScreen += 1; continue }
    kept.push({ url: eightfoldJobUrl(board.host, job.id!), posting, level: v.level, location: v.location })
  }
}

export async function runEightfoldFeed(now = new Date(), opts: { boards?: readonly EightfoldBoard[] } = {}): Promise<EightfoldFeedResult> {
  const started = Date.now()
  const expiresAt = new Date(now.getTime() + THIRTY_DAYS_MS)
  const boards = opts.boards ?? EIGHTFOLD_BOARDS
  const res: EightfoldFeedResult = {
    boards: boards.length, boardsWhole: 0, pages: 0, usJobs: 0, confirmed: 0, archived: 0, revived: 0, reopened: 0, candidates: 0, fetched: 0, created: 0,
    skippedByScreen: 0, rateLimited: 0, stoppedAtBudget: false, failedHosts: [],
  }
  const kept: KeptJob[] = []
  // Every board at once: Eightfold paces each career site separately, so boards do not slow one another.
  await Promise.all(boards.map((b) => readBoard(b, now, started, expiresAt, res, kept).catch(() => { res.failedHosts.push(b.host) })))

  if (kept.length) {
    const companyIds = await linkPostingsToCompanies(kept.map((k) => k.posting.employer))
    const row = (k: KeptJob) => ({ ...boardRow(k, SRC, now, expiresAt), companyId: companyIds.get(k.posting.employer) ?? null })
    // An archived row of another source (the crawler) at the job's address is not held, so the job is fetched, but the address is
    // unique and createMany skipped it: 87 of 99 kept on 2026-12-30. That row is reopened with the text just read, as this feed's.
    const existing = await prisma.exclusiveJobPosting.findMany({ where: { url: { in: kept.map((k) => k.url) } }, select: { id: true, url: true, archivedAt: true } })
    const { fresh, reopen } = splitByExisting(kept, existing)
    for (const { job, id } of reopen) {
      await prisma.exclusiveJobPosting.update({ where: { id }, data: { ...row(job), archivedAt: null, closeReason: null } })
      res.reopened += 1
    }
    if (fresh.length) {
      const r = await prisma.exclusiveJobPosting.createMany({ skipDuplicates: true, data: fresh.map(row) })
      res.created = r.count
    }
  }
  captureServerEvent('system', 'eightfold_feed_run', { ...res, failedHosts: res.failedHosts.length })
  return res
}
