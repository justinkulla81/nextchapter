import 'server-only'
import { runBoardFeed, type BoardFeedResult } from '@/lib/jobs/gov-board-feed'
import type { BoardAdapter } from '@/lib/jobs/gov-board-core'
import { decodeEntities, htmlToText, USER_AGENT, type FeedPosting } from '@/lib/jobs/gov-feed-core'
import { boardPrefix, fetchDetail, jobUrl, listBoard, yearlyPayFrom, type WorkdayBoard, type WorkdayListing } from '@/lib/jobs/gov-workday-core'
import {
  amazonPosting, amazonUrl, bambooDetail, bambooLocation, bambooUrl, breezyDetail, breezyLocations, breezyUrl, jibeLocation, jibePosting, jibeUrl,
  listAmazon, listBamboo, listBreezy, listJibe, listPhenom, phenomDetail, phenomUrl,
  type AmazonBoard, type AmazonJob, type BambooJob, type BreezyJob, type JibeBoard, type JibeJob, type PhenomBoard, type PhenomJob, type SlugBoard,
} from '@/lib/jobs/regional-ats-core'
import { regionalJudge, regionalWorthPrivate, regionalWorthPublic } from '@/lib/jobs/regional-screen'
import { statesFromLocation } from '@/lib/pay/market-pay'
import { detailUkg, listUkg, ukgLocation, ukgUrl, type UkgBoard } from '@/lib/jobs/gov-ukg-core'
import { detailOracle, listOracle, oracleUrl, type OracleBoard } from '@/lib/jobs/gov-oracle-core'
import {
  inRegion,
  regionPlace,
  REGIONAL_AMAZON_BOARDS,
  REGIONAL_ASHBY_BOARDS,
  REGIONAL_BAMBOOHR_BOARDS,
  REGIONAL_BREEZY_BOARDS,
  REGIONAL_GREENHOUSE_BOARDS,
  REGIONAL_JIBE_BOARDS,
  REGIONAL_PHENOM_BOARDS,
  REGIONAL_ORACLE_BOARDS,
  REGIONAL_UKG_BOARDS,
  REGIONAL_WORKDAY_BOARDS,
  type RegionalBoard,
} from '@/lib/jobs/regional-employer-boards'

// Weekly (in bundle-gov-jobs-2). The open jobs of a region's large employers, read from each employer's own job system
// (Workday, UKG, Oracle Recruiting, Greenhouse, Ashby, Jibe, Phenom, Amazon, Breezy, BambooHR), kept to the jobs located in
// the region (regional-employer-boards.ts), through the same import screen as every other feed. Started for the One
// Louisville pilot (2026-12-10).
//
// A job already on the board under another source (an ncrawl import of the same url) is not fetched again
// (knownFromAnySource). Database reads per run: one url-prefix range read per board (id, url, archivedAt, addedBy only,
// ~150 bytes a row) and company links for new jobs; writes are the new rows and re-confirmations.

const ADDED_BY = 'regional_employer_feed'

// Titles worth fetching, and the screen a fetched job passes (regional-screen.ts, owner approved 2026-12-10): a private
// employer's board uses the import screen; a public body's board also the government feeds' title list; both let in the
// region's full-time clinical and misread professional titles.
const regionalWorth = (title: string, b: RegionalBoard): boolean => (b.public ? regionalWorthPublic(title) : regionalWorthPrivate(title))
const screens = { worth: regionalWorth, judge: regionalJudge }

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
    const near = b.allLocal ? posts : posts.filter((p) => inRegion(p.locationsText) || /^\d+ locations$/i.test(p.locationsText ?? ''))
    return { posts: near.map((p) => ({ key: p.externalPath, title: p.title, data: p })), complete }
  },
  detail: async (b, p) => {
    const listing = p.data as WorkdayListing
    const d = await fetchDetail(b, listing)
    if (!d) return null
    // A board that is all local (a university's campuses): the job's own town when it names one, else the board's.
    if (b.allLocal) return inRegion(d.location) ? d : { ...d, location: b.place }
    // fetchDetail falls back to the board's place when the job's own location is not a US place; for a multi-location
    // job that fallback says nothing, so only the job's own location counts. (A national board's place is
    // 'United States', which is never in the region.)
    if (inRegion(listing.locationsText)) return d
    return inRegion(d.location) && (b.searchText || d.location !== b.place) ? d : null
  },
  ...screens,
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
  ...screens,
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
  ...screens,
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
  ...screens,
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
  ...screens,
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

// Jibe (Norton Healthcare, Trilogy): the list carries each job's town and full text.
export const regionalJibeAdapter: BoardAdapter<JibeBoard & RegionalBoard> = {
  addedBy: ADDED_BY,
  sourceName: 'Jibe',
  sourceCategory: 'employer',
  knownFromAnySource: true,
  boards: REGIONAL_JIBE_BOARDS,
  prefix: (b) => jibeUrl(b, ''),
  urlOf: (b, p) => jibeUrl(b, p.key),
  list: async (b, deadline) => {
    const { posts, complete } = await listJibe(b, deadline)
    return { posts: posts.filter((p) => inRegion(jibeLocation(p.data as JibeJob))), complete }
  },
  detail: async (b, p) => jibePosting(b, p.data as JibeJob),
  ...screens,
}

// Phenom (UPS, Lowe's): the list is read by state and kept to the region's towns; the job page has the text.
export const regionalPhenomAdapter: BoardAdapter<PhenomBoard & RegionalBoard> = {
  addedBy: ADDED_BY,
  sourceName: 'Phenom',
  sourceCategory: 'employer',
  knownFromAnySource: true,
  boards: REGIONAL_PHENOM_BOARDS,
  prefix: (b) => phenomUrl(b, ''),
  urlOf: (b, p) => phenomUrl(b, p.key),
  list: (b, deadline) => listPhenom(b, deadline, inRegion),
  detail: (b, p) => phenomDetail(b, p.key, p.data as PhenomJob),
  ...screens,
}

export const regionalAmazonAdapter: BoardAdapter<AmazonBoard & RegionalBoard> = {
  addedBy: ADDED_BY,
  sourceName: 'Amazon Jobs',
  sourceCategory: 'employer',
  knownFromAnySource: true,
  boards: REGIONAL_AMAZON_BOARDS,
  prefix: () => amazonUrl(''),
  urlOf: (_b, p) => amazonUrl(p.key),
  list: (b, deadline) => listAmazon(b, deadline, inRegion),
  detail: async (b, p) => amazonPosting(b, p.data as AmazonJob),
  ...screens,
}

/** Breezy and BambooHR boards of one source category (an employer's, or a public body's). */
function breezyAdapter(boards: (SlugBoard & RegionalBoard)[], sourceCategory: string): BoardAdapter<SlugBoard & RegionalBoard> {
  return {
    addedBy: ADDED_BY,
    sourceName: 'Breezy',
    sourceCategory,
    knownFromAnySource: true,
    boards,
    prefix: (b) => breezyUrl(b, ''),
    urlOf: (b, p) => breezyUrl(b, p.key),
    list: async (b) => {
      const { posts, complete } = await listBreezy(b)
      return { posts: posts.filter((p) => breezyLocations(p.data as BreezyJob).some(inRegion)), complete }
    },
    detail: (b, p) => {
      const j = p.data as BreezyJob
      return breezyDetail(b, j, breezyLocations(j).find(inRegion) ?? b.place)
    },
    ...screens,
  }
}
function bambooAdapter(boards: (SlugBoard & RegionalBoard)[], sourceCategory: string): BoardAdapter<SlugBoard & RegionalBoard> {
  return {
    addedBy: ADDED_BY,
    sourceName: 'BambooHR',
    sourceCategory,
    knownFromAnySource: true,
    boards,
    prefix: (b) => bambooUrl(b, ''),
    urlOf: (b, p) => bambooUrl(b, p.key),
    list: async (b) => {
      const { posts, complete } = await listBamboo(b)
      return { posts: posts.filter((p) => inRegion(bambooLocation(p.data as BambooJob))), complete }
    },
    detail: (b, p) => bambooDetail(b, p.data as BambooJob),
    ...screens,
  }
}
const ofCategory = (boards: (SlugBoard & RegionalBoard)[], category: string) => boards.filter((b) => (b.category ?? 'employer') === category)
export const regionalBreezyAdapter = breezyAdapter(ofCategory(REGIONAL_BREEZY_BOARDS, 'employer'), 'employer')
export const regionalBambooAdapter = bambooAdapter(ofCategory(REGIONAL_BAMBOOHR_BOARDS, 'employer'), 'employer')
export const regionalBambooPublicAdapter = bambooAdapter(ofCategory(REGIONAL_BAMBOOHR_BOARDS, 'public_sector'), 'public_sector')

export interface RegionalEmployerFeedResult {
  workday: BoardFeedResult; ukg: BoardFeedResult; oracle: BoardFeedResult; greenhouse: BoardFeedResult; ashby: BoardFeedResult
  jibe: BoardFeedResult; phenom: BoardFeedResult; amazon: BoardFeedResult; breezy: BoardFeedResult; bamboohr: BoardFeedResult; bamboohrPublic: BoardFeedResult
}

export async function runRegionalEmployerFeed(): Promise<RegionalEmployerFeedResult> {
  // The other systems side by side first (Jibe waits 5 s between pages, as its robots.txt asks), then Workday with the rest
  // of the budget (about 4 minutes in all).
  const small = { listBudgetMs: 20_000, totalBudgetMs: 25_000, maxNew: 100 }
  const [ukg, oracle, greenhouse, ashby, jibe, phenom, amazon, breezy, bamboohr, bamboohrPublic] = await Promise.all([
    runBoardFeed(withRegionPlace(regionalUkgAdapter), { listBudgetMs: 40_000, totalBudgetMs: 70_000, maxNew: 200 }),
    runBoardFeed(withRegionPlace(regionalOracleAdapter), { listBudgetMs: 40_000, totalBudgetMs: 70_000, maxNew: 200 }),
    runBoardFeed(withRegionPlace(regionalGreenhouseAdapter), small),
    runBoardFeed(withRegionPlace(regionalAshbyAdapter), small),
    runBoardFeed(withRegionPlace(regionalJibeAdapter), { listBudgetMs: 55_000, totalBudgetMs: 70_000, maxNew: 400 }),
    runBoardFeed(withRegionPlace(regionalPhenomAdapter), { listBudgetMs: 25_000, totalBudgetMs: 70_000, maxNew: 150 }),
    runBoardFeed(withRegionPlace(regionalAmazonAdapter), { listBudgetMs: 30_000, totalBudgetMs: 40_000, maxNew: 200 }),
    runBoardFeed(withRegionPlace(regionalBreezyAdapter), { listBudgetMs: 15_000, totalBudgetMs: 45_000, maxNew: 100 }),
    runBoardFeed(withRegionPlace(regionalBambooAdapter), { listBudgetMs: 15_000, totalBudgetMs: 45_000, maxNew: 100 }),
    runBoardFeed(withRegionPlace(regionalBambooPublicAdapter), { listBudgetMs: 15_000, totalBudgetMs: 45_000, maxNew: 50 }),
  ])
  const workday = await runBoardFeed(withRegionPlace(regionalWorkdayAdapter), { listBudgetMs: 90_000, totalBudgetMs: 150_000, maxNew: 900 })
  return { workday, ukg, oracle, greenhouse, ashby, jibe, phenom, amazon, breezy, bamboohr, bamboohrPublic }
}

/** Every regional adapter by system name, for the dry-run scripts. */
export const REGIONAL_ADAPTERS = {
  ukg: regionalUkgAdapter,
  oracle: regionalOracleAdapter,
  greenhouse: regionalGreenhouseAdapter,
  ashby: regionalAshbyAdapter,
  jibe: regionalJibeAdapter,
  phenom: regionalPhenomAdapter,
  amazon: regionalAmazonAdapter,
  breezy: regionalBreezyAdapter,
  bamboohr: regionalBambooAdapter,
  bamboohrPublic: regionalBambooPublicAdapter,
  workday: regionalWorkdayAdapter,
} as unknown as Record<string, BoardAdapter<RegionalBoard>>
