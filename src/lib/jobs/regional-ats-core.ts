import type { BoardPost } from '@/lib/jobs/gov-board-core'
import { noteAnswer } from '@/lib/jobs/reader-health-rules'
import { decodeEntities, htmlToText, parseJobPostingLd, USER_AGENT, type FeedPosting } from '@/lib/jobs/gov-feed-core'
import { yearlyPayFrom } from '@/lib/jobs/gov-workday-core'
import { statesFromLocation } from '@/lib/pay/market-pay'

// The job systems the regional employer feed reads besides Workday, UKG, Oracle, Greenhouse and Ashby (2026-12-10): Jibe
// (iCIMS's public career sites), Phenom, Amazon's own job search, Breezy and BambooHR. Each one's public list (and, where
// the list has no text, its public job page) as the employer's own career site uses it. Every host's robots.txt was read
// on 2026-12-10 and allows these paths; Jibe asks for 5 seconds between requests, which listJibe keeps. No database access.

export interface RegionalBoardBase { employer: string; place: string }

async function request(url: string, init: RequestInit = {}, timeoutMs = 20_000): Promise<Response | null> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetch(url, { ...init, signal: controller.signal, headers: { 'User-Agent': USER_AGENT, 'Accept-Language': 'en-US', ...(init.headers ?? {}) } })
    noteAnswer(url, res.status, res.headers.get('cf-mitigated'))
    return res.ok ? res : null
  } catch {
    noteAnswer(url, 0)
    return null
  } finally {
    clearTimeout(timer)
  }
}
async function getJson(url: string, init?: RequestInit): Promise<unknown | null> {
  const res = await request(url, { ...init, headers: { Accept: 'application/json', ...(init?.headers ?? {}) } })
  try { return res ? await res.json() : null } catch { return null }
}
async function getText(url: string): Promise<string | null> {
  const res = await request(url, { headers: { Accept: 'text/html' } })
  try { return res ? await res.text() : null } catch { return null }
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** A posting from a job's text and fields. */
export function regionalPosting(employer: string, title: string, location: string, html: string, postedAt: string | number | null | undefined, timeType?: string | null): FeedPosting {
  const description = htmlToText(decodeEntities(html))
  const pay = yearlyPayFrom(description)
  const posted = postedAt != null && postedAt !== '' ? new Date(postedAt) : null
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

// ---------------------------------------------------------------------------------------------------------------------
// Jibe (https://<host>/api/jobs): the list carries each job's full text. Norton Healthcare, Trilogy Health Services.

export interface JibeBoard extends RegionalBoardBase {
  host: string // e.g. nortonhealthcare.jibeapply.com
  /** A place to search around ("Louisville, KY"), for a national board; omitted when the whole board is local. */
  near?: string
}
export type JibeJob = {
  slug: string; title: string; description?: string; responsibilities?: string; qualifications?: string; full_location?: string
  city?: string; state?: string; posted_date?: string; employment_type?: string; hiring_organization?: string
}
// The address the career site itself links to (and the crawler stores), so a job it already imported is not fetched again.
export const jibeUrl = (b: JibeBoard, slug: string) => `https://${b.host}/jobs/${slug}${slug ? '?lang=en-us' : ''}`

export async function listJibe(b: JibeBoard, deadline: number): Promise<{ posts: BoardPost[]; complete: boolean }> {
  const posts: BoardPost[] = []
  const near = b.near ? `&location=${encodeURIComponent(b.near)}&stretch=40&stretchUnit=MILES&woe=7` : ''
  for (let page = 1; page <= 60; page++) {
    if (Date.now() > deadline) return { posts, complete: false }
    if (page > 1) await sleep(5_000) // robots.txt: crawl-delay 5
    const d = (await getJson(`https://${b.host}/api/jobs?page=${page}&limit=100${near}`)) as { jobs?: { data: JibeJob }[]; totalCount?: number } | null
    if (!d?.jobs) return { posts, complete: false }
    for (const { data: j } of d.jobs) if (j?.slug && j.title) posts.push({ key: j.slug, title: j.title, data: j })
    if (d.jobs.length < 100 || posts.length >= (d.totalCount ?? 0)) return { posts, complete: true }
  }
  return { posts, complete: false }
}

export const jibeLocation = (j: JibeJob) => (j.full_location ?? [j.city, j.state].filter(Boolean).join(', ')).split(';')[0].trim()

export function jibePosting(b: JibeBoard, j: JibeJob): FeedPosting {
  const html = [j.description, j.responsibilities, j.qualifications].filter(Boolean).join('<br>')
  return regionalPosting(b.employer, j.title, jibeLocation(j), html, j.posted_date, j.employment_type)
}

// ---------------------------------------------------------------------------------------------------------------------
// Phenom (POST https://<host>/widgets, the search the career site itself runs): the list is read by state and kept to the
// region's towns; the job page carries JobPosting JSON-LD. UPS, Lowe's, CVS Health.

export interface PhenomBoard extends RegionalBoardBase {
  host: string // e.g. www.jobs-ups.com
  path: string // the site's locale path, e.g. us/en
  lang: string // e.g. en_us
  country: string // e.g. us
  /** How the site's own job links are written: by job id (/job/JR-123), or by sequence number and title (/job/UPB...US/Title). */
  link: 'id' | 'seq-title'
  /** The states the list is read by (default Kentucky and Indiana, the Louisville region's). */
  states?: string[]
}
export type PhenomJob = { jobId: string; jobSeqNo?: string; title: string; cityStateCountry?: string; city?: string; state?: string; location?: string }
/** A job's key: its path after /job/, written as the site links it. */
export function phenomKey(b: PhenomBoard, j: PhenomJob): string | null {
  if (b.link === 'id') return j.jobId || null
  if (!j.jobSeqNo) return null
  const slug = j.title.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '')
  return `${j.jobSeqNo}/${slug}`
}
export const phenomUrl = (b: PhenomBoard, key: string) => `https://${b.host}/${b.path}/job/${key}`
const PHENOM_STATES = ['Kentucky', 'Indiana']

export async function listPhenom(b: PhenomBoard, deadline: number, keep: (location: string) => boolean): Promise<{ posts: BoardPost[]; complete: boolean }> {
  const posts: BoardPost[] = []
  const seen = new Set<string>()
  for (const state of b.states ?? PHENOM_STATES) {
    for (let from = 0; from < 3000; from += 50) {
      if (Date.now() > deadline) return { posts, complete: false }
      const body = {
        lang: b.lang, deviceType: 'desktop', country: b.country, pageName: 'search-results', ddoKey: 'refineSearch', sortBy: '', subsearch: '', from,
        jobs: true, counts: false, all_fields: [], size: 50, clearAll: false, jdsource: 'facets', isSliderEnable: false, pageId: 'page20',
        siteType: 'external', keywords: '', global: true, selected_fields: { state: [state] }, locationData: {},
      }
      const d = (await getJson(`https://${b.host}/widgets`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })) as
        { refineSearch?: { totalHits?: number; data?: { jobs?: PhenomJob[] } } } | null
      const jobs = d?.refineSearch?.data?.jobs
      if (!jobs) return { posts, complete: false }
      for (const j of jobs) {
        const key = j.title ? phenomKey(b, j) : null
        if (key && !seen.has(key) && keep(phenomLocation(j))) { seen.add(key); posts.push({ key, title: j.title, data: j }) }
      }
      if (jobs.length < 50 || from + 50 >= (d?.refineSearch?.totalHits ?? 0)) break
    }
  }
  return { posts, complete: true }
}

export const phenomLocation = (j: PhenomJob) => j.cityStateCountry ?? [j.city, j.state].filter(Boolean).join(', ')

export async function phenomDetail(b: PhenomBoard, key: string, j: PhenomJob): Promise<FeedPosting | null> {
  const page = await getText(phenomUrl(b, key))
  const p = page ? parseJobPostingLd(page) : null
  if (!p) return null
  // The page's own place, else the list's; the employer is the board's (some pages name a subsidiary or a brand).
  return { ...p, employer: b.employer, location: p.location ?? phenomLocation(j) }
}

// ---------------------------------------------------------------------------------------------------------------------
// Amazon (https://www.amazon.jobs/en/search.json, the site's own search): read by each region town, with the full text.

export interface AmazonBoard extends RegionalBoardBase { cities: string[] }
/** The job's address as the site links it (/en/jobs/<id>/<title>), which is also how the crawler stores it. */
export const amazonPath = (j: { id_icims: string; job_path?: string }) => (j.job_path?.startsWith('/en/jobs/') ? j.job_path.slice('/en/jobs/'.length) : j.id_icims)
export type AmazonJob = {
  id_icims: string; title: string; location?: string; normalized_location?: string; job_path?: string; description?: string
  basic_qualifications?: string; preferred_qualifications?: string; posted_date?: string; job_schedule_type?: string; company_name?: string
}
export const amazonUrl = (key: string) => `https://www.amazon.jobs/en/jobs/${key}`

export async function listAmazon(b: AmazonBoard, deadline: number, keep: (location: string) => boolean): Promise<{ posts: BoardPost[]; complete: boolean }> {
  const posts: BoardPost[] = []
  const seen = new Set<string>()
  for (const city of b.cities) {
    for (let offset = 0; offset < 1000; offset += 100) {
      if (Date.now() > deadline) return { posts, complete: false }
      const d = (await getJson(`https://www.amazon.jobs/en/search.json?normalized_city_name%5B%5D=${encodeURIComponent(city)}&result_limit=100&offset=${offset}&sort=recent`)) as
        { hits?: number; jobs?: AmazonJob[] } | null
      if (!d?.jobs) return { posts, complete: false }
      for (const j of d.jobs) {
        if (j.id_icims && j.title && !seen.has(j.id_icims) && keep(j.normalized_location ?? j.location ?? '')) { seen.add(j.id_icims); posts.push({ key: amazonPath(j), title: j.title, data: j }) }
      }
      if (d.jobs.length < 100 || offset + 100 >= (d.hits ?? 0)) break
    }
  }
  return { posts, complete: true }
}

export function amazonPosting(b: AmazonBoard, j: AmazonJob): FeedPosting {
  const html = [j.description, j.basic_qualifications && `Basic qualifications<br>${j.basic_qualifications}`, j.preferred_qualifications && `Preferred qualifications<br>${j.preferred_qualifications}`]
    .filter(Boolean).join('<br>').replace(/\n/g, '<br>')
  return regionalPosting(b.employer, j.title, j.normalized_location ?? j.location ?? b.place, html, j.posted_date, j.job_schedule_type)
}

// ---------------------------------------------------------------------------------------------------------------------
// Breezy (https://<slug>.breezy.hr/json; the text is on the job page) and BambooHR (https://<slug>.bamboohr.com/careers/list
// and /careers/<id>/detail). Small members of the region's chamber.

export interface SlugBoard extends RegionalBoardBase { slug: string; category?: 'employer' | 'public_sector' }
type BreezyLocation = { city?: string; state?: { id?: string; name?: string }; name?: string; is_remote?: boolean }
export type BreezyJob = { id: string; friendly_id: string; name: string; url: string; published_date?: string; type?: { name?: string }; location?: BreezyLocation; locations?: BreezyLocation[] }
export const breezyUrl = (b: SlugBoard, friendlyId: string) => `https://${b.slug}.breezy.hr/p/${friendlyId}`

export const breezyLocations = (j: BreezyJob): string[] =>
  [j.location, ...(j.locations ?? [])].filter((l): l is BreezyLocation => !!l).map((l) => [l.city, l.state?.id ?? l.state?.name].filter(Boolean).join(', ') || l.name || '')

export async function listBreezy(b: SlugBoard): Promise<{ posts: BoardPost[]; complete: boolean }> {
  const d = (await getJson(`https://${b.slug}.breezy.hr/json`)) as BreezyJob[] | null
  if (!Array.isArray(d)) return { posts: [], complete: false }
  return { posts: d.filter((j) => j.friendly_id && j.name).map((j) => ({ key: j.friendly_id, title: j.name, data: j })), complete: true }
}

/** The job's text: Breezy's page has it in <div class="description">, ahead of the apply box. */
export function breezyDescription(page: string): string {
  const start = page.indexOf('<div class="description">')
  if (start < 0) return ''
  const end = page.indexOf('<div class="apply-container"', start)
  return page.slice(start, end > start ? end : start + 40_000)
}

export async function breezyDetail(b: SlugBoard, j: BreezyJob, location: string): Promise<FeedPosting | null> {
  const page = await getText(breezyUrl(b, j.friendly_id))
  if (!page) return null
  return regionalPosting(b.employer, j.name, location, breezyDescription(page), j.published_date, j.type?.name)
}

export type BambooJob = { id: string; jobOpeningName: string; employmentStatusLabel?: string; location?: { city?: string; state?: string }; isRemote?: boolean | null }
export const bambooUrl = (b: SlugBoard, id: string) => `https://${b.slug}.bamboohr.com/careers/${id}`
export const bambooLocation = (j: BambooJob) => [j.location?.city, j.location?.state].filter(Boolean).join(', ')

export async function listBamboo(b: SlugBoard): Promise<{ posts: BoardPost[]; complete: boolean }> {
  const d = (await getJson(`https://${b.slug}.bamboohr.com/careers/list`)) as { result?: BambooJob[] } | null
  if (!Array.isArray(d?.result)) return { posts: [], complete: false }
  return { posts: d.result.filter((j) => j.id && j.jobOpeningName).map((j) => ({ key: String(j.id), title: j.jobOpeningName, data: j })), complete: true }
}

export async function bambooDetail(b: SlugBoard, j: BambooJob): Promise<FeedPosting | null> {
  const d = (await getJson(`https://${b.slug}.bamboohr.com/careers/${j.id}/detail`)) as
    { result?: { jobOpening?: { description?: string; datePosted?: string; employmentStatusLabel?: string; location?: { city?: string; state?: string } } } } | null
  const o = d?.result?.jobOpening
  if (!o) return null
  const location = [o.location?.city, o.location?.state].filter(Boolean).join(', ') || bambooLocation(j)
  return regionalPosting(b.employer, j.jobOpeningName, location, o.description ?? '', o.datePosted, o.employmentStatusLabel ?? j.employmentStatusLabel)
}

// NEOGOV (governmentjobs.com) by place: the site's own job search for a town and radius (every public body on NEOGOV near a
// metro's principal city), ten jobs a page with id, title slug, employer, location and schedule. The job page carries schema.org
// JobPosting data. Job urls are the same as the national sitemap's (neogov-feed.ts), so a job either feed already holds is not
// fetched again. The owner chose to read NEOGOV (2026-11-13).
//
// The search is read sorted by title: its default order can change between requests, as the agency list's does. Read that way,
// 42 pages of Raleigh's 413 jobs gave 413 distinct ones (2026-12-31). The page after the last says "no results". Like the agency
// pages, governmentjobs.com does not answer this app's servers, so the GitHub NEOGOV relay fetches the pages (`get`).
export interface NeogovPlaceBoard extends RegionalBoardBase { location: string; miles: number }
export type NeogovJob = { id: string; slug: string; title: string; employer: string; location: string; schedule: string }
export const NEOGOV_JOB_PREFIX = 'https://www.governmentjobs.com/jobs/'
export const neogovUrl = (key: string) => `${NEOGOV_JOB_PREFIX}${key}`
/** Pages a place search is read to at most (10 jobs a page; Los Angeles at 30 miles listed 1,732 jobs on 2026-12-31). */
export const NEOGOV_PLACE_MAX_PAGES = 250
export const neogovPlaceListUrl = (b: Pick<NeogovPlaceBoard, 'location' | 'miles'>, page: number) =>
  `https://www.governmentjobs.com/jobs?location=${encodeURIComponent(b.location)}&distance=${b.miles}&sort=PositionTitle&isDescendingSort=false&page=${page}`

const attr = (tag: string, name: string) => decodeEntities(new RegExp(`${name}="([^"]*)"`).exec(tag)?.[1] ?? '').trim()

export function parseNeogovSearch(html: string): NeogovJob[] {
  const out: NeogovJob[] = []
  for (const item of html.split(/<li class="job-item"/).slice(1)) {
    const tag = item.slice(0, item.indexOf('>'))
    const href = /href="\/jobs\/([0-9]+-[0-9]+)\/([^"?]+)"/.exec(item)
    if (!href) continue
    const text = (cls: string) => decodeEntities((new RegExp(`class="[^"]*${cls}[^"]*">([^<]*)<`).exec(item)?.[1] ?? '').replace(/\s+/g, ' ')).trim()
    const info = /<div class="primaryInfo">\s*([^<]*?)\s*<\/div>/.exec(item.slice(item.indexOf('job-location')))?.[1] ?? ''
    out.push({ id: href[1], slug: href[2], title: attr(tag, 'data-job-title'), employer: attr(tag, 'data-job-employer') || text('job-organization'), location: text('job-location'), schedule: decodeEntities(info).replace(/\s+/g, ' ').trim() })
  }
  return out
}

/**
 * One search page: its jobs, the search's total ("413 jobs found"), and whether it is the page after the last ("no results").
 * Null when the page is neither a result page nor the no-results page (an error or block page), which is never read as an end.
 */
export function parseNeogovSearchPage(html: string): { jobs: NeogovJob[]; total: number | null; end: boolean } | null {
  const total = /([\d,]+) jobs found/.exec(html)
  const end = /job-search-no-results-container/.test(html)
  const jobs = parseNeogovSearch(html)
  if (!total && !end && jobs.length === 0) return null
  return { jobs, total: total ? Number(total[1].replace(/,/g, '')) : null, end }
}

const neogovListGet: PageSource = async (url) => {
  const res = await request(url, { headers: { Accept: 'text/html', 'X-Requested-With': 'XMLHttpRequest' } })
  try { return res ? await res.text() : null } catch { return null }
}

/**
 * Every job the search lists: pages in title order until the no-results page or a page with no new job. Complete only when it
 * holds at least the search's own total and that total is not zero (a search that lists nothing, as when the site does not know
 * the town, never archives our rows), so a short, failed or unrecognised read never archives anything.
 */
export async function listNeogovPlace(b: NeogovPlaceBoard, deadline: number, get: PageSource = neogovListGet, pauseMs = 1000): Promise<{ posts: BoardPost[]; complete: boolean }> {
  const posts: BoardPost[] = []
  const seen = new Set<string>()
  let total: number | null = null
  const done = () => ({ posts, complete: total !== null && total > 0 && posts.length >= total })
  for (let page = 1; page <= NEOGOV_PLACE_MAX_PAGES; page++) {
    if (Date.now() > deadline) return { posts, complete: false }
    const html = await get(neogovPlaceListUrl(b, page))
    const parsed = html === null ? null : parseNeogovSearchPage(html)
    if (!parsed) return { posts, complete: false }
    if (parsed.total !== null) total = parsed.total
    const fresh = parsed.jobs.filter((j) => !seen.has(j.id))
    if (parsed.end || fresh.length === 0) return done()
    for (const j of fresh) { seen.add(j.id); posts.push({ key: `${j.id}/${j.slug}`, title: j.title, data: j }) }
    if (pauseMs > 0) await sleep(pauseMs)
  }
  return { posts, complete: false }
}

export async function neogovDetail(b: NeogovPlaceBoard, post: BoardPost, place: string, get: PageSource = getText): Promise<FeedPosting | null> {
  const page = await get(neogovUrl(post.key))
  const p = page ? parseJobPostingLd(page) : null
  if (!p) return null
  const j = post.data as NeogovJob
  const type = p.employmentType ?? (/part[_ -]?time/i.test(j.schedule) ? 'part_time' : /full[_ -]?time/i.test(j.schedule) ? 'full_time' : null)
  return { ...p, employer: p.employer || j.employer || b.employer, location: place, employmentType: type }
}

// NEOGOV by agency: one public body's own career page (www.governmentjobs.com/careers/<agency>), the page the employer links
// from its own site. Its list (careers/home/index, the page's XHR request) gives ten jobs a page with id, title slug, place and
// schedule; each job page carries schema.org JobPosting data. Without a sort the list comes back in "relevance" order, which
// changes between requests (2026-12-29: four pages of Louisville Metro's 39 jobs gave 29 distinct ones), so it is read sorted by
// title. Job urls are the agency page's own (careers/<agency>/jobs/<id>/<slug>), one prefix per board.
//
// governmentjobs.com does not answer this app's servers (2026-12: every request from Vercel's functions timed out connecting, the
// national sitemap feed included), so these boards are read by the GitHub NEOGOV relay (scripts/neogov-relay/run.mjs), which
// fetches the pages and hands them to the same parsing through `get`.
export interface NeogovAgencyBoard extends RegionalBoardBase { agency: string }
export type NeogovAgencyJob = { id: string; slug: string; title: string; location: string; schedule: string }
/** Pages a list is read to at most (10 jobs a page). */
export const NEOGOV_AGENCY_MAX_PAGES = 20
export const neogovAgencyListUrl = (agency: string, page: number) =>
  `https://www.governmentjobs.com/careers/home/index?agency=${encodeURIComponent(agency)}&sort=PositionTitle&isDescendingSort=false&page=${page}`
export const neogovAgencyPrefix = (agency: string) => `https://www.governmentjobs.com/careers/${agency}/jobs/`
/** A job's url from its list key (`<id>/<slug>`). */
export const neogovAgencyJobUrl = (agency: string, key: string) => `${neogovAgencyPrefix(agency)}${key}`
/** Fetches a page's text (null when it could not be read): the network by default, the relay's pages otherwise. */
export type PageSource = (url: string) => Promise<string | null>

const stripTags = (s: string) => decodeEntities(s.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim()

/** The jobs on one list page, and the agency's own total ("39 Job Postings found"), null when the page is not a job list. */
export function parseNeogovAgencyList(html: string, agency: string): { jobs: NeogovAgencyJob[]; total: number | null } | null {
  const total = /id="job-postings-number">\s*(\d+)\s*</.exec(html)
  const empty = /class="jobs-not-found-container"/.test(html)
  if (!total && !empty) return null
  const jobs: NeogovAgencyJob[] = []
  const link = new RegExp(`href="/careers/${agency.replace(/[^a-z0-9_-]/gi, '')}/jobs/(\\d+)/([^"?#]+)"[^>]*>([^<]*)<`, 'i')
  for (const item of html.split(/<li class="list-item"/).slice(1)) {
    const a = link.exec(item)
    if (!a) continue
    const meta = /<ul class="list-meta">([\s\S]*?)<\/ul>/.exec(item)?.[1] ?? ''
    // The plain <li>s: the place, then the schedule and pay ("Full_Time - $17.52 Hourly"); the classed ones are the category.
    const plain = [...meta.matchAll(/<li>([\s\S]*?)<\/li>/g)].map((m) => stripTags(m[1])).filter(Boolean)
    const isSchedule = (s: string) => /time|hourly|annually|qualifications|negotiable|\$/i.test(s) && !/\b[A-Z]{2}\b\s*$/.test(s)
    const location = plain.find((s) => !isSchedule(s) && !/^(category|department):/i.test(s)) ?? ''
    const schedule = plain.find((s) => s !== location && isSchedule(s)) ?? ''
    jobs.push({ id: a[1], slug: a[2], title: decodeEntities(a[3]).trim(), location, schedule })
  }
  return { jobs, total: total ? Number(total[1]) : 0 }
}

/**
 * Every job on the agency's list: pages in title order until a page adds no new job. Complete only when the list was read to its
 * end and holds as many jobs as the agency's own total, so a short or failed read never archives our rows.
 */
export async function listNeogovAgency(b: NeogovAgencyBoard, deadline: number, get: PageSource = neogovListGet, pauseMs = 1000): Promise<{ posts: BoardPost[]; complete: boolean }> {
  const posts: BoardPost[] = []
  const seen = new Set<string>()
  let total: number | null = null
  for (let page = 1; page <= NEOGOV_AGENCY_MAX_PAGES; page++) {
    if (Date.now() > deadline) return { posts, complete: false }
    const html = await get(neogovAgencyListUrl(b.agency, page))
    const parsed = html === null ? null : parseNeogovAgencyList(html, b.agency)
    if (!parsed) return { posts, complete: false }
    if (page === 1) total = parsed.total
    const fresh = parsed.jobs.filter((j) => !seen.has(j.id))
    if (fresh.length === 0) return { posts, complete: posts.length >= (total ?? 0) }
    for (const j of fresh) { seen.add(j.id); posts.push({ key: `${j.id}/${j.slug}`, title: j.title, data: j }) }
    if (pauseMs > 0) await sleep(pauseMs)
  }
  return { posts, complete: false }
}

/** The job page's JobPosting data, under the board's employer name, placed at the region town the list named. */
export async function neogovAgencyDetail(b: NeogovAgencyBoard, post: BoardPost, place: string, get: PageSource = getText): Promise<FeedPosting | null> {
  const page = await get(neogovAgencyJobUrl(b.agency, post.key))
  const p = page ? parseJobPostingLd(page) : null
  if (!p) return null
  const j = post.data as NeogovAgencyJob
  const type = p.employmentType ?? (/part[_ -]?time/i.test(j.schedule) ? 'part_time' : /full[_ -]?time/i.test(j.schedule) ? 'full_time' : null)
  return { ...p, employer: b.employer, location: place, employmentType: type }
}

// ADP Workforce Now's public career center (workforcenow.adp.com/mascsr/default/mdf/recruitment/recruitment.html?cid=...),
// the page employers link from their own career sites. Its JSON list and job text need no login. The host serves no
// robots.txt (the address redirects to ADP's login page), so no path is disallowed. Job urls are the career center's own,
// in the form the crawler stores (cid, ccId, lang, jobId).
export interface AdpBoard extends RegionalBoardBase { cid: string; ccId?: string }
export type AdpJob = {
  itemID: string
  requisitionTitle?: string
  postDate?: string
  requisitionLocations?: { address?: { cityName?: string; countrySubdivisionLevel1?: { codeValue?: string } }; nameCode?: { shortName?: string } }[]
  workLevelCode?: { shortName?: string }
  customFieldGroup?: { stringFields?: { nameCode?: { codeValue?: string }; stringValue?: string }[] }
  requisitionDescription?: string
}
const ADP_API = 'https://workforcenow.adp.com/mascsr/default/careercenter/public/events/staffing/v1/job-requisitions'
const adpQuery = (b: AdpBoard) => `cid=${b.cid}&ccId=${b.ccId ?? '19000101_000001'}&lang=en_US&locale=en_US`
export const adpUrl = (b: AdpBoard, jobId: string) =>
  `https://workforcenow.adp.com/mascsr/default/mdf/recruitment/recruitment.html?cid=${b.cid}&ccId=${b.ccId ?? '19000101_000001'}&lang=en_US${jobId ? `&jobId=${jobId}` : ''}`
export const adpExternalId = (j: AdpJob) => j.customFieldGroup?.stringFields?.find((f) => f.nameCode?.codeValue === 'ExternalJobID')?.stringValue ?? null
/** Every location a job names ("Louisville, KY"). */
export const adpLocations = (j: AdpJob): string[] =>
  (j.requisitionLocations ?? []).map((l) => [l.address?.cityName, l.address?.countrySubdivisionLevel1?.codeValue].filter(Boolean).join(', ') || l.nameCode?.shortName || '').filter(Boolean)

/**
 * ADP serves at most about 20 jobs a page whatever `$top` asks for (probed 2026-12-28: Grade A Auto Parts, 36 jobs, came back
 * as 19 and 17). The reader used to stop at the first page shorter than 100 and call the list complete, so a board with more
 * than ~20 jobs lost the rest, and the feed archived our rows for them. Pages are now read 20 at a time until the board's
 * own total is reached, each job kept once.
 */
const ADP_PAGE = 20
export function adpListDone(skip: number, rows: number, total: number | undefined): boolean {
  return rows === 0 || (total != null ? skip + ADP_PAGE >= total : rows < ADP_PAGE)
}

export async function listAdp(b: AdpBoard, deadline: number): Promise<{ posts: BoardPost[]; complete: boolean }> {
  const posts: BoardPost[] = []
  const seen = new Set<string>()
  for (let skip = 0; skip < 5000; skip += ADP_PAGE) {
    if (Date.now() > deadline) return { posts, complete: false }
    const d = (await getJson(`${ADP_API}?${adpQuery(b)}&$top=${ADP_PAGE}&$skip=${skip}`)) as { jobRequisitions?: AdpJob[]; meta?: { totalNumber?: number } } | null
    if (!d) return { posts, complete: false }
    const rows = d.jobRequisitions ?? []
    for (const j of rows) {
      const id = adpExternalId(j)
      if (id && j.requisitionTitle && !seen.has(id)) { seen.add(id); posts.push({ key: id, title: j.requisitionTitle, data: j }) }
    }
    if (adpListDone(skip, rows.length, d.meta?.totalNumber)) return { posts, complete: true }
    await sleep(500)
  }
  return { posts, complete: false }
}

export async function adpDetail(b: AdpBoard, j: AdpJob, location: string): Promise<FeedPosting | null> {
  const d = (await getJson(`${ADP_API}/${encodeURIComponent(j.itemID)}?${adpQuery(b)}`)) as AdpJob | null
  if (!d?.requisitionTitle) return null
  return regionalPosting(b.employer, d.requisitionTitle, location, d.requisitionDescription ?? '', d.postDate ?? j.postDate, d.workLevelCode?.shortName ?? j.workLevelCode?.shortName)
}

// ---------------------------------------------------------------------------------------------------------------------
// Small-employer job systems (2026-12-21), each read the way the employer's own careers page links it. robots.txt read on
// 2026-12-21: apply.workable.com disallows nothing; <slug>.applytojob.com disallows only /cb; <slug>.applicantpro.com and
// <slug>.isolvedhire.com disallow only their admin, stats and internal-job paths. Rippling's job pages (ats.rippling.com)
// answer a bot-check page, so they are not read; those employers are on docs/louisville/outreach-blocked-employers.csv.

// Workable (https://apply.workable.com/api/v1/widget/accounts/<slug>?details=true, the widget employers embed): every job
// with its town and full text. OHM Advisors, AI International, Endeavor Southeast.
export type WorkableJob = {
  shortcode: string; title: string; city?: string; state?: string; country?: string; telecommuting?: boolean
  description?: string; published_on?: string; created_at?: string; employment_type?: string; locations?: { city?: string; region?: string; country?: string }[]
}
export const workableUrl = (b: SlugBoard, shortcode: string) => `https://apply.workable.com/${b.slug}/j/${shortcode}/`
/** Every place a job names ("Louisville, Kentucky"). */
export const workableLocations = (j: WorkableJob): string[] =>
  [[j.city, j.state].filter(Boolean).join(', '), ...(j.locations ?? []).map((l) => [l.city, l.region].filter(Boolean).join(', '))].filter(Boolean)

export async function listWorkable(b: SlugBoard): Promise<{ posts: BoardPost[]; complete: boolean }> {
  const d = (await getJson(`https://apply.workable.com/api/v1/widget/accounts/${b.slug}?details=true`)) as { jobs?: WorkableJob[] } | null
  if (!Array.isArray(d?.jobs)) return { posts: [], complete: false }
  return { posts: d.jobs.filter((j) => j.shortcode && j.title).map((j) => ({ key: j.shortcode, title: j.title, data: j })), complete: true }
}

export const workablePosting = (b: SlugBoard, j: WorkableJob, location: string): FeedPosting =>
  regionalPosting(b.employer, j.title, location, j.description ?? '', j.published_on ?? j.created_at, j.employment_type)

// JazzHR (https://<slug>.applytojob.com/apply): the list page names each job's title and town; the job page carries
// schema.org JobPosting data. Boys & Girls Haven, Akebono Brake.
export type JazzJob = { id: string; path: string; title: string; location: string }
export const jazzUrl = (b: SlugBoard, path: string) => `https://${b.slug}.applytojob.com/apply/${path}`

export function parseJazzList(slug: string, html: string): JazzJob[] {
  const out: JazzJob[] = []
  for (const item of html.split('<li class="list-group-item">').slice(1)) {
    const a = new RegExp(`href="https://${slug}\\.applytojob\\.com/apply/([A-Za-z0-9]+)/([^"]+)"[^>]*>([\\s\\S]*?)</a>`, 'i').exec(item)
    if (!a) continue
    const location = decodeEntities(/fa-map-marker['"]><\/i>([^<]*)</.exec(item)?.[1] ?? '').trim()
    out.push({ id: a[1], path: `${a[1]}/${a[2]}`, title: decodeEntities(a[3].replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim(), location })
  }
  return out
}

export async function listJazz(b: SlugBoard): Promise<{ posts: BoardPost[]; complete: boolean }> {
  const html = await getText(`https://${b.slug}.applytojob.com/apply`)
  if (html === null) return { posts: [], complete: false }
  return { posts: parseJazzList(b.slug, html).filter((j) => j.title).map((j) => ({ key: j.path, title: j.title, data: j })), complete: true }
}

/**
 * The job's text from the page itself, for job pages that carry no schema.org JobPosting (only an Organization block): the
 * #job-description block, up to the mobile apply buttons or the application form. Boys & Girls Haven's "Contract Therapist" and
 * Akebono's "District Sales Manager" pages were like this on 2026-12-28, and the job was dropped as unreadable.
 */
export function jazzPageDescription(page: string): { html: string; employment: string | null } {
  const start = page.search(/<div[^>]*id=["']job-description["'][^>]*>/)
  if (start < 0) return { html: '', employment: null }
  const body = page.slice(start)
  const end = body.search(/resumator-mobile-apply-wrapper|id=["']job-application-form-container["']/)
  const html = (end > 0 ? body.slice(0, end) : body.slice(0, 40_000)).replace(/<div[^>]*$/, '')
  const employment = /id=['"]resumator-job-employment['"][^>]*>\s*<i[^>]*><\/i>([^<]*)</.exec(page)?.[1]?.trim() || null
  return { html, employment }
}

export async function jazzDetail(b: SlugBoard, j: JazzJob): Promise<FeedPosting | null> {
  const page = await getText(jazzUrl(b, j.path))
  if (!page) return null
  const p = parseJobPostingLd(page)
  if (p) return { ...p, employer: b.employer, location: j.location || p.location }
  const d = jazzPageDescription(page)
  return d.html ? regionalPosting(b.employer, j.title, j.location || b.place, d.html, null, d.employment) : null
}

// isolved Hire, also sold as ApplicantPro (https://<slug>.applicantpro.com, https://<slug>.isolvedhire.com): the site's
// job sitemap (/job_site_map.xml) lists every open job; the job page (/jobs/<id>.html) carries schema.org JobPosting data.
// Harrison County Hospital, Kentucky College of Art and Design, PRA Events.
export interface IsolvedBoard extends RegionalBoardBase { host: string; category?: 'employer' | 'public_sector' }
export const isolvedUrl = (b: IsolvedBoard, id: string) => `https://${b.host}/jobs/${id}${id ? '.html' : ''}`

/** The job ids a site's job sitemap lists (written either as https://www.applicantpro.com/openings/<slug>/jobs/<id> or /jobs/<id>.html). */
export function parseIsolvedSitemap(xml: string): string[] {
  const ids = new Set<string>()
  for (const m of xml.matchAll(/<loc>[^<]*\/jobs\/(\d+)(?:\.html)?\s*<\/loc>/g)) ids.add(m[1])
  return [...ids]
}

export async function listIsolved(b: IsolvedBoard, deadline: number): Promise<{ posts: BoardPost[]; complete: boolean }> {
  const xml = await getText(`https://${b.host}/job_site_map.xml`)
  if (xml === null || !xml.includes('<urlset')) return { posts: [], complete: false }
  // The sitemap has no titles or towns, so each job page is read here (a small employer's site, tens of jobs, a second apart)
  // and the posting kept for detail; the title screen then runs on the page's own title.
  const posts: BoardPost[] = []
  for (const id of parseIsolvedSitemap(xml).slice(0, 200)) {
    if (Date.now() > deadline) return { posts, complete: false }
    const page = await getText(isolvedUrl(b, id))
    const p = page ? parseJobPostingLd(page) : null
    if (p) posts.push({ key: id, title: p.title, data: { ...p, employer: b.employer, location: p.location ?? b.place } satisfies FeedPosting })
    await sleep(1000)
  }
  return { posts, complete: true }
}

/** The posting the list already read from the job page. */
export const isolvedPosting = (post: BoardPost): FeedPosting => post.data as FeedPosting

// Jobvite (https://jobs.jobvite.com/<slug>/search?nl=0&p=<page>, the list the career site itself pages through, 50 a page,
// each row's title and towns; the job page /<slug>/job/<id> carries the text). Samtec (New Albany). jobs.jobvite.com serves
// no robots.txt (404), so no path is disallowed.
export type JobviteJob = { id: string; title: string; location: string }
export const jobviteUrl = (b: SlugBoard, id: string) => `https://jobs.jobvite.com/${b.slug}/job/${id}`
const squash = (s: string) => decodeEntities(s.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').replace(/\s+,/g, ',').trim()

export function parseJobviteList(slug: string, html: string): JobviteJob[] {
  const out: JobviteJob[] = []
  for (const row of html.split('<td class="jv-job-list-name">').slice(1)) {
    const a = new RegExp(`href="//jobs\\.jobvite\\.com/${slug}/job/([A-Za-z0-9]+)"[^>]*>([^<]+)</a>`, 'i').exec(row)
    if (!a) continue
    const loc = /<td class="jv-job-list-location">([\s\S]*?)<\/td>/.exec(row)?.[1] ?? ''
    out.push({ id: a[1], title: squash(a[2]), location: squash(loc) })
  }
  return out
}
/** "1-50 of 166": the total the list reports. */
export const jobviteTotal = (html: string): number => Number(/jv-pagination-text">\s*\d+-\d+ of (\d+)/.exec(html)?.[1] ?? 0)

export async function listJobvite(b: SlugBoard, deadline: number): Promise<{ posts: BoardPost[]; complete: boolean }> {
  const posts: BoardPost[] = []
  for (let page = 0; page < 40; page++) {
    if (Date.now() > deadline) return { posts, complete: false }
    const html = await getText(`https://jobs.jobvite.com/${b.slug}/search?nl=0&p=${page}`)
    if (html === null) return { posts, complete: false }
    const jobs = parseJobviteList(b.slug, html)
    for (const j of jobs) posts.push({ key: j.id, title: j.title, data: j })
    if (jobs.length === 0 || posts.length >= jobviteTotal(html)) return { posts, complete: true }
    await sleep(1000)
  }
  return { posts, complete: false }
}

/** The job's text: the description block, up to the apply buttons. */
export function jobviteDescription(page: string): string {
  const start = page.indexOf('<div class="jv-job-detail-description')
  if (start < 0) return ''
  const end = page.indexOf('jv-job-detail-bottom', start)
  return page.slice(start, end > start ? end : start + 40_000)
}

/** The towns the job page names under its title ("Engineering | New Albany, Indiana | Columbia, South Carolina | United States"). */
export function jobviteMetaTowns(page: string): string[] {
  const meta = /<p class="jv-job-detail-meta">([\s\S]*?)<\/p>/.exec(page)?.[1] ?? ''
  return meta.split(/<span class=['"]jv-inline-separator['"]><\/span>/).map(squash).filter((t) => t.includes(','))
}

/** The job's text, and its place: the region town the page names (pick), else the first town it names. */
export async function jobviteDetail(b: SlugBoard, j: JobviteJob, pick: (towns: string[]) => string | null): Promise<FeedPosting | null> {
  const page = await getText(jobviteUrl(b, j.id))
  const html = page ? jobviteDescription(page) : ''
  if (!page || !html) return null
  const towns = /^\d+ locations$/i.test(j.location) ? jobviteMetaTowns(page) : [j.location]
  const location = pick(towns) ?? towns[0] ?? j.location
  return regionalPosting(b.employer, j.title, location, html, null, /part[- ]time/i.test(j.title) ? 'part_time' : null)
}
