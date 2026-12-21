// Rules for employer discovery (2026-12-20): finding employers' job boards in Common Crawl's public index, and reading the boards'
// public job APIs into postings. Kept apart from the cron and the feed so they can be tested without the network or the database.
import { decodeEntities, htmlToText, type FeedPosting } from '@/lib/jobs/gov-feed-core'
import { classifyLocation } from '@/lib/jobs/us-location'
import { US_STATES } from '@/lib/constants/us-states'

export { CC_COLLINFO, CC_DATA, DISCOVERY, blocksForPrefix, keysInBlock, parseClusterLine } from '@/lib/jobs/common-crawl-index'
export type { BoardSystem, IndexBlock } from '@/lib/jobs/common-crawl-index'
import type { BoardSystem } from '@/lib/jobs/common-crawl-index'

/** The systems the discovered-board feed reads itself. Workday boards are found and checked, then read by the Workday feeds. */
export const FEED_SYSTEMS: readonly BoardSystem[] = ['greenhouse', 'lever', 'ashby', 'smartrecruiters']

// ---- Reading a board ----------------------------------------------------------------------------------------------------------

/** One job as the board lists it, in the board's own terms. */
export interface BoardJob {
  id: string
  /** The address a new row is stored under. */
  url: string
  /** Every address the same job can already be held under (the crawler stores the employer's own page or the board's). */
  urls: string[]
  posting: FeedPosting
  /** SmartRecruiters lists jobs without their text; the feed reads it from the job's own record. */
  needsDetail?: boolean
}

const STATE_CODES = new Set(US_STATES.map((s) => s.code))
const STATE_BY_NAME = new Map(US_STATES.map((s) => [s.name.toLowerCase(), s.code]))

/** The state a location names ("Austin, TX", "Philadelphia, Pennsylvania, United States"), or null. */
export function stateIn(location: string | null | undefined): string | null {
  const parts = (location ?? '').split(/[,;|]| - /).map((p) => p.trim()).filter(Boolean)
  for (let i = parts.length - 1; i >= 0; i--) {
    const p = parts[i].replace(/\s+\d{5}(-\d{4})?$/, '')
    if (/^[A-Za-z]{2}$/.test(p) && STATE_CODES.has(p.toUpperCase())) return p.toUpperCase()
    const byName = STATE_BY_NAME.get(p.toLowerCase())
    if (byName) return byName
  }
  return null
}

/** Whether the board's job is in the US: a US location, or a remote job the board files under the US. */
export function isUsJob(location: string | null, country?: string | null): boolean {
  if (country) return /^(us|usa|united states)$/i.test(country.trim())
  return classifyLocation(location) === 'us'
}

function dateOf(v: unknown): Date | null {
  if (v == null || v === '') return null
  const d = typeof v === 'number' ? new Date(v) : new Date(String(v))
  return Number.isNaN(d.getTime()) ? null : d
}

function employmentOf(s: string | null | undefined): string | null {
  if (!s) return null
  if (/part/i.test(s)) return 'part_time'
  if (/intern/i.test(s)) return 'internship'
  if (/contract|temp/i.test(s)) return 'contract'
  if (/full|permanent|regular/i.test(s)) return 'full_time'
  return null
}

function posting(p: Omit<FeedPosting, 'salaryMin' | 'salaryMax'> & Partial<Pick<FeedPosting, 'salaryMin' | 'salaryMax'>>): FeedPosting {
  return { salaryMin: null, salaryMax: null, ...p, title: p.title.replace(/\s+/g, ' ').trim(), employer: p.employer.trim() }
}

type GreenhouseJob = { id?: number | string; title?: string; absolute_url?: string; location?: { name?: string }; content?: string; first_published?: string; updated_at?: string; company_name?: string }

export function greenhouseJobs(slug: string, data: { jobs?: GreenhouseJob[] } | null, fallbackName: string): BoardJob[] {
  return (data?.jobs ?? []).flatMap((j) => {
    const id = j.id == null ? '' : String(j.id)
    if (!id || !j.title) return []
    const location = j.location?.name?.trim() || null
    if (!isUsJob(location)) return []
    const board = `https://job-boards.greenhouse.io/${slug}/jobs/${id}`
    const urls = [board, `https://boards.greenhouse.io/${slug}/jobs/${id}`, `https://boards.greenhouse.io/${slug}/jobs/${id}?gh_jid=${id}`, j.absolute_url ?? ''].filter(Boolean)
    return [{
      id,
      url: board,
      urls: [...new Set(urls)],
      posting: posting({
        title: j.title,
        employer: j.company_name || fallbackName,
        location,
        state: stateIn(location),
        description: htmlToText(decodeEntities(j.content ?? '')),
        postedAt: dateOf(j.first_published ?? j.updated_at),
        employmentType: null,
      }),
    }]
  })
}

type LeverJob = { id?: string; text?: string; hostedUrl?: string; country?: string; categories?: { location?: string; commitment?: string }; descriptionPlain?: string; additionalPlain?: string; lists?: { text?: string; content?: string }[]; createdAt?: number; salaryRange?: { min?: number; max?: number; currency?: string; interval?: string } }

export function leverJobs(slug: string, data: LeverJob[] | null, name: string): BoardJob[] {
  return (Array.isArray(data) ? data : []).flatMap((j) => {
    if (!j.id || !j.text) return []
    const location = j.categories?.location?.trim() || null
    if (!isUsJob(location, j.country)) return []
    const url = j.hostedUrl || `https://jobs.lever.co/${slug}/${j.id}`
    const lists = (j.lists ?? []).map((l) => `${l.text ?? ''}\n${htmlToText(l.content ?? '')}`).join('\n')
    const yearly = j.salaryRange && (!j.salaryRange.interval || /year|annual/i.test(j.salaryRange.interval)) && (!j.salaryRange.currency || j.salaryRange.currency === 'USD')
    return [{
      id: j.id,
      url,
      urls: [...new Set([url, `https://jobs.lever.co/${slug}/${j.id}`])],
      posting: posting({
        title: j.text,
        employer: name,
        location,
        state: stateIn(location),
        description: [j.descriptionPlain ?? '', lists, j.additionalPlain ?? ''].filter(Boolean).join('\n\n'),
        postedAt: dateOf(j.createdAt),
        employmentType: employmentOf(j.categories?.commitment),
        salaryMin: yearly ? j.salaryRange?.min ?? null : null,
        salaryMax: yearly ? j.salaryRange?.max ?? null : null,
      }),
    }]
  })
}

type AshbyJob = { id?: string; title?: string; jobUrl?: string; location?: string; isListed?: boolean; employmentType?: string; publishedAt?: string; descriptionPlain?: string; descriptionHtml?: string; address?: { postalAddress?: { addressCountry?: string; addressRegion?: string; addressLocality?: string } } }

export function ashbyJobs(slug: string, data: { jobs?: AshbyJob[] } | null, name: string): BoardJob[] {
  return (data?.jobs ?? []).flatMap((j) => {
    if (!j.id || !j.title || j.isListed === false) return []
    const a = j.address?.postalAddress
    const place = [a?.addressLocality, a?.addressRegion].filter(Boolean).join(', ')
    const location = place || j.location?.trim() || null
    if (!isUsJob(location, a?.addressCountry ?? null)) return []
    const url = j.jobUrl || `https://jobs.ashbyhq.com/${slug}/${j.id}`
    return [{
      id: j.id,
      url,
      urls: [...new Set([url, `https://jobs.ashbyhq.com/${slug}/${j.id}`])],
      posting: posting({
        title: j.title,
        employer: name,
        location,
        state: stateIn(a?.addressRegion ?? location),
        city: a?.addressLocality && stateIn(a?.addressRegion) ? a.addressLocality : null,
        description: j.descriptionPlain || htmlToText(j.descriptionHtml ?? ''),
        postedAt: dateOf(j.publishedAt),
        employmentType: employmentOf(j.employmentType),
      }),
    }]
  })
}

type SmartJob = { id?: string; name?: string; company?: { identifier?: string; name?: string }; releasedDate?: string; location?: { city?: string; region?: string; country?: string; fullLocation?: string; remote?: boolean }; typeOfEmployment?: { label?: string } }

/** SmartRecruiters' list (already filtered to the US by the request); the text comes from each job's own record. */
export function smartRecruitersJobs(data: { content?: SmartJob[] } | null): BoardJob[] {
  return (data?.content ?? []).flatMap((j) => {
    const company = j.company?.identifier
    if (!j.id || !j.name || !company) return []
    if (j.location?.country && j.location.country.toLowerCase() !== 'us') return []
    const location = [j.location?.city, j.location?.region].filter(Boolean).join(', ') || j.location?.fullLocation || null
    const url = `https://jobs.smartrecruiters.com/${company}/${j.id}`
    const lower = `https://jobs.smartrecruiters.com/${company.toLowerCase()}/${j.id}`
    return [{
      id: j.id,
      url,
      urls: [...new Set([url, lower])],
      needsDetail: true,
      posting: posting({
        title: j.name,
        employer: j.company?.name ?? company,
        location,
        state: stateIn(j.location?.region ?? location),
        city: j.location?.city && stateIn(j.location?.region) ? j.location.city : null,
        description: '',
        postedAt: dateOf(j.releasedDate),
        employmentType: employmentOf(j.typeOfEmployment?.label),
      }),
    }]
  })
}

/** A SmartRecruiters job record's text, section by section. */
export function smartRecruitersText(detail: { jobAd?: { sections?: Record<string, { title?: string; text?: string }> } } | null): string {
  const s = detail?.jobAd?.sections ?? {}
  return ['jobDescription', 'qualifications', 'additionalInformation', 'companyDescription']
    .map((k) => s[k]?.text ? `${s[k]?.title ?? ''}\n${htmlToText(s[k]!.text!)}` : '')
    .filter(Boolean)
    .join('\n\n')
}

/** The employer's name from a board page's <title> ("Notion Jobs", "Palantir Technologies"), for systems whose API gives none. */
export function nameFromTitle(html: string | null): string | null {
  const t = /<title>([^<]{1,120})<\/title>/i.exec(html ?? '')?.[1]
  if (!t) return null
  const name = decodeEntities(t).replace(/\s*[-–|]\s*(careers|jobs|job board).*$/i, '').replace(/\s+(careers|jobs)$/i, '').trim()
  return name && !/^(jobs|careers|lever|ashby|not found)$/i.test(name) ? name : null
}

/** How long until a board is read again: daily when live, weekly when it listed no US jobs, monthly when it did not answer. */
export function nextReadDelayMs(usJobs: number | null, ok: boolean): number {
  if (!ok) return 30 * 86_400_000
  return usJobs && usJobs > 0 ? 86_400_000 : 7 * 86_400_000
}

// New jobs a discovered-board run may add: at most DISCOVERED_MAX_NEW_PER_RUN, and none once the board reaches the cap the owner
// set (about 600k open jobs; raise BOARD_OPEN_JOBS_CAP once they agree). No estimate means no new rows.
export const DISCOVERED_MAX_NEW_PER_RUN = 5000
export const BOARD_OPEN_JOBS_CAP_DEFAULT = 600_000
export function newRowsAllowed(openJobs: number | null, cap: number): number {
  if (openJobs == null) return 0
  return Math.max(0, Math.min(DISCOVERED_MAX_NEW_PER_RUN, cap - openJobs))
}
