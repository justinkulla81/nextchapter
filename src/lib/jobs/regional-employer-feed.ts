import 'server-only'
import { runBoardFeed, type BoardFeedResult } from '@/lib/jobs/gov-board-feed'
import type { BoardAdapter } from '@/lib/jobs/gov-board-core'
import { decodeEntities, htmlToText, USER_AGENT, type FeedPosting } from '@/lib/jobs/gov-feed-core'
import { boardPrefix, fetchDetail, jobUrl, listBoard, yearlyPayFrom, type WorkdayBoard, type WorkdayListing } from '@/lib/jobs/gov-workday-core'
import {
  adpDetail, adpLocations, adpUrl, listAdp, type AdpBoard, type AdpJob,
  amazonPosting, amazonUrl, bambooDetail, bambooLocation, bambooUrl, breezyDetail, breezyLocations, breezyUrl, jibeLocation, jibePosting, jibeUrl,
  listAmazon, listBamboo, listBreezy, listJibe, listNeogovPlace, listPhenom, neogovDetail, neogovUrl, NEOGOV_JOB_PREFIX, phenomDetail, phenomUrl,
  type AmazonBoard, type AmazonJob, type BambooJob, type BreezyJob, type JibeBoard, type JibeJob, type NeogovJob, type NeogovPlaceBoard, type PhenomBoard, type PhenomJob, type SlugBoard,
} from '@/lib/jobs/regional-ats-core'
import { regionalJudge, regionalJudgeNoInterns, regionalWorthPrivate, regionalWorthPrivateNoInterns, regionalWorthPublic, regionalWorthPublicNoInterns } from '@/lib/jobs/regional-screen'
import { statesFromLocation } from '@/lib/pay/market-pay'
import { detailUkg, listUkg, ukgLocation, ukgUrl, type UkgBoard } from '@/lib/jobs/gov-ukg-core'
import { detailOracle, listOracle, oracleUrl, type OracleBoard } from '@/lib/jobs/gov-oracle-core'
import {
  inRegion,
  neogovPlace,
  regionPlace,
  REGIONAL_ADP_BOARDS,
  REGIONAL_AMAZON_BOARDS,
  REGIONAL_ASHBY_BOARDS,
  REGIONAL_BAMBOOHR_BOARDS,
  REGIONAL_BREEZY_BOARDS,
  REGIONAL_GREENHOUSE_BOARDS,
  REGIONAL_JIBE_BOARDS,
  REGIONAL_NEOGOV_BOARDS,
  REGIONAL_PHENOM_BOARDS,
  REGIONAL_ORACLE_BOARDS,
  REGIONAL_UKG_BOARDS,
  REGIONAL_WORKDAY_BOARDS,
  type RegionalBoard,
} from '@/lib/jobs/regional-employer-boards'

// Weekly (in bundle-gov-jobs-2). The open jobs of a region's large employers, read from each employer's own job system
// (Workday, UKG, Oracle Recruiting, Greenhouse, Ashby, Jibe, Phenom, Amazon, Breezy, BambooHR, ADP Workforce Now, NEOGOV), kept to the jobs located in
// the region (regional-employer-boards.ts), through the same import screen as every other feed. Started for the One
// Louisville pilot (2026-12-10).
//
// A job already on the board under another source (an ncrawl import of the same url) is not fetched again
// (knownFromAnySource). Database reads per run: one url-prefix range read per board (id, url, archivedAt, addedBy only,
// ~150 bytes a row) and company links for new jobs; writes are the new rows and re-confirmations.

const ADDED_BY = 'regional_employer_feed'

// Titles worth fetching, and the screen a fetched job passes (regional-screen.ts, owner approved 2026-12-10): a private
// employer's board uses the import screen; a public body's board also the government feeds' title list; both let in the
// region's full-time clinical, teaching and misread professional titles. A region with `internships` (Louisville, owner
// 2026-12-21) also takes professional internships and co-ops, stored with employmentType 'internship' (regional-screen.ts).
function regionScreens(region: FeedRegion) {
  const interns = region.internships === true
  const worth = (title: string, b: RegionalBoard): boolean =>
    b.public ? (interns ? regionalWorthPublic : regionalWorthPublicNoInterns)(title) : (interns ? regionalWorthPrivate : regionalWorthPrivateNoInterns)(title)
  return { worth, judge: interns ? regionalJudge : regionalJudgeNoInterns }
}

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

/** The Louisville region (12 counties, regional-employer-boards.ts) and its boards. */
export const LOUISVILLE: FeedRegion = { id: '31140', inRegion, place: regionPlace, neogovPlace, internships: true }
const LOUISVILLE_BOARDS: RegionBoards = {
  workday: REGIONAL_WORKDAY_BOARDS, greenhouse: REGIONAL_GREENHOUSE_BOARDS, ukg: REGIONAL_UKG_BOARDS, oracle: REGIONAL_ORACLE_BOARDS,
  ashby: REGIONAL_ASHBY_BOARDS, jibe: REGIONAL_JIBE_BOARDS, phenom: REGIONAL_PHENOM_BOARDS, amazon: REGIONAL_AMAZON_BOARDS,
  breezy: REGIONAL_BREEZY_BOARDS, bamboohr: REGIONAL_BAMBOOHR_BOARDS, neogov: REGIONAL_NEOGOV_BOARDS, adp: REGIONAL_ADP_BOARDS,
}

/** Keeps only jobs whose detail names a region town, and stamps that town and state on the posting (locationCity, locationState). */
export function withRegionPlace<B>(a: BoardAdapter<B>, region: FeedRegion = LOUISVILLE): BoardAdapter<B> {
  return {
    ...a,
    detail: async (b, p) => {
      const d = await a.detail(b, p)
      const place = d ? region.place(d.location) : null
      return d && place ? { ...d, city: place.city, state: place.state } : null
    },
  }
}

/** A region the feed reads: its place test, and the town a location names (stored as locationCity and locationState). */
export interface FeedRegion {
  id: string
  inRegion: (location: string | null | undefined) => boolean
  place: (location: string | null | undefined) => { city: string; state: string } | null
  /** NEOGOV gives some places as a ZIP code; the region's reading of those (default: place). */
  neogovPlace?: (location: string) => { city: string; state: string } | null
  /** Keep professional internships and co-ops (employmentType 'internship'). Louisville only (owner, 2026-12-21). */
  internships?: boolean
}

/** One region's boards by job system (regional-employer-boards.ts for Louisville; metro-boards.json for the other metros). */
export interface RegionBoards {
  workday?: (WorkdayBoard & RegionalBoard)[]
  greenhouse?: (RegionalBoard & { token: string })[]
  ukg?: (UkgBoard & RegionalBoard)[]
  oracle?: (OracleBoard & RegionalBoard)[]
  ashby?: (RegionalBoard & { token: string })[]
  jibe?: (JibeBoard & RegionalBoard)[]
  phenom?: (PhenomBoard & RegionalBoard)[]
  amazon?: (AmazonBoard & RegionalBoard)[]
  breezy?: (SlugBoard & RegionalBoard)[]
  bamboohr?: (SlugBoard & RegionalBoard)[]
  neogov?: (NeogovPlaceBoard & RegionalBoard)[]
  adp?: (AdpBoard & RegionalBoard & { category?: 'employer' | 'public_sector' })[]
}

type GhJob = { title: string; absolute_url: string; location?: { name?: string }; content?: string; updated_at?: string }
type AshbyJob = { id: string; title: string; location?: string; descriptionHtml?: string; publishedAt?: string; employmentType?: string; jobUrl?: string }

/** Every job system's adapter for one region's boards, kept to the region's jobs, under the regional screen. */
export function regionAdapters(region: FeedRegion, boards: RegionBoards, addedBy: string = ADDED_BY) {
  const screens = regionScreens(region)
  /** Workday: the list says where each job is ("Louisville, KY", or "3 Locations"); detail is fetched only for regional jobs. */
  const regionalWorkdayAdapter: BoardAdapter<WorkdayBoard & RegionalBoard> = {
    addedBy,
    sourceName: 'Workday',
    sourceCategory: 'employer',
    knownFromAnySource: true,
    boards: boards.workday ?? [],
    prefix: boardPrefix,
    urlOf: (b, p) => jobUrl(b, p.key),
    list: async (b, deadline) => {
      const { posts, complete } = await listBoard(b, deadline)
      // "N Locations" cannot be judged from the list; the detail's own location decides those.
      const near = b.allLocal ? posts : posts.filter((p) => region.inRegion(p.locationsText) || /^\d+ locations$/i.test(p.locationsText ?? ''))
      return { posts: near.map((p) => ({ key: p.externalPath, title: p.title, data: p })), complete }
    },
    detail: async (b, p) => {
      const listing = p.data as WorkdayListing
      const d = await fetchDetail(b, listing)
      if (!d) return null
      // A board that is all local (a university's campuses): the job's own town when it names one, else the board's.
      if (b.allLocal) return region.inRegion(d.location) ? d : { ...d, location: b.place }
      // fetchDetail falls back to the board's place when the job's own location is not a US place; for a multi-location
      // job that fallback says nothing, so only the job's own location counts. (A national board's place is
      // 'United States', which is never in the region.)
      if (region.inRegion(listing.locationsText)) return d
      return region.inRegion(d.location) && (b.searchText || d.location !== b.place) ? d : null
    },
    ...screens,
  }

  const regionalGreenhouseAdapter: BoardAdapter<RegionalBoard & { token: string }> = {
    addedBy,
    sourceName: 'Greenhouse',
    sourceCategory: 'employer',
    knownFromAnySource: true,
    boards: boards.greenhouse ?? [],
    prefix: (b) => `https://job-boards.greenhouse.io/${b.token}/`,
    urlOf: (b, p) => `https://job-boards.greenhouse.io/${b.token}/jobs/${p.key}`,
    list: async (b) => {
      const d = (await getJson(`https://boards-api.greenhouse.io/v1/boards/${b.token}/jobs?content=true`)) as { jobs?: (GhJob & { id: number })[] } | null
      if (!d?.jobs) return { posts: [], complete: false }
      const near = d.jobs.filter((j) => region.inRegion(j.location?.name))
      return { posts: near.map((j) => ({ key: String(j.id), title: j.title, data: j })), complete: true }
    },
    detail: async (b, p) => {
      const j = p.data as GhJob
      return posting(b.employer, j.title, j.location?.name ?? b.place, j.content ?? '', j.updated_at)
    },
    ...screens,
  }

  // UKG and Oracle: the list carries each job's first (UKG) or primary (Oracle) location, the same one the detail uses.
  const regionalUkgAdapter: BoardAdapter<UkgBoard & RegionalBoard> = {
    addedBy,
    sourceName: 'UKG',
    sourceCategory: 'employer',
    knownFromAnySource: true,
    boards: boards.ukg ?? [],
    prefix: (b) => ukgUrl(b, ''),
    urlOf: (b, p) => ukgUrl(b, p.key),
    list: async (b, deadline) => {
      const { posts, complete } = await listUkg(b, deadline)
      return { posts: posts.filter((p) => region.inRegion(ukgLocation(p.data as Parameters<typeof ukgLocation>[0]))), complete }
    },
    detail: detailUkg,
    ...screens,
  }

  const regionalOracleAdapter: BoardAdapter<OracleBoard & RegionalBoard> = {
    addedBy,
    sourceName: 'Oracle Recruiting',
    sourceCategory: 'employer',
    knownFromAnySource: true,
    boards: boards.oracle ?? [],
    prefix: (b) => oracleUrl(b, ''),
    urlOf: (b, p) => oracleUrl(b, p.key),
    list: async (b, deadline) => {
      const { posts, complete } = await listOracle(b, deadline)
      return { posts: posts.filter((p) => region.inRegion((p.data as { PrimaryLocation?: string }).PrimaryLocation)), complete }
    },
    detail: detailOracle,
    ...screens,
  }

  const regionalAshbyAdapter: BoardAdapter<RegionalBoard & { token: string }> = {
    addedBy,
    sourceName: 'Ashby',
    sourceCategory: 'employer',
    knownFromAnySource: true,
    boards: boards.ashby ?? [],
    prefix: (b) => `https://jobs.ashbyhq.com/${b.token}/`,
    urlOf: (b, p) => `https://jobs.ashbyhq.com/${b.token}/${p.key}`,
    list: async (b) => {
      const d = (await getJson(`https://api.ashbyhq.com/posting-api/job-board/${b.token}`)) as { jobs?: AshbyJob[] } | null
      if (!d?.jobs) return { posts: [], complete: false }
      const near = d.jobs.filter((j) => region.inRegion(j.location))
      return { posts: near.map((j) => ({ key: j.id, title: j.title, data: j })), complete: true }
    },
    detail: async (b, p) => {
      const j = p.data as AshbyJob
      return posting(b.employer, j.title, j.location ?? b.place, j.descriptionHtml ?? '', j.publishedAt, j.employmentType)
    },
    ...screens,
  }

  // Jibe (Norton Healthcare, Trilogy): the list carries each job's town and full text.
  const regionalJibeAdapter: BoardAdapter<JibeBoard & RegionalBoard> = {
    addedBy,
    sourceName: 'Jibe',
    sourceCategory: 'employer',
    knownFromAnySource: true,
    boards: boards.jibe ?? [],
    prefix: (b) => jibeUrl(b, ''),
    urlOf: (b, p) => jibeUrl(b, p.key),
    list: async (b, deadline) => {
      const { posts, complete } = await listJibe(b, deadline)
      return { posts: posts.filter((p) => region.inRegion(jibeLocation(p.data as JibeJob))), complete }
    },
    detail: async (b, p) => jibePosting(b, p.data as JibeJob),
    ...screens,
  }

  // Phenom (UPS, Lowe's): the list is read by state and kept to the region's towns; the job page has the text.
  const regionalPhenomAdapter: BoardAdapter<PhenomBoard & RegionalBoard> = {
    addedBy,
    sourceName: 'Phenom',
    sourceCategory: 'employer',
    knownFromAnySource: true,
    boards: boards.phenom ?? [],
    prefix: (b) => phenomUrl(b, ''),
    urlOf: (b, p) => phenomUrl(b, p.key),
    list: (b, deadline) => listPhenom(b, deadline, region.inRegion),
    detail: (b, p) => phenomDetail(b, p.key, p.data as PhenomJob),
    ...screens,
  }

  const regionalAmazonAdapter: BoardAdapter<AmazonBoard & RegionalBoard> = {
    addedBy,
    sourceName: 'Amazon Jobs',
    sourceCategory: 'employer',
    knownFromAnySource: true,
    boards: boards.amazon ?? [],
    prefix: () => amazonUrl(''),
    urlOf: (_b, p) => amazonUrl(p.key),
    list: (b, deadline) => listAmazon(b, deadline, region.inRegion),
    detail: async (b, p) => amazonPosting(b, p.data as AmazonJob),
    ...screens,
  }

  /** Breezy and BambooHR boards of one source category (an employer's, or a public body's). */
  function breezyAdapter(boards: (SlugBoard & RegionalBoard)[], sourceCategory: string): BoardAdapter<SlugBoard & RegionalBoard> {
    return {
      addedBy,
      sourceName: 'Breezy',
      sourceCategory,
      knownFromAnySource: true,
      boards,
      prefix: (b) => breezyUrl(b, ''),
      urlOf: (b, p) => breezyUrl(b, p.key),
      list: async (b) => {
        const { posts, complete } = await listBreezy(b)
        return { posts: posts.filter((p) => breezyLocations(p.data as BreezyJob).some(region.inRegion)), complete }
      },
      detail: (b, p) => {
        const j = p.data as BreezyJob
        return breezyDetail(b, j, breezyLocations(j).find(region.inRegion) ?? b.place)
      },
      ...screens,
    }
  }
  function bambooAdapter(boards: (SlugBoard & RegionalBoard)[], sourceCategory: string): BoardAdapter<SlugBoard & RegionalBoard> {
    return {
      addedBy,
      sourceName: 'BambooHR',
      sourceCategory,
      knownFromAnySource: true,
      boards,
      prefix: (b) => bambooUrl(b, ''),
      urlOf: (b, p) => bambooUrl(b, p.key),
      list: async (b) => {
        const { posts, complete } = await listBamboo(b)
        return { posts: posts.filter((p) => region.inRegion(bambooLocation(p.data as BambooJob))), complete }
      },
      detail: (b, p) => bambooDetail(b, p.data as BambooJob),
      ...screens,
    }
  }
  const ofCategory = (boards: (SlugBoard & RegionalBoard)[], category: string) => boards.filter((b) => (b.category ?? 'employer') === category)
  const regionalBreezyAdapter = breezyAdapter(ofCategory((boards.breezy ?? []), 'employer'), 'employer')
  const regionalBambooAdapter = bambooAdapter(ofCategory((boards.bamboohr ?? []), 'employer'), 'employer')
  const regionalBambooPublicAdapter = bambooAdapter(ofCategory((boards.bamboohr ?? []), 'public_sector'), 'public_sector')

  // NEOGOV by place (Louisville Metro, MSD, the County Attorney): the search lists jobs within 50 miles; only those in a region
  // town are kept, and that town is the posting's place (Metro's jobs name a ZIP code, not a town).
  const regionalNeogovAdapter: BoardAdapter<NeogovPlaceBoard & RegionalBoard> = {
    addedBy,
    sourceName: 'NEOGOV',
    sourceCategory: 'public_sector',
    knownFromAnySource: true,
    boards: boards.neogov ?? [],
    prefix: () => NEOGOV_JOB_PREFIX,
    urlOf: (_b, p) => neogovUrl(p.key),
    list: async (b, deadline) => {
      const { posts, complete } = await listNeogovPlace(b, deadline)
      return { posts: posts.filter((p) => (region.neogovPlace ?? region.place)((p.data as NeogovJob).location) && !/part[_ -]?time/i.test((p.data as NeogovJob).schedule)), complete }
    },
    detail: (b, p) => {
      const place = (region.neogovPlace ?? region.place)((p.data as NeogovJob).location)
      return place ? neogovDetail(b, p, `${place.city}, ${place.state}`) : Promise.resolve(null)
    },
    ...screens,
  }

  // ADP Workforce Now (TARC, Central Bank, Stoll Keenon Ogden and others): the list names each job's towns; the text is read per job.
  function adpAdapter(boards: (AdpBoard & RegionalBoard)[], sourceCategory: string): BoardAdapter<AdpBoard & RegionalBoard> {
    return {
      addedBy,
      sourceName: 'ADP Workforce Now',
      sourceCategory,
      knownFromAnySource: true,
      boards,
      prefix: (b) => adpUrl(b, ''),
      urlOf: (b, p) => adpUrl(b, p.key),
      list: async (b, deadline) => {
        const { posts, complete } = await listAdp(b, deadline)
        return { posts: posts.filter((p) => adpLocations(p.data as AdpJob).some(region.inRegion)), complete }
      },
      detail: (b, p) => {
        const j = p.data as AdpJob
        return adpDetail(b, j, adpLocations(j).find(region.inRegion) ?? b.place)
      },
      ...screens,
    }
  }
  const regionalAdpAdapter = adpAdapter((boards.adp ?? []).filter((b) => b.category !== 'public_sector'), 'employer')
  const regionalAdpPublicAdapter = adpAdapter((boards.adp ?? []).filter((b) => b.category === 'public_sector'), 'public_sector')

  return {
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
    neogov: regionalNeogovAdapter,
    adp: regionalAdpAdapter,
    adpPublic: regionalAdpPublicAdapter,
    workday: regionalWorkdayAdapter,
  }
}

export type RegionAdapters = ReturnType<typeof regionAdapters>
export type RegionalEmployerFeedResult = Record<keyof RegionAdapters, BoardFeedResult>

/** One region's weekly run: the systems side by side, then Workday with the rest of the budget (about 4 minutes in all). */
export async function runRegionFeed(region: FeedRegion, boards: RegionBoards, addedBy: string = ADDED_BY): Promise<RegionalEmployerFeedResult> {
  const a = regionAdapters(region, boards, addedBy)
  const run = <B>(x: BoardAdapter<B>, opts: { listBudgetMs: number; totalBudgetMs: number; maxNew: number }) => runBoardFeed(withRegionPlace(x, region), opts)
  // Jibe waits 5 s between pages, as its robots.txt asks.
  const small = { listBudgetMs: 20_000, totalBudgetMs: 25_000, maxNew: 100 }
  const [ukg, oracle, greenhouse, ashby, jibe, phenom, amazon, breezy, bamboohr, bamboohrPublic, neogov, adp, adpPublic] = await Promise.all([
    run(a.ukg, { listBudgetMs: 40_000, totalBudgetMs: 70_000, maxNew: 200 }),
    run(a.oracle, { listBudgetMs: 40_000, totalBudgetMs: 70_000, maxNew: 200 }),
    run(a.greenhouse, small),
    run(a.ashby, small),
    run(a.jibe, { listBudgetMs: 55_000, totalBudgetMs: 70_000, maxNew: 400 }),
    run(a.phenom, { listBudgetMs: 25_000, totalBudgetMs: 70_000, maxNew: 150 }),
    run(a.amazon, { listBudgetMs: 30_000, totalBudgetMs: 40_000, maxNew: 200 }),
    run(a.breezy, { listBudgetMs: 15_000, totalBudgetMs: 45_000, maxNew: 100 }),
    run(a.bamboohr, { listBudgetMs: 15_000, totalBudgetMs: 45_000, maxNew: 100 }),
    run(a.bamboohrPublic, { listBudgetMs: 15_000, totalBudgetMs: 45_000, maxNew: 50 }),
    run(a.neogov, { listBudgetMs: 30_000, totalBudgetMs: 60_000, maxNew: 100 }),
    run(a.adp, { listBudgetMs: 30_000, totalBudgetMs: 60_000, maxNew: 100 }),
    run(a.adpPublic, { listBudgetMs: 15_000, totalBudgetMs: 30_000, maxNew: 30 }),
  ])
  const workday = await run(a.workday, { listBudgetMs: 90_000, totalBudgetMs: 150_000, maxNew: 900 })
  return { workday, ukg, oracle, greenhouse, ashby, jibe, phenom, amazon, breezy, bamboohr, bamboohrPublic, neogov, adp, adpPublic }
}

export async function runRegionalEmployerFeed(): Promise<RegionalEmployerFeedResult> {
  return runRegionFeed(LOUISVILLE, LOUISVILLE_BOARDS)
}

/** Every Louisville adapter by system name, for the dry-run scripts. */
export const REGIONAL_ADAPTERS = regionAdapters(LOUISVILLE, LOUISVILLE_BOARDS) as unknown as Record<string, BoardAdapter<RegionalBoard>>
