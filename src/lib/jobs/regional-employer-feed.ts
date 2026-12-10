import 'server-only'
import { runBoardFeed, type BoardFeedResult } from '@/lib/jobs/gov-board-feed'
import type { BoardAdapter } from '@/lib/jobs/gov-board-core'
import { decodeEntities, htmlToText, USER_AGENT, type FeedPosting } from '@/lib/jobs/gov-feed-core'
import { boardPrefix, fetchDetail, jobUrl, listBoard, worthFetching, yearlyPayFrom, type WorkdayBoard, type WorkdayListing } from '@/lib/jobs/gov-workday-core'
import { statesFromLocation } from '@/lib/pay/market-pay'
import { detailUkg, listUkg, ukgLocation, ukgUrl, type UkgBoard } from '@/lib/jobs/gov-ukg-core'
import { detailOracle, listOracle, oracleUrl, type OracleBoard } from '@/lib/jobs/gov-oracle-core'
import {
  inRegion,
  regionPlace,
  REGIONAL_ASHBY_BOARDS,
  REGIONAL_GREENHOUSE_BOARDS,
  REGIONAL_ORACLE_BOARDS,
  REGIONAL_UKG_BOARDS,
  REGIONAL_WORKDAY_BOARDS,
  type RegionalBoard,
} from '@/lib/jobs/regional-employer-boards'

// Weekly (in bundle-gov-jobs-2). The open jobs of a region's large private employers, read from each employer's own job
// system (Workday, UKG, Oracle Recruiting, Greenhouse, Ashby), kept to the jobs located in the region (regional-employer-boards.ts), through
// the same import screen as every other feed. Started for the One Louisville pilot (2026-12-10).
//
// A job already on the board under another source (an ncrawl import of the same url) is not fetched again
// (knownFromAnySource). Database reads per run: one url-prefix range read per board (id, url, archivedAt, addedBy only,
// ~150 bytes a row) and company links for new jobs; writes are the new rows and re-confirmations.

const ADDED_BY = 'regional_employer_feed'

async function getJson(url: string, timeoutMs = 20_000): Promise<unknown | null> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetch(url, { signal: controller.signal, headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' } })
    return res.ok ? await res.json() : null
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

/** A posting from a list entry that already carries the full text (Greenhouse, Lever, Ashby). */
function posting(employer: string, title: string, location: string, html: string, postedAt: string | number | null | undefined, timeType?: string): FeedPosting {
  const description = htmlToText(decodeEntities(html))
  const pay = yearlyPayFrom(description)
  const posted = postedAt != null ? new Date(postedAt) : null
  return {
    title: decodeEntities(title).trim(),
    employer,
    location,
    state: statesFromLocation(location).states[0] ?? null,
    description,
    postedAt: posted && !Number.isNaN(posted.getTime()) ? posted : null,
    employmentType: /full/i.test(timeType ?? '') ? 'full_time' : /part/i.test(timeType ?? '') ? 'part_time' : null,
    salaryMin: pay?.min ?? null,
    salaryMax: pay?.max ?? null,
  }
}

/** Workday: the list says where each job is ("Louisville, KY", or "3 Locations"); detail is fetched only for regional jobs. */
export const regionalWorkdayAdapter: BoardAdapter<WorkdayBoard & RegionalBoard> = {
  addedBy: ADDED_BY,
  sourceName: 'Workday',
  sourceCategory: 'employer',
  knownFromAnySource: true,
  boards: REGIONAL_WORKDAY_BOARDS,
  prefix: boardPrefix,
  urlOf: (b, p) => jobUrl(b, p.key),
  list: async (b, deadline) => {
    const { posts, complete } = await listBoard(b, deadline)
    // "N Locations" cannot be judged from the list; the detail's own location decides those.
    const near = posts.filter((p) => inRegion(p.locationsText) || /^\d+ locations$/i.test(p.locationsText ?? ''))
    return { posts: near.map((p) => ({ key: p.externalPath, title: p.title, data: p })), complete }
  },
  detail: async (b, p) => {
    const listing = p.data as WorkdayListing
    const d = await fetchDetail(b, listing)
    if (!d) return null
    // fetchDetail falls back to the board's place when the job's own location is not a US place; for a multi-location
    // job that fallback says nothing, so only the job's own location counts. (A national board's place is
    // 'United States', which is never in the region.)
    if (inRegion(listing.locationsText)) return d
    return inRegion(d.location) && (b.searchText || d.location !== b.place) ? d : null
  },
  worth: worthFetching,
}

type GhJob = { title: string; absolute_url: string; location?: { name?: string }; content?: string; updated_at?: string }
export const regionalGreenhouseAdapter: BoardAdapter<RegionalBoard & { token: string }> = {
  addedBy: ADDED_BY,
  sourceName: 'Greenhouse',
  sourceCategory: 'employer',
  knownFromAnySource: true,
  boards: REGIONAL_GREENHOUSE_BOARDS,
  prefix: (b) => `https://job-boards.greenhouse.io/${b.token}/`,
  urlOf: (b, p) => `https://job-boards.greenhouse.io/${b.token}/jobs/${p.key}`,
  list: async (b) => {
    const d = (await getJson(`https://boards-api.greenhouse.io/v1/boards/${b.token}/jobs?content=true`)) as { jobs?: (GhJob & { id: number })[] } | null
    if (!d?.jobs) return { posts: [], complete: false }
    const near = d.jobs.filter((j) => inRegion(j.location?.name))
    return { posts: near.map((j) => ({ key: String(j.id), title: j.title, data: j })), complete: true }
  },
  detail: async (b, p) => {
    const j = p.data as GhJob
    return posting(b.employer, j.title, j.location?.name ?? b.place, j.content ?? '', j.updated_at)
  },
  worth: worthFetching,
}

// UKG and Oracle: the list carries each job's first (UKG) or primary (Oracle) location, the same one the detail uses.
export const regionalUkgAdapter: BoardAdapter<UkgBoard & RegionalBoard> = {
  addedBy: ADDED_BY,
  sourceName: 'UKG',
  sourceCategory: 'employer',
  knownFromAnySource: true,
  boards: REGIONAL_UKG_BOARDS,
  prefix: (b) => ukgUrl(b, ''),
  urlOf: (b, p) => ukgUrl(b, p.key),
  list: async (b, deadline) => {
    const { posts, complete } = await listUkg(b, deadline)
    return { posts: posts.filter((p) => inRegion(ukgLocation(p.data as Parameters<typeof ukgLocation>[0]))), complete }
  },
  detail: detailUkg,
  worth: worthFetching,
}

export const regionalOracleAdapter: BoardAdapter<OracleBoard & RegionalBoard> = {
  addedBy: ADDED_BY,
  sourceName: 'Oracle Recruiting',
  sourceCategory: 'employer',
  knownFromAnySource: true,
  boards: REGIONAL_ORACLE_BOARDS,
  prefix: (b) => oracleUrl(b, ''),
  urlOf: (b, p) => oracleUrl(b, p.key),
  list: async (b, deadline) => {
    const { posts, complete } = await listOracle(b, deadline)
    return { posts: posts.filter((p) => inRegion((p.data as { PrimaryLocation?: string }).PrimaryLocation)), complete }
  },
  detail: detailOracle,
  worth: worthFetching,
}

type AshbyJob = { id: string; title: string; location?: string; descriptionHtml?: string; publishedAt?: string; employmentType?: string; jobUrl?: string }
export const regionalAshbyAdapter: BoardAdapter<RegionalBoard & { token: string }> = {
  addedBy: ADDED_BY,
  sourceName: 'Ashby',
  sourceCategory: 'employer',
  knownFromAnySource: true,
  boards: REGIONAL_ASHBY_BOARDS,
  prefix: (b) => `https://jobs.ashbyhq.com/${b.token}/`,
  urlOf: (b, p) => `https://jobs.ashbyhq.com/${b.token}/${p.key}`,
  list: async (b) => {
    const d = (await getJson(`https://api.ashbyhq.com/posting-api/job-board/${b.token}`)) as { jobs?: AshbyJob[] } | null
    if (!d?.jobs) return { posts: [], complete: false }
    const near = d.jobs.filter((j) => inRegion(j.location))
    return { posts: near.map((j) => ({ key: j.id, title: j.title, data: j })), complete: true }
  },
  detail: async (b, p) => {
    const j = p.data as AshbyJob
    return posting(b.employer, j.title, j.location ?? b.place, j.descriptionHtml ?? '', j.publishedAt, j.employmentType)
  },
  worth: worthFetching,
}

/** Keeps only jobs whose detail names a region town, and stamps that town and state on the posting (locationCity, locationState). */
export function withRegionPlace<B>(a: BoardAdapter<B>): BoardAdapter<B> {
  return {
    ...a,
    detail: async (b, p) => {
      const d = await a.detail(b, p)
      const place = d ? regionPlace(d.location) : null
      return d && place ? { ...d, city: place.city, state: place.state } : null
    },
  }
}

export interface RegionalEmployerFeedResult { workday: BoardFeedResult; ukg: BoardFeedResult; oracle: BoardFeedResult; greenhouse: BoardFeedResult; ashby: BoardFeedResult }

export async function runRegionalEmployerFeed(): Promise<RegionalEmployerFeedResult> {
  // The smaller systems side by side first, then Workday with the rest of the budget (about 4 minutes in all).
  const [ukg, oracle, greenhouse, ashby] = await Promise.all([
    runBoardFeed(withRegionPlace(regionalUkgAdapter), { listBudgetMs: 40_000, totalBudgetMs: 70_000, maxNew: 200 }),
    runBoardFeed(withRegionPlace(regionalOracleAdapter), { listBudgetMs: 40_000, totalBudgetMs: 70_000, maxNew: 200 }),
    runBoardFeed(withRegionPlace(regionalGreenhouseAdapter), { listBudgetMs: 20_000, totalBudgetMs: 25_000, maxNew: 100 }),
    runBoardFeed(withRegionPlace(regionalAshbyAdapter), { listBudgetMs: 20_000, totalBudgetMs: 25_000, maxNew: 100 }),
  ])
  const workday = await runBoardFeed(withRegionPlace(regionalWorkdayAdapter), { listBudgetMs: 90_000, totalBudgetMs: 150_000, maxNew: 400 })
  return { workday, ukg, oracle, greenhouse, ashby }
}

