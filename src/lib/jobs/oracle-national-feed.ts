import 'server-only'
import { prisma } from '@/lib/prisma'
import { recordReaderRead } from '@/lib/jobs/reader-health'
import { lastFailureFor, noteAnswer } from '@/lib/jobs/reader-health-rules'
import { captureServerEvent } from '@/lib/posthog/server'
import { linkPostingsToCompanies } from '@/lib/companies/posting-company'
import { boardRow, judge, THIRTY_DAYS_MS, USER_AGENT, type KeptJob } from '@/lib/jobs/gov-feed-core'
import type { BoardPost } from '@/lib/jobs/gov-board-core'
import { cleanOracleTitle, detailOracle, oracleUrl, type OracleBoard } from '@/lib/jobs/gov-oracle-core'
import { screenImportedJob } from '@/lib/jobs/import-screen'
import { recordCoverage } from '@/lib/jobs/employer-coverage'
import { stampVerified } from '@/lib/jobs/liveness-store'
import { splitByExisting } from '@/lib/jobs/phenom-feed-rules'
import { NATIONAL_ORACLE_BOARDS, type NationalOracleBoard } from '@/lib/jobs/oracle-national-boards'
import {
  isUsOracleLocation, ORACLE_LIST_BUDGET_MS, ORACLE_MAX_NEW_PER_RUN, ORACLE_PAGE, ORACLE_TOTAL_BUDGET_MS, oracleBoardsForRun, oracleIdOf,
  usLocationFacet, type OracleLocationFacet,
} from '@/lib/jobs/oracle-national-rules'

// The national Oracle Recruiting Cloud feed (2026-12-19). About 300 employers list their jobs on Oracle's candidate-experience sites
// (JPMorgan Chase, Oracle, Albertsons/Safeway, Providence, Mayo Clinic, WSP, BNY, Ford, BDO, Marriott, Hilton, Honeywell, Texas Instruments,
// Chubb, Emerson ...). The crawler held ~27k of their open jobs: JPMorgan 1,078 of 4,640 US jobs, Albertsons 821 of 7,645. Each run reads
// one sixth of the sites (each site every 6 hours) through the public job-list REST the site itself calls:
//   - the site's US jobs (its "United States" location facet), 200 a page;
//   - jobs we already hold under any source (the crawler writes the same links; matched by host and requisition id, whatever site code
//     the link carries) are confirmed open;
//   - when the whole list was read, our own rows no longer listed are archived;
//   - new jobs whose title passes the import screen are fetched (full text) and added through the same screen as every feed.
// Database reads per run: each site's host url range (id, url, archivedAt, addedBy), ~50 sites, ~5k narrow rows (~150 B), ~1 MB a run,
// ~25 MB a day. Requests per run: ~50 sites x (1 + US jobs / 200) list pages, plus up to 450 job details.

const ADDED_BY = 'oracle_national_feed'
const SRC = { addedBy: ADDED_BY, sourceName: 'Oracle Recruiting', sourceCategory: 'employer' }

export interface OracleNationalResult {
  boards: number
  boardsComplete: number
  pages: number
  listed: number
  confirmed: number
  archived: number
  revived: number
  candidates: number
  fetched: number
  created: number
  /** Archived rows of other sources at a kept job's address, reopened as this feed's. */
  reopened: number
  skippedByScreen: number
  stoppedAtBudget: boolean
  failedSites: string[]
}

type Req = { Id: string; Title?: string; PostedDate?: string; PrimaryLocation?: string; JobSchedule?: string }
type Page = { TotalJobsCount?: number; requisitionList?: Req[]; locationsFacet?: OracleLocationFacet[] }
type ListAnswer = { items?: Page[] }

const q = (s: string) => encodeURIComponent(s).replace(/%3B/g, ';').replace(/%3D/g, '=').replace(/%2C/g, ',')

async function listPage(b: NationalOracleBoard, offset: number, usId: string | null): Promise<Page | null> {
  const facet = usId ? `,selectedLocationsFacet=${usId}` : ',facetsList=LOCATIONS'
  const finder = `findReqs;siteNumber=${b.site}${facet},limit=${ORACLE_PAGE},offset=${offset},sortBy=POSTING_DATES_DESC`
  const url = `https://${b.host}/hcmRestApi/resources/latest/recruitingCEJobRequisitions?onlyData=true&expand=requisitionList.secondaryLocations&finder=${q(finder)}`
  for (let attempt = 0; attempt < 2; attempt++) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 40_000)
    try {
      const r = await fetch(url, { signal: controller.signal, headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' } })
      noteAnswer(url, r.status, r.headers.get('cf-mitigated'))
      if (r.ok) return ((await r.json()) as ListAnswer).items?.[0] ?? null
      await r.body?.cancel()
    } catch {
      noteAnswer(url, 0)
      // retried once
    } finally {
      clearTimeout(timer)
    }
  }
  return null
}

async function listSite(b: NationalOracleBoard, deadline: number, res: OracleNationalResult): Promise<{ posts: Req[]; complete: boolean; siteJobs: number } | null> {
  const first = await listPage(b, 0, null)
  if (!first) return null
  res.pages += 1
  const us = usLocationFacet(first.locationsFacet)
  let page = first
  if (us) {
    const f = await listPage(b, 0, us.id)
    if (!f) return null
    res.pages += 1
    page = f
  }
  const total = page.TotalJobsCount ?? 0
  const posts = new Map<string, Req>()
  const add = (rs: Req[] | undefined) => (rs ?? []).forEach((r) => { if (r.Id && r.Title && (us || isUsOracleLocation(r.PrimaryLocation))) posts.set(String(r.Id), r) })
  add(page.requisitionList)
  for (let offset = ORACLE_PAGE; offset < total; offset += ORACLE_PAGE) {
    if (Date.now() > deadline) return { posts: [...posts.values()], complete: false, siteJobs: total }
    const p = await listPage(b, offset, us?.id ?? null)
    if (!p) return { posts: [...posts.values()], complete: false, siteJobs: total }
    res.pages += 1
    if (!p.requisitionList?.length) break
    add(p.requisitionList)
  }
  return { posts: [...posts.values()], complete: true, siteJobs: us ? us.count : posts.size }
}

export async function runOracleNationalFeed(now = new Date(), opts: { boards?: readonly NationalOracleBoard[] } = {}): Promise<OracleNationalResult> {
  const started = Date.now()
  const expiresAt = new Date(now.getTime() + THIRTY_DAYS_MS)
  const boards = opts.boards ?? oracleBoardsForRun(NATIONAL_ORACLE_BOARDS, now)
  const res: OracleNationalResult = {
    boards: boards.length, boardsComplete: 0, pages: 0, listed: 0, confirmed: 0, archived: 0, revived: 0, candidates: 0, fetched: 0, created: 0, reopened: 0,
    skippedByScreen: 0, stoppedAtBudget: false, failedSites: [],
  }
  const todo: { board: OracleBoard; post: BoardPost }[] = []
  let nextBoard = 0
  await Promise.all(Array.from({ length: 8 }, async () => {
    while (nextBoard < boards.length) {
      const b = boards[nextBoard++]
      const listed = await listSite(b, started + ORACLE_LIST_BUDGET_MS, res)
      const siteUrl = `https://${b.host}/`
      await recordReaderRead({ url: siteUrl, employer: b.employer, ok: !!listed, failure: listed ? null : lastFailureFor(siteUrl) })
      if (!listed) { res.failedSites.push(`${b.host}/${b.site}`); continue }
      res.listed += listed.posts.length
      const board: OracleBoard = { host: b.host, site: b.site, employer: b.employer, place: 'United States' }
      const listedIds = new Set(listed.posts.map((p) => String(p.Id)))
      // The host's whole range: the crawler's links sometimes carry a site code other than the site number (/sites/CX/ for CX_1).
      const prefix = `https://${b.host}/hcmUI/`
      const onHost = await prisma.exclusiveJobPosting.findMany({
        where: { url: { gte: prefix, lt: prefix + '\uffff' } },
        select: { id: true, url: true, archivedAt: true, addedBy: true },
      })
      const idOf = new Map(onHost.map((r) => [r.id, oracleIdOf(r.url)]))
      const isListed = (rowId: string) => { const k = idOf.get(rowId); return !!k && listedIds.has(k) }
      const at = new Date()
      res.confirmed += await stampVerified(onHost.filter((r) => !r.archivedAt && isListed(r.id)).map((r) => ({ url: r.url, at })))
      // Our own rows of this site only: another site on the same host is another board.
      const ours = onHost.filter((r) => r.addedBy === ADDED_BY && r.url.includes(`/sites/${b.site}/job/`))
      const revive = ours.filter((r) => r.archivedAt && isListed(r.id)).map((r) => r.id)
      if (revive.length) {
        const r = await prisma.exclusiveJobPosting.updateMany({ where: { id: { in: revive } }, data: { archivedAt: null, closeReason: null, lastVerifiedAt: at, lastConfirmedAt: at, expiresAt } })
        res.revived += r.count
      }
      const ourLive = ours.filter((r) => !r.archivedAt && isListed(r.id)).map((r) => r.id)
      if (ourLive.length) await prisma.exclusiveJobPosting.updateMany({ where: { id: { in: ourLive } }, data: { lastConfirmedAt: at, expiresAt } })
      if (listed.complete) {
        res.boardsComplete += 1
        await recordCoverage({ system: 'oracle', host: b.host, site: b.site, employer: b.employer, siteJobs: listed.siteJobs, prefix })
        const open = ours.filter((r) => !r.archivedAt)
        const gone = open.filter((r) => !isListed(r.id)).map((r) => r.id)
        // A list that suddenly holds none of our jobs is a broken read, not every job closing.
        if (gone.length && gone.length < open.length) {
          const g = await prisma.exclusiveJobPosting.updateMany({ where: { id: { in: gone } }, data: { archivedAt: at, closeReason: 'removed' } })
          res.archived += g.count
        }
      }
      const heldIds = new Set(onHost.filter((r) => !r.archivedAt || r.addedBy === ADDED_BY).map((r) => idOf.get(r.id)).filter(Boolean) as string[])
      for (const r of listed.posts) {
        const id = String(r.Id)
        if (heldIds.has(id)) continue
        const title = cleanOracleTitle(r.Title ?? '')
        if (!screenImportedJob(title, (r.PrimaryLocation ?? '').replace(/,\s*United States$/i, '') || null, { companyName: b.employer }).keep) continue
        todo.push({ board, post: { key: id, title, data: r } })
      }
    }
  }))

  // Spread the run's new jobs across its sites, so one large site does not take every slot.
  const bySite = new Map<string, { board: OracleBoard; post: BoardPost }[]>()
  for (const t of todo) { const k = `${t.board.host}/${t.board.site}`; bySite.set(k, [...(bySite.get(k) ?? []), t]) }
  const queues = [...bySite.values()]
  const candidates: { board: OracleBoard; post: BoardPost }[] = []
  for (let i = 0; candidates.length < ORACLE_MAX_NEW_PER_RUN && queues.some((qq) => qq.length > i); i++) {
    for (const qq of queues) if (qq[i] && candidates.length < ORACLE_MAX_NEW_PER_RUN) candidates.push(qq[i])
  }
  res.candidates = candidates.length
  const kept: KeptJob[] = []
  let next = 0
  await Promise.all(Array.from({ length: 8 }, async () => {
    while (next < candidates.length) {
      if (Date.now() - started > ORACLE_TOTAL_BUDGET_MS) { res.stoppedAtBudget = true; return }
      const { board, post } = candidates[next++]
      const posting = await detailOracle(board, post)
      if (!posting) continue
      res.fetched += 1
      const v = judge(posting, now)
      if (!v.keep) { res.skippedByScreen += 1; continue }
      kept.push({ url: oracleUrl(board, post.key), posting, level: v.level, location: v.location })
    }
  }))

  if (kept.length) {
    const companyIds = await linkPostingsToCompanies([...new Set(kept.map((k) => k.posting.employer))])
    const row = (k: KeptJob) => ({ ...boardRow(k, SRC, now, expiresAt), companyId: companyIds.get(k.posting.employer) ?? null })
    // An archived row of another source (the crawler) at the job's address is not held, so the job is fetched, but the address is
    // unique and createMany skipped it: 63 of 259 kept were created on 2026-12-30 (1,405 archived crawler rows on Oracle's own
    // site alone), and the same jobs were fetched again every run. That row is reopened with the text just read, as this feed's.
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
  captureServerEvent('system', 'oracle_national_feed_run', { ...res, failedSites: res.failedSites.length })
  return res
}
