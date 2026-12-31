import 'server-only'
import { prisma } from '@/lib/prisma'
import { planBoardFeed, runBoardFeed, type BoardFeedResult } from '@/lib/jobs/gov-board-feed'
import type { BoardAdapter, BoardRow } from '@/lib/jobs/gov-board-core'
import { noteAnswer } from '@/lib/jobs/reader-health-rules'
import { LOUISVILLE, neogovAgencyAdapter, neogovPlaceAdapter, withRegionCoverage, withRegionPlace } from '@/lib/jobs/regional-employer-feed'
import { REGIONAL_NEOGOV_AGENCY_BOARDS, type RegionalBoard } from '@/lib/jobs/regional-employer-boards'
import {
  listNeogovAgency, listNeogovPlace, NEOGOV_AGENCY_MAX_PAGES, NEOGOV_JOB_PREFIX, NEOGOV_PLACE_MAX_PAGES, neogovAgencyJobUrl, neogovAgencyListUrl,
  neogovPlaceListUrl, neogovUrl, type NeogovJob, type NeogovPlaceBoard, type PageSource,
} from '@/lib/jobs/regional-ats-core'
import { NEOGOV_SITEMAP_URL } from '@/lib/jobs/neogov-feed'
import { NATIONAL_FILE_BATCH, NATIONAL_RELAY_ID } from '@/lib/jobs/neogov-national-rules'
import { recordRelayListed } from '@/lib/jobs/neogov-national-relay'
import { metroNeogovBoards, metrosForRelayDay } from '@/lib/jobs/metro-boards'
import { metroByCbsa, metroFeedRegion, metroPlace } from '@/lib/jobs/metro-region'

// The GitHub NEOGOV relay (scripts/neogov-relay/run.mjs, .github/workflows/neogov-relay.yml). governmentjobs.com does not answer
// this app's servers, so a GitHub runner reads NEOGOV for us, once a day, one request a second:
//   - Louisville's agency pages (Louisville Metro Government, MSD), on Tuesdays, filed by the regional employer feed as before;
//   - every other covered metro's NEOGOV place searches (metro-boards.ts metroNeogovBoards), each metro once a week on its day
//     (NEOGOV_RELAY_DAY), filed as `metro_neogov_feed` rows under the same regional screen the Louisville feed uses;
//   - last, the national sitemap (neogov-national-relay.ts): a seventh of its jobs each day, filed as `neogov_feed` rows.
// For each board the runner fetches the list pages and posts them here twice: first to plan (which job pages to fetch: listed
// jobs in the metro, not part-time, new to us under any source, with a title worth fetching, up to the run's cap), then with
// those job pages' JSON-LD to file. A list counts as complete only when it reaches the site's own total; an incomplete list files
// nothing and archives nothing.
//
// Database reads per board and phase: our rows with the listed urls (url in …, narrow: id, url, archivedAt, addedBy) and, for a
// metro, our own open rows in its states (the same columns plus town and state). Writes: re-confirmations and the new rows.

const METRO_ADDED_BY = 'metro_neogov_feed'
/** New jobs filed per board and run: the relay fetches at most this many job pages for it. */
const AGENCY_MAX_NEW = 100
const METRO_MAX_NEW = 60
/** The weekday Louisville's agency boards are read (Tuesday, the day after the weekly regional employer feed). */
const AGENCY_DAY = 2

/** What the runner reads for one board: list addresses (the page number is appended) and the link pattern of a job on them. */
export interface RelayBoard {
  id: string
  employer: string
  lists: { url: string; maxPages: number }[]
  /** A regular expression (source) that matches a job link on a list page; its groups are the job's id and slug. */
  jobLink: string
}

/** The national board: one sitemap, its job links (groups: id and slug), and how many job pages to post at a time. */
export interface RelaySitemapBoard {
  id: string
  employer: string
  kind: 'sitemap'
  sitemap: string
  jobLink: string
  fileBatch: number
}

export const NATIONAL_RELAY_BOARD: RelaySitemapBoard = {
  id: NATIONAL_RELAY_ID,
  employer: 'NEOGOV national sitemap',
  kind: 'sitemap',
  sitemap: NEOGOV_SITEMAP_URL,
  jobLink: '<loc>https://www\\.governmentjobs\\.com/jobs/(\\d+-\\d+)/([^<]*)</loc>',
  fileBatch: NATIONAL_FILE_BATCH,
}

const PLACE_JOB_LINK = 'href="/jobs/(\\d+-\\d+)/([^"?#]+)"'
const pageBase = (url: string) => url.replace(/\d+$/, '')

/**
 * The boards the runner reads on one UTC weekday (0 Sunday … 6 Saturday): Louisville's agency pages (Tuesdays), the day's metros,
 * then the national sitemap, last, so the day's metro and agency jobs are filed (and owned) before the national feed looks.
 */
export function neogovRelayBoards(day: number): (RelayBoard | RelaySitemapBoard)[] {
  return [...neogovListBoards(day), NATIONAL_RELAY_BOARD]
}

/** The day's list boards: Louisville's agency pages on Tuesdays and the day's metros' place searches. */
export function neogovListBoards(day: number): RelayBoard[] {
  const agency: RelayBoard[] = day !== AGENCY_DAY ? [] : REGIONAL_NEOGOV_AGENCY_BOARDS.map((b) => ({
    id: `agency:${b.agency}`,
    employer: b.employer,
    lists: [{ url: pageBase(neogovAgencyListUrl(b.agency, 1)), maxPages: NEOGOV_AGENCY_MAX_PAGES }],
    jobLink: `href="/careers/${b.agency}/jobs/(\\d+)/([^"?#]+)"`,
  }))
  const metros: RelayBoard[] = metrosForRelayDay(day).flatMap((cbsa) => {
    const searches = metroNeogovBoards(cbsa)
    if (searches.length === 0) return []
    return [{
      id: `metro:${cbsa}`,
      employer: searches[0].employer,
      lists: searches.map((s) => ({ url: pageBase(neogovPlaceListUrl(s, 1)), maxPages: NEOGOV_PLACE_MAX_PAGES })),
      jobLink: PLACE_JOB_LINK,
    }]
  })
  return [...agency, ...metros]
}

type MetroUnit = RegionalBoard & { cbsa: string; searches: (NeogovPlaceBoard & RegionalBoard)[] }

/** The metro's state codes ("Kansas City, MO-KS" → MO, KS): where its rows are stored. */
const metroStateCodes = (name: string) => (name.split(/,\s*/)[1] ?? '').split('-').map((s) => s.trim()).filter(Boolean)

/**
 * Our rows a metro's list is compared with. All metros' place searches share one url prefix, so a prefix range would let one
 * metro's list archive another's rows: instead, the rows with the listed urls (any source, so a job we hold is not fetched again)
 * and this feed's open rows stored in a town of this metro (so a job that left the list is archived).
 */
export async function metroRows(cbsa: string, listedUrls: string[]): Promise<BoardRow[]> {
  const m = metroByCbsa(cbsa)
  if (!m) return []
  const rows: BoardRow[] = []
  for (let i = 0; i < listedUrls.length; i += 1000) {
    rows.push(...await prisma.exclusiveJobPosting.findMany({
      where: { url: { in: listedUrls.slice(i, i + 1000) } },
      select: { id: true, url: true, archivedAt: true, addedBy: true },
    }))
  }
  const own = await prisma.exclusiveJobPosting.findMany({
    where: { addedBy: METRO_ADDED_BY, archivedAt: null, url: { gte: NEOGOV_JOB_PREFIX, lt: NEOGOV_JOB_PREFIX + '\uffff' }, locationState: { in: metroStateCodes(m.name) } },
    select: { id: true, url: true, archivedAt: true, addedBy: true, locationCity: true, locationState: true },
  })
  const held = new Set(rows.map((r) => r.id))
  for (const r of own) {
    if (held.has(r.id) || metroPlace(`${r.locationCity ?? ''}, ${r.locationState ?? ''}`)?.cbsa !== cbsa) continue
    rows.push({ id: r.id, url: r.url, archivedAt: r.archivedAt, addedBy: r.addedBy })
  }
  return rows
}

/** One metro's NEOGOV searches as one board: the lists merged (complete only when every one is), kept to the metro's towns. */
export function metroNeogovAdapter(cbsa: string, get: PageSource, rows: (cbsa: string, urls: string[]) => Promise<BoardRow[]> = metroRows): BoardAdapter<MetroUnit> | null {
  const searches = metroNeogovBoards(cbsa)
  if (searches.length === 0) return null
  const region = metroFeedRegion(cbsa)
  const inner = neogovPlaceAdapter(region, searches, get, METRO_ADDED_BY)
  const unit: MetroUnit = { employer: searches[0].employer, place: searches[0].place, public: true, cbsa, searches }
  const adapter: BoardAdapter<MetroUnit> = {
    addedBy: METRO_ADDED_BY,
    sourceName: inner.sourceName,
    sourceCategory: inner.sourceCategory,
    knownFromAnySource: true,
    boards: [unit],
    prefix: () => NEOGOV_JOB_PREFIX,
    urlOf: (_u, p) => neogovUrl(p.key),
    list: async (u, deadline) => {
      const posts = new Map<string, Awaited<ReturnType<typeof inner.list>>['posts'][number]>()
      let complete = true
      for (const s of u.searches) {
        const r = await inner.list(s, deadline)
        complete &&= r.complete
        for (const p of r.posts) posts.set(p.key, p)
      }
      return { posts: [...posts.values()], complete }
    },
    detail: (u, p) => inner.detail(u.searches[0], p),
    worth: (title, u, p) => inner.worth(title, u.searches[0], p),
    judge: inner.judge,
    rows: (u, urls) => rows(u.cbsa, urls),
  }
  return withRegionPlace(adapter, region)
}

/** The adapter for a relayed board id, reading the pages the runner sent; `forFiling` adds the region coverage record. */
function relayAdapter(id: string, pages: Record<string, string>, forFiling: boolean): { adapter: BoardAdapter<RegionalBoard>; maxNew: number } | null {
  const get: PageSource = async (url) => (typeof pages[url] === 'string' ? pages[url] : null)
  const [kind, key] = id.includes(':') ? id.split(':', 2) : ['agency', id]
  if (kind === 'agency') {
    const board = REGIONAL_NEOGOV_AGENCY_BOARDS.find((b) => b.agency === key)
    if (!board) return null
    const raw = neogovAgencyAdapter(LOUISVILLE, [board], get)
    const adapter = withRegionPlace(forFiling ? withRegionCoverage(raw, LOUISVILLE, 'neogov') : raw, LOUISVILLE)
    return { adapter: adapter as unknown as BoardAdapter<RegionalBoard>, maxNew: AGENCY_MAX_NEW }
  }
  if (kind === 'metro') {
    const adapter = metroNeogovAdapter(key, get)
    return adapter ? { adapter: adapter as unknown as BoardAdapter<RegionalBoard>, maxNew: METRO_MAX_NEW } : null
  }
  return null
}

/** A list page the runner could not read ({ url, status }, status 0 for no answer), so the reader-health record says why. */
export type RelayFailure = { url: string; status: number } | null

function noteRelayAnswer(failure: RelayFailure): void {
  if (failure) noteAnswer(failure.url, failure.status)
  else noteAnswer(NEOGOV_JOB_PREFIX, 200)
}

/** Which job pages to fetch for a board, from its list pages alone. Null when the id names no board. */
export async function planNeogovRelay(id: string, pages: Record<string, string>): Promise<{ complete: boolean; listed: number; fetch: string[] } | null> {
  const a = relayAdapter(id, pages, false)
  if (!a) return null
  return planBoardFeed(a.adapter, { listBudgetMs: 30_000, maxNew: a.maxNew })
}

/** Files a board from its list pages and the job pages the plan named. Null when the id names no board. */
export async function fileNeogovRelay(id: string, pages: Record<string, string>, failure: RelayFailure = null): Promise<BoardFeedResult | null> {
  const a = relayAdapter(id, pages, true)
  if (!a) return null
  noteRelayAnswer(failure)
  const result = await runBoardFeed(a.adapter, { listBudgetMs: 30_000, totalBudgetMs: 90_000, maxNew: a.maxNew })
  // The board's own jobs, so the national feed leaves them to it (one owner per job url). Only from a list read to the end.
  if (result.boardsRead === result.boards && result.boards > 0) {
    const listed = await relayListedUrls(id, pages)
    if (listed) await recordRelayListed(a.adapter.addedBy, listed)
  }
  return result
}

/**
 * Every job a metro or agency board's list holds, before the part-time and title screens: a metro's in its towns, an agency page's
 * all. Null when a list is not complete.
 */
export async function relayListedUrls(id: string, pages: Record<string, string>): Promise<string[] | null> {
  const get: PageSource = async (url) => (typeof pages[url] === 'string' ? pages[url] : null)
  const deadline = Date.now() + 30_000
  const [kind, key] = id.includes(':') ? id.split(':', 2) : ['agency', id]
  if (kind === 'agency') {
    const board = REGIONAL_NEOGOV_AGENCY_BOARDS.find((b) => b.agency === key)
    if (!board) return null
    const { posts, complete } = await listNeogovAgency(board, deadline, get, 0)
    return complete ? posts.map((p) => neogovAgencyJobUrl(board.agency, p.key)) : null
  }
  if (kind === 'metro') {
    const searches = metroNeogovBoards(key)
    if (searches.length === 0) return null
    const region = metroFeedRegion(key)
    const placeOf = region.neogovPlace ?? region.place
    const out: string[] = []
    for (const s of searches) {
      const { posts, complete } = await listNeogovPlace(s, deadline, get, 0)
      if (!complete) return null
      for (const p of posts) if (placeOf((p.data as NeogovJob).location)) out.push(neogovUrl(p.key))
    }
    return out
  }
  return null
}
