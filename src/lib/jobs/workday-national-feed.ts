import 'server-only'
import { prisma } from '@/lib/prisma'
import { recordReaderRead } from '@/lib/jobs/reader-health'
import { lastFailureFor, noteAnswer } from '@/lib/jobs/reader-health-rules'
import { captureServerEvent } from '@/lib/posthog/server'
import { linkPostingsToCompanies } from '@/lib/companies/posting-company'
import { boardRow, judge, THIRTY_DAYS_MS, USER_AGENT, type KeptJob } from '@/lib/jobs/gov-feed-core'
import { fetchDetail, jobUrl, type WorkdayBoard, type WorkdayListing } from '@/lib/jobs/gov-workday-core'
import { screenImportedJob } from '@/lib/jobs/import-screen'
import { recordCoverage } from '@/lib/jobs/employer-coverage'
import { stampVerified } from '@/lib/jobs/liveness-store'
import { classifyLocation, isClearlyUsLocation } from '@/lib/jobs/us-location'
import { workdayKey } from '@/lib/jobs/board-reverify-rules'
import { NATIONAL_WORKDAY_BOARDS, type NationalWorkdayBoard } from '@/lib/jobs/workday-national-boards'
import {
  boardsForRun, splitFacet, usFacet, WORKDAY_LIST_BUDGET_MS, WORKDAY_MAX_NEW_PER_RUN, WORKDAY_PAGE, WORKDAY_SEARCH_CAP, WORKDAY_TOTAL_BUDGET_MS,
  type WorkdayFacet,
} from '@/lib/jobs/workday-national-rules'

// The national Workday feed (2026-12-19). About 230 large employers (Capital One, Leidos, Bank of America, Booz Allen, NVIDIA, Morgan Stanley,
// Micron, Johnson Controls, Salesforce, PwC, Stryker, GM, Fidelity, Caterpillar, Wells Fargo, Intel ...) list about 148,000 jobs on their own
// Workday sites; we held about 50,000 of them, all from the crawler. Each run reads one eighth of the sites (each site every 8 hours) through
// the public job-list request the site itself makes:
//   - the site's US jobs when it has a country facet; over Workday's 2,000-result search cap, facet by facet (job category or location);
//   - jobs we already hold under any source (the crawler writes the same links, matched by requisition) are confirmed open;
//   - when the whole list was read, our own rows no longer listed are archived;
//   - new jobs whose title passes the import screen are fetched (full text) and added through the same screen as every feed, at every level
//     from entry up (the ATS feed keeps manager and up only).
// Database reads per run: the tenant's url range (id, url, archivedAt, addedBy) per site, ~30 sites, ~6k narrow rows (~150 B), ~1 MB a run.

const ADDED_BY = 'workday_national_feed'
const SRC = { addedBy: ADDED_BY, sourceName: 'Workday', sourceCategory: 'employer' }

export interface WorkdayNationalResult {
  boards: number
  boardsComplete: number
  pages: number
  listed: number
  confirmed: number
  archived: number
  revived: number
  candidates: number
  fetched: number
  detailFailures?: Record<string, number>
  challengedSites?: number
  created: number
  skippedByScreen: number
  skippedNotUs: number
  /** New jobs left unread because their listing already names a place abroad ("Bordeaux", "Crawley"): no page fetched. */
  listedAbroad: number
  stoppedAtBudget: boolean
  failedSites: string[]
}

type ListAnswer = { total?: number; jobPostings?: WorkdayListing[]; facets?: WorkdayFacet[] }

async function listPage(b: NationalWorkdayBoard, offset: number, appliedFacets: Record<string, string[]>): Promise<ListAnswer | null> {
  const tenant = b.host.split('.')[0]
  for (let attempt = 0; attempt < 2; attempt++) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 20_000)
    try {
      const url = `https://${b.host}.myworkdayjobs.com/wday/cxs/${tenant}/${b.site}/jobs`
      const r = await fetch(url, {
        method: 'POST',
        signal: controller.signal,
        headers: { 'User-Agent': USER_AGENT, Accept: 'application/json', 'Content-Type': 'application/json', 'Accept-Language': 'en-US' },
        body: JSON.stringify({ appliedFacets, limit: WORKDAY_PAGE, offset, searchText: '' }),
      })
      noteAnswer(url, r.status, r.headers.get('cf-mitigated'))
      if (r.ok) return (await r.json()) as ListAnswer
      await r.body?.cancel()
    } catch {
      noteAnswer(`https://${b.host}.myworkdayjobs.com/`, 0)
      // retried once
    } finally {
      clearTimeout(timer)
    }
  }
  return null
}

/** Every job one query answers, to the search cap. Workday gives the total on the first page only. */
async function readQuery(b: NationalWorkdayBoard, applied: Record<string, string[]>, first: ListAnswer, deadline: number, res: WorkdayNationalResult, into: Map<string, WorkdayListing>): Promise<boolean> {
  const add = (ps: WorkdayListing[] | undefined) => (ps ?? []).forEach((p) => { if (p.title && p.externalPath) into.set(p.externalPath, p) })
  add(first.jobPostings)
  const total = Math.min(first.total ?? 0, WORKDAY_SEARCH_CAP)
  for (let offset = WORKDAY_PAGE; offset < total; offset += WORKDAY_PAGE) {
    if (Date.now() > deadline) return false
    const p = await listPage(b, offset, applied)
    if (!p) return false
    res.pages += 1
    if (!p.jobPostings?.length) break
    add(p.jobPostings)
  }
  return (first.total ?? 0) <= WORKDAY_SEARCH_CAP
}

async function listSite(b: NationalWorkdayBoard, deadline: number, res: WorkdayNationalResult): Promise<{ posts: WorkdayListing[]; complete: boolean; siteJobs: number } | null> {
  let first = await listPage(b, 0, {})
  if (!first) return null
  res.pages += 1
  let base: Record<string, string[]> = {}
  const us = usFacet(first.facets)
  if (us) {
    base = { [us.param]: [us.id] }
    const f = await listPage(b, 0, base)
    if (!f) return null
    res.pages += 1
    first = f
  }
  const all = new Map<string, WorkdayListing>()
  const total = first.total ?? 0
  if (total <= WORKDAY_SEARCH_CAP) {
    const complete = await readQuery(b, base, first, deadline, res, all)
    return { posts: [...all.values()], complete, siteJobs: total }
  }
  const split = splitFacet(first.facets, total, us?.param ?? null)
  if (!split) {
    await readQuery(b, base, first, deadline, res, all)
    return { posts: [...all.values()], complete: false, siteJobs: total }
  }
  let complete = true
  for (const id of split.ids) {
    if (Date.now() > deadline) { complete = false; break }
    const applied = { ...base, [split.param]: [id] }
    const f = await listPage(b, 0, applied)
    if (!f) { complete = false; continue }
    res.pages += 1
    if (!(await readQuery(b, applied, f, deadline, res, all))) complete = false
  }
  return { posts: [...all.values()], complete, siteJobs: total }
}

export async function runWorkdayNationalFeed(now = new Date(), opts: { boards?: readonly NationalWorkdayBoard[] } = {}): Promise<WorkdayNationalResult> {
  const started = Date.now()
  const expiresAt = new Date(now.getTime() + THIRTY_DAYS_MS)
  const boards = opts.boards ?? boardsForRun(NATIONAL_WORKDAY_BOARDS, now)
  const res: WorkdayNationalResult = {
    boards: boards.length, boardsComplete: 0, pages: 0, listed: 0, confirmed: 0, archived: 0, revived: 0, candidates: 0, fetched: 0, created: 0,
    skippedByScreen: 0, skippedNotUs: 0, listedAbroad: 0, stoppedAtBudget: false, failedSites: [],
  }
  const todo: { board: WorkdayBoard; post: WorkdayListing }[] = []
  let nextBoard = 0
  await Promise.all(Array.from({ length: 10 }, async () => {
    while (nextBoard < boards.length) {
      const b = boards[nextBoard++]
      const listed = await listSite(b, started + WORKDAY_LIST_BUDGET_MS, res)
      const siteUrl = `https://${b.host}.myworkdayjobs.com/${b.site}/`
      if (!listed) {
        res.failedSites.push(`${b.host}/${b.site}`)
        await recordReaderRead({ url: siteUrl, employer: b.employer, ok: false, failure: lastFailureFor(siteUrl) ?? 'error' })
        continue
      }
      await recordReaderRead({ url: siteUrl, employer: b.employer, ok: true })
      res.listed += listed.posts.length
      const board: WorkdayBoard = { ...b, place: 'United States' }
      const listedKeys = new Set(listed.posts.map((p) => workdayKey(p.externalPath.split('/').pop() ?? '')).filter(Boolean) as string[])
      // The whole tenant: the crawler's links sometimes carry a locale (/en-US/<site>/...).
      const prefix = `https://${b.host}.myworkdayjobs.com/`
      const onSite = (await prisma.exclusiveJobPosting.findMany({
        where: { url: { gte: prefix, lt: prefix + '\uffff' } },
        select: { id: true, url: true, archivedAt: true, addedBy: true },
      })).filter((r) => r.url.includes(`/${b.site}/`))
      const keyOf = new Map(onSite.map((r) => [r.id, workdayKey(r.url.split('?')[0].split('/').pop() ?? '')]))
      const isListed = (id: string) => { const k = keyOf.get(id); return !!k && listedKeys.has(k) }
      const at = new Date()
      res.confirmed += await stampVerified(onSite.filter((r) => !r.archivedAt && isListed(r.id)).map((r) => ({ url: r.url, at })))
      const ours = onSite.filter((r) => r.addedBy === ADDED_BY)
      const revive = ours.filter((r) => r.archivedAt && isListed(r.id)).map((r) => r.id)
      if (revive.length) {
        const r = await prisma.exclusiveJobPosting.updateMany({ where: { id: { in: revive } }, data: { archivedAt: null, closeReason: null, lastVerifiedAt: at, lastConfirmedAt: at, expiresAt } })
        res.revived += r.count
      }
      const ourLive = ours.filter((r) => !r.archivedAt && isListed(r.id)).map((r) => r.id)
      if (ourLive.length) await prisma.exclusiveJobPosting.updateMany({ where: { id: { in: ourLive } }, data: { lastConfirmedAt: at, expiresAt } })
      await recordCoverage({ system: 'workday', host: b.host, site: b.site, employer: b.employer, siteJobs: listed.siteJobs, prefix: `${prefix}${b.site}/` })
      if (listed.complete) {
        res.boardsComplete += 1
        const open = ours.filter((r) => !r.archivedAt)
        const gone = open.filter((r) => !isListed(r.id)).map((r) => r.id)
        // A list that suddenly holds none of our jobs is a broken read, not every job closing.
        if (gone.length && gone.length < open.length) {
          const g = await prisma.exclusiveJobPosting.updateMany({ where: { id: { in: gone } }, data: { archivedAt: at, closeReason: 'removed' } })
          res.archived += g.count
        }
      }
      const heldKeys = new Set(onSite.filter((r) => !r.archivedAt || r.addedBy === ADDED_BY).map((r) => keyOf.get(r.id)).filter(Boolean) as string[])
      for (const post of listed.posts) {
        const key = workdayKey(post.externalPath.split('/').pop() ?? '')
        if (!key || heldKeys.has(key)) continue
        // Sites with no country filter list every job worldwide; one whose listing names a place abroad is not fetched (2027-01-02:
        // 4,120 of 5,592 fetched pages in two days were abroad, refetched daily, using up the run's cap). "3 Locations" is still read.
        if (post.locationsText && classifyLocation(post.locationsText) === 'non_us') { res.listedAbroad += 1; continue }
        if (!screenImportedJob(post.title, post.locationsText || null, { companyName: b.employer }).keep) continue
        todo.push({ board, post })
      }
    }
  }))

  // Spread the run's new jobs across its sites, so one large site does not take every slot.
  const bySite = new Map<string, { board: WorkdayBoard; post: WorkdayListing }[]>()
  for (const t of todo) { const k = `${t.board.host}/${t.board.site}`; bySite.set(k, [...(bySite.get(k) ?? []), t]) }
  const queues = [...bySite.values()]
  // Every new job, in turn across sites; at most WORKDAY_MAX_NEW_PER_RUN of them are asked for.
  const candidates: { board: WorkdayBoard; post: WorkdayListing }[] = []
  for (let i = 0; queues.some((q) => q.length > i); i++) {
    for (const q of queues) if (q[i]) candidates.push(q[i])
  }
  const kept: KeptJob[] = []
  let next = 0
  let asked = 0
  // Four at a time (eight lost most reads on 2026-12-21); detailFailures says why the rest were not read.
  const failures: Record<string, number> = {}
  // Sites whose job pages answered with a bot challenge, counted for the run's result. They are not skipped: a challenged site still
  // answers some of its job pages (2026-12-28: 71 of 450 read), and skipping it after one challenge cut runs to 5-31 pages (#2215).
  const challenged = new Set<string>()
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (next < candidates.length && asked < WORKDAY_MAX_NEW_PER_RUN) {
      if (Date.now() - started > WORKDAY_TOTAL_BUDGET_MS) { res.stoppedAtBudget = true; return }
      const { board, post } = candidates[next++]
      const site = `${board.host}/${board.site}`
      asked += 1
      // This read's own failure, then added to the run's tally: four reads run at once, so the shared tally cannot say whose it was.
      const mine: Record<string, number> = {}
      const posting = await fetchDetail(board, post, mine)
      for (const [k, v] of Object.entries(mine)) failures[k] = (failures[k] ?? 0) + v
      if (mine['429-challenge']) challenged.add(site)
      if (!posting) continue
      res.fetched += 1
      // A job whose own place does not name a US state is kept only when its listing says outright it is in the US.
      if (!posting.state && !isClearlyUsLocation(post.locationsText)) { res.skippedNotUs += 1; continue }
      const v = judge(posting, now)
      if (!v.keep) { res.skippedByScreen += 1; continue }
      kept.push({ url: jobUrl(board, post.externalPath), posting, level: v.level, location: v.location })
    }
  }))

  res.candidates = asked
  if (Object.keys(failures).length) res.detailFailures = failures
  if (challenged.size) res.challengedSites = challenged.size
  if (kept.length) {
    const companyIds = await linkPostingsToCompanies([...new Set(kept.map((k) => k.posting.employer))])
    const r = await prisma.exclusiveJobPosting.createMany({
      skipDuplicates: true,
      data: kept.map((k) => ({ ...boardRow(k, SRC, now, expiresAt), companyId: companyIds.get(k.posting.employer) ?? null })),
    })
    res.created = r.count
  }
  captureServerEvent('system', 'workday_national_feed_run', { ...res, failedSites: res.failedSites.length })
  return res
}
