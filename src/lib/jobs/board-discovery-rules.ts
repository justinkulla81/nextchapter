// Rules for employer discovery (2026-12-20): finding employers' job boards in Common Crawl's public index, and reading the boards'
// public job APIs into postings. Kept apart from the cron and the feed so they can be tested without the network or the database.
import { decodeEntities, htmlToText, type FeedPosting } from '@/lib/jobs/gov-feed-core'
import { classifyLocation } from '@/lib/jobs/us-location'
import { US_STATES } from '@/lib/constants/us-states'

export { CC_COLLINFO, CC_DATA, DISCOVERY, blocksForPrefix, keysInBlock, parseClusterLine } from '@/lib/jobs/common-crawl-index'
export type { BoardSystem, IndexBlock } from '@/lib/jobs/common-crawl-index'
import type { BoardSystem } from '@/lib/jobs/common-crawl-index'

/** The systems the discovered-board feed reads itself. Workday boards are found and checked, then read by the Workday feeds. */
export const FEED_SYSTEMS: readonly BoardSystem[] = ['greenhouse', 'lever', 'ashby', 'smartrecruiters', 'recruitee', 'bamboohr', 'breezy', 'teamtailor', 'rippling', 'paylocity', 'dayforce']

// ---- Reading a board ----------------------------------------------------------------------------------------------------------

/** One job as the board lists it, in the board's own terms. */
export interface BoardJob {
  id: string
  /** The address a new row is stored under. */
  url: string
  /** Every address the same job can already be held under (the crawler stores the employer's own page or the board's). */
  urls: string[]
  posting: FeedPosting
  /** Lists without the job's text (SmartRecruiters, BambooHR, Breezy, Rippling, Paylocity): the feed reads it from the job's own record. */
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
  return zipState(location)
}

/** Whether the board's job is in the US: a US location, or a remote job the board files under the US. */
export function isUsJob(location: string | null, country?: string | null): boolean {
  // Ashby spells it several ways ("USA", "United States", "United States of America"; Veeda AI's US job, 2026-12-29).
  if (country) return /^(us|usa|u\.s\.(a\.)?|united states( of america)?)$/i.test(country.trim())
  // A street address ends with a state code and ZIP ("6990 Jurupa Ave, Riverside, CA 92504"; Magnolia Heating, 2026-12-30).
  if (zipState(location)) return true
  return classifyLocation(location) === 'us'
}

/** The state of a place that ends with a state code and a ZIP ("Riverside, CA 92504", "Riverside CA 92504-1234"), or null. */
function zipState(location: string | null | undefined): string | null {
  const m = /(?:^|[\s,])([A-Z]{2})\s+\d{5}(?:-\d{4})?\s*$/.exec(location ?? '')
  return m && STATE_CODES.has(m[1]) ? m[1] : null
}

export function dateOf(v: unknown): Date | null {
  if (v == null || v === '') return null
  const d = typeof v === 'number' ? new Date(v) : new Date(String(v))
  return Number.isNaN(d.getTime()) ? null : d
}

export function employmentOf(s: string | null | undefined): string | null {
  if (!s) return null
  if (/part/i.test(s)) return 'part_time'
  if (/intern/i.test(s)) return 'internship'
  if (/contract|temp/i.test(s)) return 'contract'
  if (/full|permanent|regular/i.test(s)) return 'full_time'
  return null
}

export function posting(p: Omit<FeedPosting, 'salaryMin' | 'salaryMax'> & Partial<Pick<FeedPosting, 'salaryMin' | 'salaryMax'>>): FeedPosting {
  return { salaryMin: null, salaryMax: null, ...p, title: p.title.replace(/\s+/g, ' ').trim(), employer: p.employer.trim() }
}

type GreenhouseJob = { id?: number | string; title?: string; absolute_url?: string; location?: { name?: string }; offices?: { name?: string; location?: string | null }[]; content?: string; first_published?: string; updated_at?: string; company_name?: string }

/** A place field that holds only a work style ("Hybrid", "In-Office", "Distributed; Hybrid"), not a place. */
const WORK_STYLE = String.raw`(?:hybrid|in[- ]?office|on[- ]?site|distributed|flexible|remote)`
const WORK_STYLE_ONLY = new RegExp(`^${WORK_STYLE}(?:\\s*[;,/&]\\s*${WORK_STYLE})*$`, 'i')

export function greenhouseJobs(slug: string, data: { jobs?: GreenhouseJob[] } | null, fallbackName: string): BoardJob[] {
  return (data?.jobs ?? []).flatMap((j) => {
    const id = j.id == null ? '' : String(j.id)
    if (!id || !j.title) return []
    let location = j.location?.name?.trim() || null
    if (!isUsJob(location)) {
      // A remote job often names its country only in its offices (location "Remote", office "United States of America"; Storyblok's
      // US sales jobs, 2026-12-29). Kept as a US remote job; a job placed in a city abroad is not, whatever its offices.
      // A job with no location at all takes its US office's place.
      const usOffice = (j.offices ?? []).map((o) => o.location?.trim() || o.name?.trim() || '').find((o) => o && isUsJob(o))
      if (!usOffice) return []
      const countryOnly = /^(united states|usa|us)( of america)?$/i.test(usOffice)
      if (!location) location = countryOnly ? 'United States' : usOffice
      else if (/^(remote|anywhere|work from home|wfh)\b/i.test(location)) location = 'Remote, United States'
      // A work style in the place's field ("Hybrid", "In-Office", "Distributed; Hybrid": 531 of Cloudflare's 534 jobs, 2026-12-30)
      // names no place: the job takes its US office's (Austin, TX). A distributed job with only a country office is remote.
      else if (WORK_STYLE_ONLY.test(location)) location = !countryOnly ? usOffice : /distributed|remote/i.test(location) ? 'Remote, United States' : 'United States'
      else return []
      if (!isUsJob(location)) location = 'Remote, United States'
    }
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
// ---- Systems added 2026-12-21 ---------------------------------------------------------------------------------------------------

type RecruiteeOffer = {
  id?: number; title?: string; company_name?: string; careers_url?: string; country_code?: string; city?: string; state_code?: string
  location?: string; remote?: boolean; description?: string; requirements?: string; published_at?: string; employment_type_code?: string
  status?: string; salary?: { min?: string | number | null; max?: string | number | null; period?: string | null; currency?: string | null }
}

/** Recruitee: one list with the text (/api/offers/). */
export function recruiteeJobs(slug: string, data: { offers?: RecruiteeOffer[] } | null): BoardJob[] {
  return (data?.offers ?? []).flatMap((o) => {
    if (!o.id || !o.title || !o.careers_url || (o.status && o.status !== 'published')) return []
    if ((o.country_code ?? '').toUpperCase() !== 'US') return []
    const location = o.location?.trim() || [o.city, o.state_code].filter(Boolean).join(', ') || null
    const yearly = o.salary?.period === 'year' && (!o.salary.currency || o.salary.currency === 'USD')
    const num = (v: unknown) => (v == null || v === '' || Number.isNaN(Number(v)) ? null : Number(v))
    return [{
      id: String(o.id),
      url: o.careers_url,
      urls: [o.careers_url],
      posting: posting({
        title: o.title,
        employer: o.company_name?.trim() || slug,
        location,
        state: o.state_code && STATE_CODES.has(o.state_code.toUpperCase()) ? o.state_code.toUpperCase() : stateIn(location),
        city: o.city?.trim() || null,
        description: [htmlToText(o.description ?? ''), htmlToText(o.requirements ?? '')].filter(Boolean).join('\n\n'),
        postedAt: dateOf(o.published_at?.replace(' UTC', 'Z').replace(' ', 'T')),
        employmentType: employmentOf(o.employment_type_code?.replace(/_/g, ' ')),
        salaryMin: yearly ? num(o.salary?.min) : null,
        salaryMax: yearly ? num(o.salary?.max) : null,
      }),
    }]
  })
}

type BambooJob = {
  id?: string | number; jobOpeningName?: string; employmentStatusLabel?: string | null; isRemote?: boolean | null
  location?: { city?: string | null; state?: string | null } | null; atsLocation?: { country?: string | null; state?: string | null; city?: string | null } | null
}

/** BambooHR: the list (/careers/list) names the job and its town; the text is on /careers/<id>/detail. No employer name: the feed reads it. */
export function bambooJobs(slug: string, data: { result?: BambooJob[] } | null, name: string): BoardJob[] {
  return (data?.result ?? []).flatMap((j) => {
    if (j.id == null || !j.jobOpeningName) return []
    const city = j.location?.city ?? j.atsLocation?.city ?? null
    const region = j.location?.state ?? j.atsLocation?.state ?? null
    const country = j.atsLocation?.country ?? null
    const location = [city, region].filter(Boolean).join(', ') || null
    const state = stateIn(location)
    if (country ? !/^(us|usa|united states)$/i.test(country) : !state) return []
    const url = `https://${slug}.bamboohr.com/careers/${j.id}`
    return [{
      id: String(j.id),
      url,
      urls: [url],
      needsDetail: true,
      posting: posting({ title: j.jobOpeningName, employer: name, location, state, city, description: '', postedAt: null, employmentType: employmentOf(j.employmentStatusLabel) }),
    }]
  })
}

/** BambooHR's /careers/<id>/detail: the job's text and posting date. */
export function bambooDetail(d: { result?: { jobOpening?: { description?: string; datePosted?: string } } } | null): { text: string; postedAt: Date | null } {
  const o = d?.result?.jobOpening
  return { text: htmlToText(o?.description ?? ''), postedAt: dateOf(o?.datePosted) }
}

type BreezyPlace = { country?: { id?: string; name?: string }; city?: string; state?: { id?: string; name?: string }; name?: string; is_remote?: boolean }
type BreezyJob = { id?: string; name?: string; url?: string; published_date?: string; type?: { name?: string }; location?: BreezyPlace; locations?: BreezyPlace[]; company?: { name?: string } }

/** Breezy: the list (/json) names the job and its place; the text is in the job page's JobPosting block. */
export function breezyJobs(data: BreezyJob[] | null): BoardJob[] {
  return (Array.isArray(data) ? data : []).flatMap((j) => {
    if (!j.id || !j.name || !j.url) return []
    const places = [j.location, ...(j.locations ?? [])].filter(Boolean) as BreezyPlace[]
    const us = places.find((p) => (p.country?.id ?? '').toUpperCase() === 'US')
    if (!us) return []
    const location = us.name?.trim() || [us.city, us.state?.id].filter(Boolean).join(', ') || 'United States'
    return [{
      id: j.id,
      url: j.url,
      urls: [j.url],
      needsDetail: true,
      posting: posting({
        title: j.name, employer: j.company?.name?.trim() || '', location, state: us.state?.id && STATE_CODES.has(us.state.id.toUpperCase()) ? us.state.id.toUpperCase() : stateIn(location),
        description: '', postedAt: dateOf(j.published_date), employmentType: employmentOf(j.type?.name),
      }),
    }]
  })
}

/** Teamtailor: the board's RSS feed (/jobs.rss) holds each job with its text and places. The employer is the channel's title. */
export function teamtailorJobs(xml: string | null): { employer: string | null; jobs: BoardJob[] } {
  const tag = (s: string, name: string) => {
    const m = new RegExp(`<${name}>([\\s\\S]*?)</${name}>`).exec(s)
    return m ? decodeEntities(m[1].replace(/^<!\[CDATA\[|\]\]>$/g, '')).trim() : ''
  }
  const channel = (xml ?? '').split('<item>')[0]
  const employer = tag(channel, 'title').replace(/\s*[-–|]\s*(careers|jobs).*$/i, '').replace(/\s+(careers|jobs)$/i, '').trim() || null
  const jobs: BoardJob[] = []
  for (const m of (xml ?? '').matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const it = m[1]
    const link = tag(it, 'link')
    const title = tag(it, 'title')
    const id = /\/jobs\/(\d+)/.exec(link)?.[1]
    if (!id || !title) continue
    const places = [...it.matchAll(/<tt:location>([\s\S]*?)<\/tt:location>/g)].map((x) => ({ city: tag(x[1], 'tt:city'), country: tag(x[1], 'tt:country') }))
    const us = places.find((p) => /^(us|usa|united states)$/i.test(p.country))
    const remote = /<remoteStatus>fully<\/remoteStatus>/.test(it)
    if (!us) continue
    // Some boards put the country in the city field too (Tilt Collective, 2026-12-29).
    const city = us.city && !/^(us|usa|united states)( of america)?$/i.test(us.city) ? us.city : ''
    const location = city ? `${city}, United States` : remote ? 'Remote, United States' : 'United States'
    jobs.push({
      id,
      url: link,
      urls: [link],
      posting: posting({ title, employer: employer ?? '', location, state: null, city: city || null, description: htmlToText(tag(it, 'description')), postedAt: dateOf(tag(it, 'pubDate')), employmentType: null }),
    })
  }
  return { employer, jobs }
}

type RipplingJob = { uuid?: string; name?: string; url?: string; workLocation?: { label?: string } | null }

/**
 * Rippling: the list names the job and its place; the text is on the job's own record. No employer name: the feed reads it from the
 * job's record (`ripplingCompanyName`). A job open in several places is listed once per place under the same uuid: it is one job, at its
 * first US place.
 */
export function ripplingJobs(slug: string, data: RipplingJob[] | null, name: string): BoardJob[] {
  const seen = new Set<string>()
  return (Array.isArray(data) ? data : []).flatMap((j) => {
    if (!j.uuid || !j.name || seen.has(j.uuid)) return []
    const location = j.workLocation?.label?.trim() || null
    if (!isUsJob(location)) return []
    seen.add(j.uuid)
    const url = j.url || `https://ats.rippling.com/${slug}/jobs/${j.uuid}`
    return [{
      id: j.uuid,
      url,
      urls: [...new Set([url, `https://ats.rippling.com/${slug}/jobs/${j.uuid}`])],
      needsDetail: true,
      posting: posting({ title: j.name, employer: name, location, state: stateIn(location), description: '', postedAt: null, employmentType: null }),
    }]
  })
}

/** The employer's name on a Rippling job's own record. The board page is behind a Cloudflare challenge, so its <title> cannot be read. */
export function ripplingCompanyName(d: { companyName?: string | null } | null): string | null {
  return d?.companyName?.trim() || null
}

/** A Rippling job's own record: its text, posting date and kind of work. */
export function ripplingDetail(d: { description?: { company?: string; role?: string }; createdOn?: string; employmentType?: { id?: string; label?: string } } | null): { text: string; postedAt: Date | null; employmentType: string | null } {
  return {
    text: [htmlToText(d?.description?.role ?? ''), htmlToText(d?.description?.company ?? '')].filter(Boolean).join('\n\n'),
    postedAt: dateOf(d?.createdOn),
    employmentType: employmentOf(d?.employmentType?.id ?? d?.employmentType?.label),
  }
}

type PaylocityJob = {
  JobId?: number; JobTitle?: string; LocationName?: string | null; PublishedDate?: string; IsInternal?: boolean; IsRemote?: boolean
  JobLocation?: { Name?: string | null; Metro?: string | null; City?: string | null; State?: string | null; Country?: string | null } | null
}

/**
 * Paylocity: the company's job page (/Recruiting/Jobs/All/<id>) holds its jobs as `pageData`; the text is on each job's page. Many
 * jobs leave JobLocation.State empty and name the place only in LocationName ("Branchburg, NJ"), the location's Name or Metro
 * ("Boston, MA") or the title ("Partner Success Director - Massachusetts"): the state is read from those in that order.
 */
export function paylocityJobs(html: string | null): { employer: string | null; jobs: BoardJob[]; total: number } {
  const m = /pageData\s*=\s*(\{[\s\S]*?\});\s*\n/.exec(html ?? '')
  let data: { Jobs?: PaylocityJob[] } = {}
  try { data = m ? JSON.parse(m[1]) : {} } catch { data = {} }
  const title = /<title>\s*([^<]{1,160}?)\s*<\/title>/i.exec(html ?? '')?.[1]
  const employer = title ? decodeEntities(title).replace(/\s*-\s*Job Opportunities\s*$/i, '').trim() || null : null
  const all = data.Jobs ?? []
  const jobs = all.flatMap((j) => {
    if (!j.JobId || !j.JobTitle || j.IsInternal) return []
    const loc = j.JobLocation ?? {}
    if (loc.Country && !/^(us|usa|united states)$/i.test(loc.Country)) return []
    const named = [j.LocationName, loc.Name, loc.Metro].map((x) => x?.trim() || null)
    const fromText = named.find((x) => stateIn(x))
    const state = loc.State && STATE_CODES.has(loc.State.toUpperCase()) ? loc.State.toUpperCase() : stateIn(fromText) ?? stateIn(j.JobTitle)
    // The country alone says US when the place does not ("Remote Worker - N/A", "Various Locations", "Indianapolis, Raleigh" or blank,
    // Country "USA", no state): 51 boards of US employers read empty on 2026-12-31 (LucidHealth, JLG Architects, Midwest Laboratories).
    const usCountry = !!loc.Country && /^(us|usa|united states)$/i.test(loc.Country)
    const remote = !!j.IsRemote || named.some((x) => !!x && /\bremote\b/i.test(x))
    if (!state && !remote && !usCountry) return []
    const city = state ? loc.City?.trim() || (fromText ? fromText.split(',')[0].trim() : null) : null
    const location = [city, state].filter(Boolean).join(', ') || (remote ? 'Remote, United States' : 'United States')
    const url = `https://recruiting.paylocity.com/Recruiting/Jobs/Details/${j.JobId}`
    return [{
      id: String(j.JobId),
      url,
      urls: [url],
      needsDetail: true,
      posting: posting({ title: j.JobTitle, employer: employer ?? '', location, state, city, description: '', postedAt: dateOf(j.PublishedDate), employmentType: null }),
    }]
  })
  return { employer, jobs, total: all.length }
}

/** A Dayforce board's employer as filed, unless it is a job system's name. Dayforce's own careers board (mydayforce/alljobs) is the
 * one board whose employer is a job system: its page gives no client name, and "Dayforce" would otherwise be refused (2026-12-30). */
export function dayforceKnownName(ns: string, filed: string | null): string | null {
  if (ns.toLowerCase() === 'mydayforce') return 'Dayforce'
  return isJobSystemName(filed) ? null : filed
}

type DayforceJob = {
  jobPostingId?: number | string; jobTitle?: string; jobDescription?: string; postingStartTimestampUTC?: string; hasVirtualLocation?: boolean
  postingLocations?: { formattedAddress?: string; isoCountryCode?: string; stateCode?: string; cityName?: string }[]
}

/**
 * Dayforce: one page of the board's job search (/api/geo/<namespace>/jobposting/search, 25 jobs a page, each with its text). A job
 * is kept when one of its places is in the US, or it is virtual with no place abroad. Its address is the board's own job page.
 */
export function dayforceJobs(key: string, data: { jobPostings?: DayforceJob[] } | null, employer: string): BoardJob[] {
  const [ns, board] = key.split('/')
  return (data?.jobPostings ?? []).flatMap((j) => {
    const id = j.jobPostingId == null ? '' : String(j.jobPostingId)
    if (!id || !j.jobTitle) return []
    const places = j.postingLocations ?? []
    const us = places.find((p) => /^us$/i.test(p.isoCountryCode ?? '') || (!p.isoCountryCode && isUsJob(p.formattedAddress ?? null)))
    if (!us && !(j.hasVirtualLocation && !places.some((p) => p.isoCountryCode && !/^us$/i.test(p.isoCountryCode)))) return []
    const state = us ? (us.stateCode && STATE_CODES.has(us.stateCode.toUpperCase()) ? us.stateCode.toUpperCase() : stateIn(us.formattedAddress)) : null
    const city = us?.cityName?.trim() || (us?.formattedAddress ? us.formattedAddress.split(',')[0].trim() : null)
    const location = us ? [city, state].filter(Boolean).join(', ') || us.formattedAddress || null : 'Remote, United States'
    const url = `https://jobs.dayforcehcm.com/en-US/${ns}/${board}/jobs/${id}`
    return [{
      id,
      url,
      urls: [url, url.replace(`/${ns}/${board}/`, `/${ns}/${board.toUpperCase()}/`)],
      posting: posting({ title: j.jobTitle, employer, location, state, city: us ? city : null, description: htmlToText(j.jobDescription ?? ''), postedAt: dateOf(j.postingStartTimestampUTC), employmentType: null }),
    }]
  })
}

export function smartRecruitersText(detail: { jobAd?: { sections?: Record<string, { title?: string; text?: string }> } } | null): string {
  const s = detail?.jobAd?.sections ?? {}
  return ['jobDescription', 'qualifications', 'additionalInformation', 'companyDescription']
    .map((k) => s[k]?.text ? `${s[k]?.title ?? ''}\n${htmlToText(s[k]!.text!)}` : '')
    .filter(Boolean)
    .join('\n\n')
}

/** The employer's name from a board page's <title> ("Notion Jobs", "Palantir Technologies"), for systems whose API gives none. */
/** A job system's own name ("BambooHR"), which a board's page title can carry instead of the employer's. */
export function isJobSystemName(name: string | null | undefined): boolean {
  return /^(bamboo\s?hr|greenhouse|lever|ashby|smart\s?recruiters|recruitee|breezy(\s?hr)?|teamtailor|rippling|paylocity|dayforce)$/i.test((name ?? '').trim())
}

/** The employer on BambooHR's /careers/company-info. Its careers page is titled "BambooHR" for every customer. */
export function bambooCompanyName(d: { result?: { name?: string | null } | null } | null): string | null {
  const name = d?.result?.name?.replace(/\s+/g, ' ').trim()
  return name && !/^our company$/i.test(name) && !isJobSystemName(name) ? name : null
}

export function nameFromTitle(html: string | null): string | null {
  const t = /<title>([^<]{1,120})<\/title>/i.exec(html ?? '')?.[1]
  if (!t) return null
  const name = decodeEntities(t).replace(/\s*[-–|]\s*(careers|jobs|job board).*$/i, '').replace(/\s+(careers|jobs)$/i, '').trim()
  return name && !isJobSystemName(name) && !/^(jobs|careers|not found)$/i.test(name) ? name : null
}

/** A bot challenge, not a rate limit: Cloudflare marks the answer it sends instead of the page with cf-mitigated: challenge. */
export function isBotChallenge(status: number, cfMitigated: string | null): boolean {
  return (status === 429 || status === 403 || status === 503) && /challenge/i.test(cfMitigated ?? '')
}

type WorkdayFacet = { descriptor?: string; count?: number; values?: WorkdayFacet[] }

export type WorkdayCheck = { ok: boolean; rateLimited: boolean; blocked?: boolean; jobs: number; us: number | null; firstPath: string | null }

/**
 * What a Workday site's one-job list request says (POST /wday/cxs/<tenant>/<site>/jobs, limit 1): live with how many jobs (and US
 * jobs, from the location facets), a bot challenge, a rate limit, or gone. Shared by the app's checker and the GitHub relay.
 */
export function readWorkdayCheck(status: number, cfMitigated: string | null, body: unknown): WorkdayCheck {
  if (isBotChallenge(status, cfMitigated)) return { ok: false, rateLimited: false, blocked: true, jobs: 0, us: null, firstPath: null }
  // Workday answers 429 (or 503) to too many requests from one address: that says nothing about the site, so it is checked again later.
  if (status === 429 || status === 503) return { ok: false, rateLimited: true, jobs: 0, us: null, firstPath: null }
  const d = body as { total?: number; facets?: WorkdayFacet[]; jobPostings?: { externalPath?: string }[] } | null
  if (status < 200 || status >= 300 || !d || typeof d !== 'object') return { ok: false, rateLimited: false, jobs: 0, us: null, firstPath: null }
  const counts: number[] = []
  const walk = (vs: WorkdayFacet[] | undefined) => { for (const v of vs ?? []) { if (/^united states/i.test(v.descriptor ?? '')) counts.push(v.count ?? 0); walk(v.values) } }
  for (const f of d.facets ?? []) walk(f.values)
  return { ok: true, rateLimited: false, jobs: d.total ?? 0, us: counts.length ? Math.max(...counts) : null, firstPath: d.jobPostings?.[0]?.externalPath ?? null }
}

/**
 * The discovered-board feed's two lanes: worker 0 takes the paced systems' boards first, then helps with the rest; every other worker
 * takes only boards of systems that are not paced, so none of them waits on a paced host's slots.
 */
export function boardLanes<T extends { system: string }>(boards: readonly T[], paced: readonly string[]): (worker: number) => T | undefined {
  // One lane per paced system (worker i reads paced[i], then helps with the rest), so two paced hosts never wait on each other.
  const pacedQueues = paced.map((system) => boards.filter((b) => b.system === system))
  const otherQueue = boards.filter((b) => !paced.includes(b.system))
  return (worker) => (worker < pacedQueues.length ? pacedQueues[worker].shift() ?? otherQueue.shift() : otherQueue.shift())
}

/** The addresses an Ashby board's jobs are held under: our lowercased key, and the board as its job links spell it (jobs.ashbyhq.com/PostHog/...). */
export function ashbyBoardPrefixes(key: string, jobs: { jobUrl?: string }[] | undefined): string[] {
  const slug = (jobs ?? []).map((j) => /^https:\/\/jobs\.ashbyhq\.com\/([^/?#]+)\//.exec(j.jobUrl ?? '')?.[1]).find(Boolean)
  return [...new Set([`https://jobs.ashbyhq.com/${key}/`, ...(slug ? [`https://jobs.ashbyhq.com/${slug}/`] : [])])]
}

/** The most common non-empty name, or null. */
export function mostCommonName(names: (string | null | undefined)[]): string | null {
  const tally = new Map<string, number>()
  for (const n of names) if (n && n.trim()) tally.set(n.trim(), (tally.get(n.trim()) ?? 0) + 1)
  return [...tally.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null
}

/** How long until a board is read again: daily when live, weekly when it listed no US jobs, monthly when it did not answer. */
/** A read that got no answer (0: timeout or network error), a server error or a refusal (401, 403, 408...): the board may be fine,
 * so it is not filed dead. Only "not found" (404, 410) and a bad request (400) say the board is gone. On 2026-12-30, from 13:00 UTC,
 * two in three Recruitee boards read were filed dead (533 in six hours, TransPerfect's 181 US jobs and CHG's 82 among them) though
 * they answered 200 when checked, so the answer production got was not a 404 board. */
export function isPassingFailure(status: number): boolean {
  return status === 0 || status >= 500 || (status > 400 && status !== 404 && status !== 410)
}
export const PASSING_FAILURE_RETRY_MS = 86_400_000

/** A failed read's verdict: retried tomorrow, or filed dead. A board that listed US jobs on its last read is not filed dead on one
 * "not found": it is read again the next day, and filed dead only if it still is not there. */
export function failedReadVerdict(transient: boolean, lastUsJobs: number | null, failures: number): 'retry' | 'dead' {
  if (transient) return 'retry'
  return (lastUsJobs ?? 0) > 0 && failures === 0 ? 'retry' : 'dead'
}

export function nextReadDelayMs(usJobs: number | null, ok: boolean): number {
  if (!ok) return 30 * 86_400_000
  // A board with US jobs every two days (owner, 2026-12-30): daily re-reads of ~9,000 live boards took the feed's whole budget.
  return usJobs && usJobs > 0 ? 2 * 86_400_000 : 7 * 86_400_000
}

// New jobs a discovered-board run may add: at most DISCOVERED_MAX_NEW_PER_RUN, and none once the board reaches the cap the owner
// set (about 600k open jobs; raise BOARD_OPEN_JOBS_CAP once they agree). No estimate means no new rows.
export const DISCOVERED_MAX_NEW_PER_RUN = 5000
export const BOARD_OPEN_JOBS_CAP_DEFAULT = 600_000
export function newRowsAllowed(openJobs: number | null, cap: number): number {
  if (openJobs == null) return 0
  return Math.max(0, Math.min(DISCOVERED_MAX_NEW_PER_RUN, cap - openJobs))
}
