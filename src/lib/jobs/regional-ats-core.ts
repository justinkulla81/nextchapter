import type { BoardPost } from '@/lib/jobs/gov-board-core'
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
    return res.ok ? res : null
  } catch {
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

// NEOGOV (governmentjobs.com) by place: the site's own job search for a town and radius (Louisville Metro, MSD, the
// Jefferson County Attorney and every other public body on NEOGOV near it), ten jobs a page with id, title slug, employer,
// location and schedule. The job page carries schema.org JobPosting data. Job urls are the same as the national sitemap's
// (neogov-feed.ts), so a job either feed already holds is not fetched again. The owner chose to read NEOGOV (2026-11-13).
export interface NeogovPlaceBoard extends RegionalBoardBase { location: string; miles: number }
export type NeogovJob = { id: string; slug: string; title: string; employer: string; location: string; schedule: string }
export const NEOGOV_JOB_PREFIX = 'https://www.governmentjobs.com/jobs/'
export const neogovUrl = (key: string) => `${NEOGOV_JOB_PREFIX}${key}`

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

export async function listNeogovPlace(b: NeogovPlaceBoard, deadline: number): Promise<{ posts: BoardPost[]; complete: boolean }> {
  const posts: BoardPost[] = []
  for (let page = 1; page <= 60; page++) {
    if (Date.now() > deadline) return { posts, complete: false }
    const html = await getText(`https://www.governmentjobs.com/jobs?location=${encodeURIComponent(b.location)}&distance=${b.miles}&page=${page}`)
    if (html === null) return { posts, complete: false }
    const jobs = parseNeogovSearch(html)
    if (jobs.length === 0) return { posts, complete: true }
    for (const j of jobs) posts.push({ key: `${j.id}/${j.slug}`, title: j.title, data: j })
    await sleep(1000)
  }
  return { posts, complete: false }
}

export async function neogovDetail(b: NeogovPlaceBoard, post: BoardPost, place: string): Promise<FeedPosting | null> {
  const page = await getText(neogovUrl(post.key))
  const p = page ? parseJobPostingLd(page) : null
  if (!p) return null
  const j = post.data as NeogovJob
  const type = p.employmentType ?? (/part[_ -]?time/i.test(j.schedule) ? 'part_time' : /full[_ -]?time/i.test(j.schedule) ? 'full_time' : null)
  return { ...p, employer: p.employer || j.employer || b.employer, location: place, employmentType: type }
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

export async function listAdp(b: AdpBoard, deadline: number): Promise<{ posts: BoardPost[]; complete: boolean }> {
  const posts: BoardPost[] = []
  for (let skip = 0; skip < 5000; skip += 100) {
    if (Date.now() > deadline) return { posts, complete: false }
    const d = (await getJson(`${ADP_API}?${adpQuery(b)}&$top=100&$skip=${skip}`)) as { jobRequisitions?: AdpJob[]; meta?: { totalNumber?: number } } | null
    if (!d) return { posts, complete: false }
    const rows = d.jobRequisitions ?? []
    for (const j of rows) {
      const id = adpExternalId(j)
      if (id && j.requisitionTitle) posts.push({ key: id, title: j.requisitionTitle, data: j })
    }
    if (rows.length < 100 || skip + 100 >= (d.meta?.totalNumber ?? 0)) return { posts, complete: true }
    await sleep(500)
  }
  return { posts, complete: false }
}

export async function adpDetail(b: AdpBoard, j: AdpJob, location: string): Promise<FeedPosting | null> {
  const d = (await getJson(`${ADP_API}/${encodeURIComponent(j.itemID)}?${adpQuery(b)}`)) as AdpJob | null
  if (!d?.requisitionTitle) return null
  return regionalPosting(b.employer, d.requisitionTitle, location, d.requisitionDescription ?? '', d.postDate ?? j.postDate, d.workLevelCode?.shortName ?? j.workLevelCode?.shortName)
}
