import 'server-only'
import { prisma } from '@/lib/prisma'
import { captureServerEvent } from '@/lib/posthog/server'
import { linkPostingsToCompanies } from '@/lib/companies/posting-company'
import { boardRow, htmlToText, judge, THIRTY_DAYS_MS, USER_AGENT, type FeedPosting, type KeptJob } from '@/lib/jobs/gov-feed-core'
import { recordCoverage } from '@/lib/jobs/employer-coverage'
import { stampVerified } from '@/lib/jobs/liveness-store'
import { INTERFOLIO_BOARDS } from '@/lib/jobs/interfolio-boards'
import {
  INTERFOLIO_BUDGET_MS, INTERFOLIO_MAX_NEW_PER_RUN, INTERFOLIO_PAGE, interfolioDate, interfolioEmploymentType, interfolioIdOf, interfolioPositionId,
  interfolioPlace, interfolioUrl, type InterfolioBoard, type InterfolioResult,
} from '@/lib/jobs/interfolio-rules'

// The Interfolio faculty feed (owner, 2026-12-19: "Do interfolio"). Universities post faculty, lecturer, librarian and research jobs on
// Interfolio's Faculty Search (Columbia, Penn, NYU, UT Southwestern, Yale, UT Austin, UVA ...); the board held none of them. Each run
// reads every listed university's public job board (`logic.interfolio.com/byc-search/<tenant>/public_job_boards`, 25 a page, full
// posting text in the list, so no detail requests):
//   - jobs we already hold (any source, matched on the apply.interfolio.com position id) are confirmed open;
//   - when a board was read whole, our own rows it no longer lists are archived;
//   - new jobs pass the same import screen and feed rules as every feed (faculty ranks via Phase 1; adjunct, visiting, part-time,
//     postdoc-only and student roles stay out) and are added, up to 600 a run.
// Database reads per run: the apply.interfolio.com url range (id, url, archivedAt, addedBy), at most a few thousand narrow rows
// (~150 B) = under 2 MB a run, 2 runs a day = under 4 MB a day. Requests per run: ~1 per 25 jobs (~350 pages for ~8.7k jobs at ~100 universities).

const ADDED_BY = 'interfolio_feed'
const SRC = { addedBy: ADDED_BY, sourceName: 'Interfolio', sourceCategory: 'employer' }
const PREFIX = 'https://apply.interfolio.com/'

export interface InterfolioFeedResult {
  boards: number
  boardsComplete: number
  pages: number
  listed: number
  confirmed: number
  archived: number
  revived: number
  candidates: number
  created: number
  skippedByScreen: number
  skippedNonUs: number
  stoppedAtBudget: boolean
  failedBoards: number[]
}

type Page = { total_count?: number; results?: InterfolioResult[] }

async function listPage(tenant: number, page: number): Promise<Page | null> {
  const url = `https://logic.interfolio.com/byc-search/${tenant}/public_job_boards?page=${page}`
  for (let attempt = 0; attempt < 2; attempt++) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 30_000)
    try {
      const r = await fetch(url, { signal: controller.signal, headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' } })
      if (r.ok) return (await r.json()) as Page
      if (r.status === 404) return null
    } catch {
      // retried once
    } finally {
      clearTimeout(timer)
    }
  }
  return null
}

async function listBoard(b: InterfolioBoard, deadline: number, res: InterfolioFeedResult): Promise<{ jobs: InterfolioResult[]; complete: boolean; total: number } | null> {
  const first = await listPage(b.tenant, 1)
  if (!first) return null
  res.pages += 1
  const total = first.total_count ?? 0
  const jobs = [...(first.results ?? [])]
  const pages = Math.ceil(total / INTERFOLIO_PAGE)
  for (let p = 2; p <= pages; p++) {
    if (Date.now() > deadline) return { jobs, complete: false, total }
    const next = await listPage(b.tenant, p)
    if (!next) return { jobs, complete: false, total }
    res.pages += 1
    if (!next.results?.length) break
    jobs.push(...next.results)
  }
  return { jobs, complete: true, total }
}

function postingOf(b: InterfolioBoard, r: InterfolioResult): FeedPosting {
  const title = (r.name ?? '').replace(/\s+/g, ' ').trim()
  const description = htmlToText([r.description, r.qualifications ? `<h3>Qualifications</h3>${r.qualifications}` : ''].filter(Boolean).join('\n'))
  const place = interfolioPlace(r.location, b.home)
  return {
    title,
    employer: b.employer,
    location: place?.location ?? null,
    state: place?.state ?? null,
    description,
    postedAt: interfolioDate(r.open_date_raw),
    closesAt: interfolioDate(r.close_date_raw),
    employmentType: interfolioEmploymentType(title, description),
    salaryMin: null,
    salaryMax: null,
  }
}

export async function runInterfolioFeed(now = new Date(), opts: { boards?: readonly InterfolioBoard[] } = {}): Promise<InterfolioFeedResult> {
  const started = Date.now()
  const boards = opts.boards ?? INTERFOLIO_BOARDS
  const res: InterfolioFeedResult = {
    boards: boards.length, boardsComplete: 0, pages: 0, listed: 0, confirmed: 0, archived: 0, revived: 0, candidates: 0, created: 0,
    skippedByScreen: 0, skippedNonUs: 0, stoppedAtBudget: false, failedBoards: [],
  }
  // Every Interfolio row we hold, once (one host; a few thousand narrow rows).
  const held = await prisma.exclusiveJobPosting.findMany({
    where: { url: { gte: PREFIX, lt: PREFIX + '\uffff' } },
    select: { id: true, url: true, archivedAt: true, addedBy: true, companyName: true },
  })
  const byPos = new Map<string, typeof held>()
  for (const r of held) {
    const k = interfolioIdOf(r.url)
    if (k) byPos.set(k, [...(byPos.get(k) ?? []), r])
  }
  const kept: KeptJob[] = []
  const listedAnywhere = new Set<string>()
  let siteJobs = 0
  const incomplete = new Set<string>()
  let nextBoard = 0
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (nextBoard < boards.length) {
      const b = boards[nextBoard++]
      const listed = await listBoard(b, started + INTERFOLIO_BUDGET_MS, res)
      if (!listed) { res.failedBoards.push(b.tenant); incomplete.add(b.employer); continue }
      if (!listed.complete) res.stoppedAtBudget = true
      res.listed += listed.jobs.length
      for (const r of listed.jobs) {
        const pos = interfolioPositionId(r)
        if (!pos) continue
        listedAnywhere.add(pos)
        const rows = byPos.get(pos)
        if (rows?.some((x) => !x.archivedAt || x.addedBy === ADDED_BY)) continue
        if (kept.length + res.skippedByScreen + res.skippedNonUs >= INTERFOLIO_MAX_NEW_PER_RUN * 3) continue
        const posting = postingOf(b, r)
        if (!posting.title) continue
        if (!posting.state) { res.skippedNonUs += 1; continue }
        res.candidates += 1
        if (kept.length >= INTERFOLIO_MAX_NEW_PER_RUN) continue
        const v = judge(posting, now)
        if (!v.keep) { res.skippedByScreen += 1; continue }
        kept.push({ url: interfolioUrl(pos), posting, level: v.level, location: v.location, closesAt: posting.closesAt })
      }
      if (listed.complete) {
        res.boardsComplete += 1
        siteJobs += listed.total
      } else incomplete.add(b.employer)
    }
  }))

  // One coverage measure for the whole host (the rows share one url prefix, so a per-university count would count them all).
  if (res.boardsComplete === boards.length && boards.length) {
    await recordCoverage({ system: 'interfolio', host: 'apply.interfolio.com', site: 'all', employer: 'Interfolio universities', siteJobs, prefix: PREFIX })
  }
  // Our own rows that no board lists any more, for universities whose every board was read whole (two boards can share a name:
  // the University of Washington and its iSchool). A run that suddenly lists none of them is a broken read, not every job closing.
  const read = new Set(boards.map((b) => b.employer).filter((e) => !incomplete.has(e)))
  const ours = held.filter((r) => r.addedBy === ADDED_BY && !r.archivedAt && read.has(r.companyName))
  const gone = ours.filter((r) => { const k = interfolioIdOf(r.url); return k && !listedAnywhere.has(k) }).map((r) => r.id)
  if (gone.length && gone.length < ours.length) {
    const g = await prisma.exclusiveJobPosting.updateMany({ where: { id: { in: gone } }, data: { archivedAt: new Date(), closeReason: 'removed' } })
    res.archived = g.count
  }
  const at = new Date()
  const listedRows = held.filter((r) => { const k = interfolioIdOf(r.url); return k && listedAnywhere.has(k) })
  res.confirmed = await stampVerified(listedRows.filter((r) => !r.archivedAt).map((r) => ({ url: r.url, at })))
  const expiresAt = new Date(now.getTime() + THIRTY_DAYS_MS)
  const revive = listedRows.filter((r) => r.archivedAt && r.addedBy === ADDED_BY).map((r) => r.id)
  if (revive.length) {
    const r = await prisma.exclusiveJobPosting.updateMany({ where: { id: { in: revive } }, data: { archivedAt: null, closeReason: null, lastVerifiedAt: at, lastConfirmedAt: at, expiresAt } })
    res.revived = r.count
  }
  const ourLive = listedRows.filter((r) => !r.archivedAt && r.addedBy === ADDED_BY).map((r) => r.id)
  if (ourLive.length) await prisma.exclusiveJobPosting.updateMany({ where: { id: { in: ourLive } }, data: { lastConfirmedAt: at, expiresAt } })

  if (kept.length) {
    const companyIds = await linkPostingsToCompanies([...new Set(kept.map((k) => k.posting.employer))])
    const r = await prisma.exclusiveJobPosting.createMany({
      skipDuplicates: true,
      data: kept.map((k) => ({ ...boardRow(k, SRC, now, expiresAt), companyId: companyIds.get(k.posting.employer) ?? null })),
    })
    res.created = r.count
  }
  captureServerEvent('system', 'interfolio_feed_run', { ...res, failedBoards: res.failedBoards.length })
  return res
}
