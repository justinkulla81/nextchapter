import 'server-only'
import { prisma } from '@/lib/prisma'
import { recordReaderRead } from '@/lib/jobs/reader-health'
import { lastFailureFor, noteAnswer } from '@/lib/jobs/reader-health-rules'
import { captureServerEvent } from '@/lib/posthog/server'
import { linkPostingsToCompanies } from '@/lib/companies/posting-company'
import { boardRow, judge, parseJobPostingLd, THIRTY_DAYS_MS, USER_AGENT, type KeptJob } from '@/lib/jobs/gov-feed-core'
import { screenImportedJob } from '@/lib/jobs/import-screen'
import { recordCoverage } from '@/lib/jobs/employer-coverage'
import { stampVerified } from '@/lib/jobs/liveness-store'
import { PHENOM_FEED_BOARDS, type PhenomFeedBoard } from '@/lib/jobs/phenom-boards'
import {
  boardsForRun, heldTwice, isUsJob, splitByExisting, jobTokens, linkToken, listLocation, localePath, phenomJobUrl, PHENOM_LIST_BUDGET_MS, PHENOM_MAX_NEW_PER_RUN, PHENOM_PAGE,
  PHENOM_SPLIT_OVER, PHENOM_TOTAL_BUDGET_MS, US_STATE_NAMES, type PhenomListJob,
} from '@/lib/jobs/phenom-feed-rules'

// The national Phenom feed (2026-12-19). About 100 large employers (CVS Health, Lowe's, PNC, U.S. Bank, Cisco, Humana, Thermo Fisher,
// BAE Systems ...) run their career sites on Phenom, whose site search (/widgets, the request the site's own search page makes) lists every
// open job; the job page carries the full text as JobPosting data. Each run lists one sixth of the boards (each board every 6 hours):
//   - jobs we already hold under any source (the crawler wrote Phenom links by jobId, older imports by jobSeqNo) are confirmed open;
//   - our own rows a complete list no longer holds are archived;
//   - new US jobs whose title passes the import screen are fetched (full text) and added through the same screen as every feed.
// Database reads per run: one url-prefix range per board (id, url, archivedAt, addedBy). Robots: the sites' robots.txt allow /widgets and /job/.

const ADDED_BY = 'phenom_feed'
const SRC = { addedBy: ADDED_BY, sourceName: 'Phenom', sourceCategory: 'employer' }

export interface PhenomFeedResult {
  boards: number
  boardsRead: number
  usJobs: number
  confirmed: number
  archived: number
  revived: number
  /** Archived rows of other sources at a listed job's address, reopened with the page just read. */
  reopened: number
  /** Our open rows of a job another source holds open too, closed as its duplicate. */
  stoodAside: number
  candidates: number
  fetched: number
  created: number
  skippedByScreen: number
  stoppedAtBudget: boolean
  failedHosts: string[]
}

/** A request that never outlives `deadline` (a run's budget), so the writes after the reads always have their time. */
async function request(url: string, init: RequestInit = {}, deadline = Infinity): Promise<Response | null> {
  const timeoutMs = Math.min(20_000, deadline - Date.now())
  if (timeoutMs <= 0) return null
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetch(url, { ...init, signal: controller.signal, headers: { 'User-Agent': USER_AGENT, 'Accept-Language': 'en-US', ...(init.headers ?? {}) } })
    noteAnswer(url, res.status, res.headers.get('cf-mitigated'))
    return res
  } catch {
    noteAnswer(url, 0)
    return null
  } finally {
    clearTimeout(timer)
  }
}

async function sitePath(host: string): Promise<string> {
  const res = await request(`https://${host}/`, { redirect: 'manual' })
  const location = res?.headers.get('location') ?? null
  if (location) return localePath(location)
  // No locale redirect: some sites have none and answer job pages at /job/<id> (Kohl's and Froedtert, whose /us/en/ is a 404:
  // every new job of theirs was fetched at /us/en/job/<id>, got a 404 and was dropped, 2026-12-30).
  const us = await request(`https://${host}/us/en/`, { redirect: 'manual' })
  return us?.status === 404 ? '' : 'us/en'
}

async function searchPage(host: string, from: number, deadline: number, state?: string): Promise<{ total: number; jobs: PhenomListJob[] } | null> {
  const body = {
    lang: 'en_us', deviceType: 'desktop', country: 'us', pageName: 'search-results', ddoKey: 'refineSearch', sortBy: '', subsearch: '', from,
    jobs: true, counts: false, all_fields: [], size: PHENOM_PAGE, clearAll: false, jdsource: 'facets', isSliderEnable: false, pageId: 'page20',
    siteType: 'external', keywords: '', global: true, selected_fields: state ? { state: [state] } : {}, locationData: {},
  }
  const res = await request(`https://${host}/widgets`, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(body) }, deadline)
  if (!res?.ok) return null
  try {
    const d = (await res.json()) as { refineSearch?: { totalHits?: number; data?: { jobs?: PhenomListJob[] } } }
    const jobs = d.refineSearch?.data?.jobs
    return jobs ? { total: d.refineSearch?.totalHits ?? 0, jobs } : null
  } catch {
    return null
  }
}

/** Every open US job of a board; complete is false when the list could not be read to the end. */
async function listBoard(host: string, deadline: number): Promise<{ jobs: PhenomListJob[]; complete: boolean } | null> {
  const first = await searchPage(host, 0, deadline)
  if (!first) return null
  const all = new Map<string, PhenomListJob>()
  const add = (js: PhenomListJob[]) => js.forEach((j) => { if (j.jobId && isUsJob(j)) all.set(j.jobId, j) })
  const readAll = async (state: string | undefined, firstPage: { total: number; jobs: PhenomListJob[] }) => {
    add(firstPage.jobs)
    for (let from = PHENOM_PAGE; from < Math.min(firstPage.total, 10_000); from += PHENOM_PAGE) {
      if (Date.now() > deadline) return false
      const p = await searchPage(host, from, deadline, state)
      if (!p) return false
      add(p.jobs)
      if (p.jobs.length < PHENOM_PAGE) break
    }
    return true
  }
  if (first.total <= PHENOM_SPLIT_OVER) {
    const complete = await readAll(undefined, first)
    return { jobs: [...all.values()], complete }
  }
  // Over Phenom's 10,000-result window: state by state, three at a time, starting at a different state each hour so a board too big
  // for one run's budget is covered across runs.
  let complete = true
  const start = Math.floor(Date.now() / 3_600_000) % US_STATE_NAMES.length
  const states = [...US_STATE_NAMES.slice(start), ...US_STATE_NAMES.slice(0, start)]
  let nextState = 0
  await Promise.all(Array.from({ length: 3 }, async () => {
    while (nextState < states.length) {
      const state = states[nextState++]
      if (Date.now() > deadline) { complete = false; return }
      const p = await searchPage(host, 0, deadline, state)
      if (!p) { complete = false; continue }
      if (!(await readAll(state, p)) || p.total > 10_000) complete = false
    }
  }))
  return { jobs: [...all.values()], complete }
}

export async function runPhenomFeed(now = new Date(), opts: { boards?: readonly PhenomFeedBoard[] } = {}): Promise<PhenomFeedResult> {
  const started = Date.now()
  const expiresAt = new Date(now.getTime() + THIRTY_DAYS_MS)
  const boards = opts.boards ?? boardsForRun(PHENOM_FEED_BOARDS, now)
  const res: PhenomFeedResult = { boards: boards.length, boardsRead: 0, usJobs: 0, confirmed: 0, archived: 0, revived: 0, reopened: 0, stoodAside: 0, candidates: 0, fetched: 0, created: 0, skippedByScreen: 0, stoppedAtBudget: false, failedHosts: [] }
  const todo: { board: PhenomFeedBoard; path: string; job: PhenomListJob }[] = []

  let nextBoard = 0
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (nextBoard < boards.length) {
      const board = boards[nextBoard++]
      const path = await sitePath(board.host)
      const listed = await listBoard(board.host, started + PHENOM_LIST_BUDGET_MS)
      const siteUrl = `https://${board.host}/`
      if (!listed) {
        res.failedHosts.push(board.host)
        await recordReaderRead({ url: siteUrl, employer: board.employer, ok: false, failure: lastFailureFor(siteUrl) })
        continue
      }
      await recordReaderRead({ url: siteUrl, employer: board.employer, ok: true })
      res.usJobs += listed.jobs.length
      const prefix = `https://${board.host}/`
      const onSite = await prisma.exclusiveJobPosting.findMany({
        where: { url: { gte: prefix, lt: prefix + '\uffff' } },
        select: { id: true, url: true, archivedAt: true, addedBy: true },
      })
      const listedTokens = new Set(listed.jobs.flatMap(jobTokens))
      const tokenOf = new Map(onSite.map((r) => [r.id, linkToken(r.url)]))
      const isListed = (id: string) => { const t = tokenOf.get(id); return !!t && listedTokens.has(t) }
      // Confirm every open row of any source the site still lists.
      const live = onSite.filter((r) => !r.archivedAt && isListed(r.id))
      const at = new Date()
      res.confirmed += await stampVerified(live.map((r) => ({ url: r.url, at })))
      const ours = onSite.filter((r) => r.addedBy === ADDED_BY)
      // A job another source also holds open: our row steps aside as its duplicate (and is not revived), so the job is listed once.
      const twice = heldTwice(onSite, listed.jobs, ADDED_BY)
      const stepAside = ours.filter((r) => !r.archivedAt && twice.has(r.id))
      for (let i = 0; i < stepAside.length; i += 1000) {
        const part = stepAside.slice(i, i + 1000)
        res.stoodAside += await prisma.$executeRaw`
          UPDATE "ExclusiveJobPosting" p SET "archivedAt" = ${at}, "closeReason" = 'duplicate', "duplicateOfId" = v.of
          FROM unnest(${part.map((r) => r.id)}::text[], ${part.map((r) => twice.get(r.id)!)}::text[]) AS v(id, of)
          WHERE p.id = v.id AND p."archivedAt" IS NULL`
      }
      const revive = ours.filter((r) => r.archivedAt && isListed(r.id) && !twice.has(r.id)).map((r) => r.id)
      if (revive.length) {
        const r = await prisma.exclusiveJobPosting.updateMany({ where: { id: { in: revive } }, data: { archivedAt: null, closeReason: null, lastVerifiedAt: at, lastConfirmedAt: at, expiresAt } })
        res.revived += r.count
      }
      const ourLive = ours.filter((r) => !r.archivedAt && isListed(r.id) && !twice.has(r.id)).map((r) => r.id)
      for (let i = 0; i < ourLive.length; i += 1000) {
        await prisma.exclusiveJobPosting.updateMany({ where: { id: { in: ourLive.slice(i, i + 1000) } }, data: { lastConfirmedAt: at, expiresAt } })
      }
      if (listed.complete) await recordCoverage({ system: 'phenom', host: board.host, employer: board.employer, siteJobs: listed.jobs.length, prefix })
      if (listed.complete) {
        res.boardsRead += 1
        const gone = ours.filter((r) => !r.archivedAt && !isListed(r.id)).map((r) => r.id)
        // A list that suddenly holds none of our jobs is a broken read, not every job closing.
        if (gone.length && gone.length < ours.filter((r) => !r.archivedAt).length) {
          const g = await prisma.exclusiveJobPosting.updateMany({ where: { id: { in: gone } }, data: { archivedAt: at, closeReason: 'removed' } })
          res.archived += g.count
        }
      }
      // New: no open row of any source holds the job. An archived row of another source (older teaser-only imports) does not count.
      const heldTokens = new Set(onSite.filter((r) => !r.archivedAt || r.addedBy === ADDED_BY).map((r) => linkToken(r.url)).filter(Boolean) as string[])
      for (const job of listed.jobs) {
        if (jobTokens(job).some((t) => heldTokens.has(t))) continue
        if (!job.title || !screenImportedJob(job.title, listLocation(job), { companyName: board.employer }).keep) continue
        todo.push({ board, path, job })
      }
    }
  }))

  const candidates = todo.slice(0, PHENOM_MAX_NEW_PER_RUN)
  res.candidates = candidates.length
  const kept: KeptJob[] = []
  let next = 0
  await Promise.all(Array.from({ length: 6 }, async () => {
    while (next < candidates.length) {
      if (Date.now() - started > PHENOM_TOTAL_BUDGET_MS) { res.stoppedAtBudget = true; return }
      const { board, path, job } = candidates[next++]
      const url = phenomJobUrl(board.host, path, job.jobId!)
      const page = await request(url, { headers: { Accept: 'text/html' } }, started + PHENOM_TOTAL_BUDGET_MS)
      const html = page?.ok ? await page.text().catch(() => null) : null
      const ld = html ? parseJobPostingLd(html) : null
      if (!ld) continue
      res.fetched += 1
      const posting = { ...ld, employer: board.employer, location: ld.location ?? listLocation(job) }
      const v = judge(posting, now)
      if (!v.keep) { res.skippedByScreen += 1; continue }
      kept.push({ url, posting, level: v.level, location: v.location })
    }
  }))

  if (kept.length) {
    const companyIds = await linkPostingsToCompanies(kept.map((k) => k.posting.employer))
    const row = (k: KeptJob) => ({ ...boardRow(k, SRC, now, expiresAt), companyId: companyIds.get(k.posting.employer) ?? null })
    // A job the site lists can sit at the same address as an archived row of another source (the November bulk import, the crawler):
    // it is not held, so it is fetched, but the address is unique and createMany skipped it, so the job stayed closed (88 of 89 kept
    // on 2026-12-30). That row is reopened with the page just read, and is this feed's from then on, so it is archived when it closes.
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
  captureServerEvent('system', 'phenom_feed_run', { ...res, failedHosts: res.failedHosts.length })
  return res
}
