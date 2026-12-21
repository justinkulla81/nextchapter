// Public job pages (/jobs/[id]) and their Google for Jobs structured data. Pure — no
// I/O — so the allowlist and the JSON-LD rules are unit-tested
// (src/test/public-job-page.test.ts). The database side is public-job-page-server.ts.
//
// ── Which jobs get a public page (an allowlist: every rule must pass) ─────────
//   status approved, not archived, no closeReason, not past expiresAt
//   verified live (lastVerifiedAt) within the last 14 days (PUBLIC_JOB_VERIFIED_DAYS)
//   a description of at least 200 characters
//   disclosure OPEN (company named) and distribution OPEN (shown to every member —
//     TARGETED goes only to fit-matched members, EXCLUDED to nobody)
//   no institution or organization scope (Higher Ed / Growth internal roles)
//   source on PUBLIC_JOB_SOURCES — never 'candidate_check' (a member's private
//     job-fit check) or 'candidate_referral'
//   not an internship (type or title) — internships have their own list (/jobs/internships, docs/internship-journey.md)
//   in the US: locationCountry 'US', or no country but a US state
//   not a ghost job by the member board's rule (ghost-risk.ts): closed and came back
//     fewer than 2 times, and first seen within 90 days unless it is a direct
//     employer listing that never closed before; never admin-confirmed as a ghost
// Anything else is a 404 (notFound()), so Google drops a page once its job closes.
//
// The sitemap query (public-job-page-server.ts PUBLIC_JOB_STATIC_SQL + the time
// rules) and the partial index behind it
// (prisma/manual/2026-10-22-public-job-pages.sql) express the same rules in SQL.
// Change all three together.

import { isFractionalJob } from '@/lib/jobs/work-type'
import { isEmployerAtsUrl } from '@/lib/jobs/employer-ats'

export const PUBLIC_JOB_SOURCES = ['ats_feed', 'admin', 'employer', 'recruiter'] as const
/**
 * How recently the crawl must have confirmed a job open for it to keep a page. The crawl re-checks a job every 4 to 16 days
 * (2026-10-30: 349k of 652k live jobs verified within 7 days, 617k within 14), so 7 days hid about 300k open jobs behind a 404.
 */
export const PUBLIC_JOB_VERIFIED_DAYS = 14
/**
 * How long a job on the employer's own career system keeps its page for visitors after the crawl last confirmed it open. Search engines
 * still get only the PUBLIC_JOB_VERIFIED_DAYS set (sitemap, Google markup, index): between the two the page shows the job and Apply with a
 * "last confirmed" note, noindex and with no job markup. Owner decision, 2026-11-07.
 */
export const PUBLIC_JOB_VIEW_DAYS = 30
export const PUBLIC_JOB_MIN_DESCRIPTION = 200
/**
 * A job page is offered to search engines only when it holds the real posting text, not a ~280-character snippet from an
 * aggregator feed (about 40% of live jobs on 2026-10-26; Google had crawled them and indexed none). In bytes, so the
 * sitemap SQL (octet_length) and the page agree. Lengths of live jobs split cleanly: under 1,000 is snippet or excerpt,
 * almost none between 1,000 and 1,500, and about 60% are 1,500 or more.
 */
export const PUBLIC_JOB_MIN_INDEX_DESCRIPTION = 1500
export const PUBLIC_JOB_GHOST_AGE_DAYS = 90
/** validThrough when the posting has no expiry of its own: last verified + this. The same as the days the page lives, so the date never promises a page that is gone. */
export const PUBLIC_JOB_VALID_DAYS = PUBLIC_JOB_VERIFIED_DAYS
/** Job sitemap files (src/app/jobs/sitemap.ts), by (hashtext(id) & 15). */
export const PUBLIC_JOB_SITEMAP_SHARDS = 16

/**
 * How many of the job sitemap files, counted from 0, are offered to search engines. JOB_SITEMAP_SHARDS_LIVE of 0 pauses job discovery
 * through sitemaps (the files answer with no URLs and the sitemap index leaves them out) so Google's small crawl allowance goes to the
 * other pages; 4 offers files 0 to 3, and so on up to all 16. Unset means all. It changes only what we announce: job pages stay up,
 * and jobs Google already has are not removed.
 */
export function liveJobSitemapShards(env: Record<string, string | undefined> = process.env): number {
  const raw = (env.JOB_SITEMAP_SHARDS_LIVE ?? '').trim()
  if (!/^\d+$/.test(raw)) return PUBLIC_JOB_SITEMAP_SHARDS
  return Math.min(PUBLIC_JOB_SITEMAP_SHARDS, Number(raw))
}

/**
 * True while the daily job pings are paused: the IndexNow run for job pages (indexnow-jobs) and the Google Indexing API run
 * (google-indexing-jobs) send nothing, so Bing's and Google's crawl effort goes to the lists, tools and layoff pages. Job pages stay up; closed
 * jobs are simply not announced while this is on. Paused 2026-11-04, resumed 2026-11-05 on the owner's instruction. The pings now cover only
 * jobs on the employer's own career system (PUBLIC_JOB_SEARCH_SQL), and a job already sent that is no longer one is reported as removed.
 */
export const JOB_SEARCH_PINGS_PAUSED = false

const INTERNSHIP_TYPES = new Set(['internship', 'co_op', 'coop'])
// Same words as the SQL rule: \m(intern|interns|internships?|student trainee)\M
const INTERN_TITLE = /\b(intern|interns|internships?|student trainee)\b/i
const DAY_MS = 86_400_000

export interface PublicJobRow {
  id: string
  title: string
  companyName: string
  location: string | null
  description: string | null
  /** Set by a list read that checked the text's length in the database instead of reading it (withDescriptionStubs); wins over `description`. */
  hasMinDescription?: boolean
  url: string
  status: string
  archivedAt: Date | null
  closeReason: string | null
  expiresAt: Date | null
  lastVerifiedAt: Date | null
  createdAt: Date
  postedAt: Date | null
  disclosure: string
  distribution: string
  institutionScopeId: string | null
  orgScopeId: string | null
  source: string
  employmentType: string | null
  locationCountry: string | null
  locationState: string | null
  locationCity: string | null
  workArrangement: string | null
  reopenCount: number | null
  repostCount: number | null
  directListing: boolean
  /** Crawler source class ('employer', 'aggregator', 'venture', ...); optional so older callers and fixtures still fit. */
  sourceCategory?: string | null
  salaryMin: number | null
  salaryMax: number | null
  salaryCurrency: string | null
  payPeriod: string | null
  /** Posting signals and the no-experience phrase (entry-filters.ts); optional so older callers and fixtures still fit. */
  postingSignals?: string[]
  noExperiencePhrase?: string | null
  trainingPhrase?: string | null
  externalJobId: string | null
  requisitionId: string | null
  company: { website: string | null } | null
}

/** True when the page has the posting's own text, enough to stand on its own in search (see PUBLIC_JOB_MIN_INDEX_DESCRIPTION). */
/**
 * Source categories whose jobs are offered to search engines although they are not an employer's own system: search and staffing firms,
 * the interim and fractional source (owner, 2026-11-13: staffing firms and recruiters are fine when the jobs are real, and fractional work
 * is offered too), and venture, PE, association, accelerator and women-board listings (owner, 2026-11-13: everything but the aggregators).
 * The 1,500-byte text and 14-day confirmation rules still apply to all of them. Aggregators ('aggregator': Jooble, Careerjet and the like)
 * and the generic 'board' and unlabeled rows stay out. To take a category back out, remove it here: the sitemap, the page's robots tag and
 * the search pushes all follow.
 */
export const OFFERED_SOURCE_CATEGORIES = ['search_firm', 'interim', 'venture', 'pe', 'association', 'accelerator', 'women_board'] as const

/**
 * On the employer's own career system: the crawler's directListing flag, an 'employer' source (its own site, though not always flagged:
 * jobs.apple.com, google.com careers), or a link on an employer applicant tracking system such as Greenhouse, Lever or Ashby (a
 * venture board's feed that links to the company's own Greenhouse board; owner decision 2026-11-13, employer-ats.ts). An aggregator's row
 * is never direct, whatever its link.
 */
export function isDirectJob(job: Pick<PublicJobRow, 'directListing' | 'sourceCategory'> & { url?: string | null }): boolean {
  if (job.directListing || job.sourceCategory === 'employer') return true
  if ((OFFERED_SOURCE_CATEGORIES as readonly (string | null | undefined)[]).includes(job.sourceCategory)) return true
  return job.sourceCategory !== 'aggregator' && isEmployerAtsUrl(job.url)
}

export function isIndexableJob(job: Pick<PublicJobRow, 'description' | 'directListing' | 'sourceCategory'> & { url?: string | null }): boolean {
  // Owner decision, 2026-11-04: search engines get only jobs listed on the employer's own career system (isDirectJob).
  // A job whose apply link is an aggregator's (Jooble and the like) keeps its page for members but is noindex, left out of
  // the sitemap and told to Google/Bing as removed. Same rule as PUBLIC_JOB_SEARCH_SQL in public-job-page-server.ts.
  if (!isDirectJob(job)) return false
  return new TextEncoder().encode(job.description ?? '').length >= PUBLIC_JOB_MIN_INDEX_DESCRIPTION
}

/**
 * The job page's robots index tag. A job on the employer's own career system that Google already shows in search (an impression in the
 * last 28 days, src/lib/seo/shown-in-search.ts) keeps its index tag even when its text is under PUBLIC_JOB_MIN_INDEX_DESCRIPTION: the
 * text bar is for pages Google has not taken up, not for ones it ranks (owner approval, 2026-11-13). The aggregator rule and the
 * 14-day confirmation rule still apply.
 */
export function jobPageIndexable(
  job: Pick<PublicJobRow, 'description' | 'directListing' | 'sourceCategory' | 'lastVerifiedAt'> & { url?: string | null },
  shownInSearch: boolean,
  nowMs: number = Date.now(),
): boolean {
  if (isStaleVerified(job.lastVerifiedAt, nowMs)) return false
  return isIndexableJob(job) || (shownInSearch && isDirectJob(job))
}

/**
 * True when the crawl last confirmed the job open more than PUBLIC_JOB_VERIFIED_DAYS ago. A job with no verification date at all
 * (employer-posted, never crawled) is not stale. Lists use this to stop showing a job whose own page would 404 (isPublicJob).
 */
export function isStaleVerified(lastVerifiedAt: Date | null, nowMs: number): boolean {
  return !!lastVerifiedAt && nowMs - lastVerifiedAt.getTime() > PUBLIC_JOB_VERIFIED_DAYS * DAY_MS
}

/** A job whose last confirmation is past the days search engines get (it may still be shown, see isViewableJob). */
export const isStaleJob = (job: Pick<PublicJobRow, 'lastVerifiedAt'>): boolean => isStaleVerified(job.lastVerifiedAt, Date.now())

/** The allowlist above. `confirmedGhost`: an admin confirmed member ghost flags on it. */
export function isPublicJob(job: PublicJobRow, nowMs: number, confirmedGhost = false, verifiedDays = PUBLIC_JOB_VERIFIED_DAYS): boolean {
  if (job.status !== 'approved' || job.archivedAt || job.closeReason) return false
  if (job.expiresAt && job.expiresAt.getTime() <= nowMs) return false
  if (!job.lastVerifiedAt || nowMs - job.lastVerifiedAt.getTime() > verifiedDays * DAY_MS) return false
  if (!(job.hasMinDescription ?? (job.description?.length ?? 0) >= PUBLIC_JOB_MIN_DESCRIPTION)) return false
  if (job.disclosure !== 'OPEN' || job.distribution !== 'OPEN') return false
  if (job.institutionScopeId || job.orgScopeId) return false
  if (!(PUBLIC_JOB_SOURCES as readonly string[]).includes(job.source)) return false
  if (job.employmentType && INTERNSHIP_TYPES.has(job.employmentType)) return false
  if (INTERN_TITLE.test(job.title)) return false
  if (!(job.locationCountry === 'US' || (job.locationCountry === null && job.locationState))) return false
  const reopen = job.reopenCount ?? 0
  const repost = job.repostCount ?? 0
  if (reopen >= 2 || repost >= 2) return false
  if (nowMs - job.createdAt.getTime() > PUBLIC_JOB_GHOST_AGE_DAYS * DAY_MS && !(job.directListing && reopen === 0 && repost === 0)) return false
  if (confirmedGhost) return false
  return true
}

/** Whether the page shows the job to a visitor: isPublicJob, but a job on the employer's own career system stays up to PUBLIC_JOB_VIEW_DAYS since its last confirmation. */
export function isViewableJob(job: PublicJobRow, nowMs: number, confirmedGhost = false): boolean {
  return isPublicJob(job, nowMs, confirmedGhost, isDirectJob(job) ? PUBLIC_JOB_VIEW_DAYS : PUBLIC_JOB_VERIFIED_DAYS)
}

export function isRemoteJob(job: Pick<PublicJobRow, 'workArrangement' | 'location'>): boolean {
  return job.workArrangement === 'remote' || /\bremote\b/i.test(job.location ?? '')
}

/** "San Francisco, CA", "Remote (US)", or the source's own text. */
export function placeLabel(job: Pick<PublicJobRow, 'workArrangement' | 'location' | 'locationCity' | 'locationState'>): string | null {
  const place = job.locationCity && job.locationState ? `${job.locationCity}, ${job.locationState}` : job.location || job.locationState
  if (isRemoteJob(job)) return place && !/\bremote\b/i.test(place) && place !== 'United States' ? `Remote · ${place}` : 'Remote (US)'
  return place ?? null
}

const PERIOD_LABEL: Record<string, string> = { year: 'a year', month: 'a month', week: 'a week', day: 'a day', hour: 'an hour' }

/** "$180k–$220k a year", "$45–$60 an hour". Null when the pay or its unit is unknown. */
export function payLabel(min: number | null, max: number | null, period: string | null): string | null {
  if (!min && !max) return null
  const yearly = period === 'year' || (!period && (min ?? max ?? 0) >= 20000)
  const fmt = (n: number) => (n >= 10000 ? `$${Math.round(n / 1000)}k` : `$${n.toLocaleString('en-US')}`)
  const range = min && max && min !== max ? `${fmt(min)}–${fmt(max)}` : min ? (max ? fmt(min) : `From ${fmt(min)}`) : `Up to ${fmt(max!)}`
  const unit = period ? PERIOD_LABEL[period] : yearly ? 'a year' : null
  return unit ? `${range} ${unit}` : range
}

/** The description split into paragraphs for display (it is stored as plain text). */
export function descriptionParagraphs(text: string | null): string[] {
  return (text ?? '')
    .replace(/\r\n?/g, '\n')
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean)
}

const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

export function descriptionHtml(text: string | null): string {
  return descriptionParagraphs(text)
    .map((p) => `<p>${escapeHtml(p).replace(/\n/g, '<br>')}</p>`)
    .join('')
}

// Google's employmentType enum. Only types that map exactly; interim, advisory and board are left out rather than guessed.
// A fractional role is part-time by definition, so it is sent as PART_TIME (isFractionalJob; its title already says "Fractional").
const EMPLOYMENT_TYPE: Record<string, string> = {
  full_time: 'FULL_TIME',
  part_time: 'PART_TIME',
  contract: 'CONTRACTOR',
  temporary: 'TEMPORARY',
  per_diem: 'PER_DIEM',
}

const UNIT_TEXT: Record<string, string> = { year: 'YEAR', month: 'MONTH', week: 'WEEK', day: 'DAY', hour: 'HOUR' }

/** When the employer posted it; never a future date (a source clock a day ahead would fail Google's check). */
export function datePostedOf(job: Pick<PublicJobRow, 'postedAt' | 'createdAt'>): Date {
  const d = job.postedAt ?? job.createdAt
  return d.getTime() > Date.now() ? job.createdAt : d
}

/** The earlier of the posting's own expiry and the day our page stops (last verified + PUBLIC_JOB_VALID_DAYS). */
export function validThroughOf(job: Pick<PublicJobRow, 'expiresAt' | 'lastVerifiedAt'>): Date | null {
  const pageEnds = job.lastVerifiedAt ? new Date(job.lastVerifiedAt.getTime() + PUBLIC_JOB_VALID_DAYS * DAY_MS) : null
  if (job.expiresAt && pageEnds) return job.expiresAt < pageEnds ? job.expiresAt : pageEnds
  return job.expiresAt ?? pageEnds
}

/**
 * Pay Google may show: only what the source stated, with a unit, in a believable range. A range stored backwards is put right;
 * a figure that cannot be a real wage for its unit (a yearly "$12", an hourly "$900") is left out rather than shown wrong.
 */
export function plausiblePay(job: Pick<PublicJobRow, 'salaryMin' | 'salaryMax' | 'payPeriod'>): { min: number | null; max: number | null; unit: string } | null {
  const unit = job.payPeriod ? UNIT_TEXT[job.payPeriod] : undefined
  if (!unit) return null
  let min = job.salaryMin || null
  let max = job.salaryMax || null
  if (min && max && min > max) [min, max] = [max, min]
  const top = max ?? min
  if (!top) return null
  const BOUNDS: Record<string, [number, number]> = { YEAR: [15_000, 5_000_000], MONTH: [1_000, 400_000], WEEK: [250, 100_000], DAY: [50, 20_000], HOUR: [7, 500] }
  const [lo, hi] = BOUNDS[unit]
  if (top < lo || top > hi || (min && min < lo)) return null
  return { min, max, unit }
}

/** The fields Google's Jobs experience requires, absent from a JobPosting object. Empty means it qualifies. */
export function missingRequiredJobFields(ld: Record<string, unknown>): string[] {
  const missing: string[] = []
  const has = (k: string) => ld[k] !== undefined && ld[k] !== null && ld[k] !== ''
  for (const k of ['title', 'description', 'datePosted', 'validThrough', 'hiringOrganization', 'identifier', 'directApply']) if (!has(k)) missing.push(k)
  const org = ld.hiringOrganization as { name?: string } | undefined
  if (has('hiringOrganization') && !org?.name) missing.push('hiringOrganization.name')
  if (!has('jobLocation') && !has('applicantLocationRequirements')) missing.push('jobLocation|applicantLocationRequirements')
  if (has('jobLocationType') && !has('applicantLocationRequirements')) missing.push('applicantLocationRequirements')
  const posted = Date.parse(String(ld.datePosted))
  const through = Date.parse(String(ld.validThrough))
  if (has('datePosted') && Number.isNaN(posted)) missing.push('datePosted(valid)')
  if (has('validThrough') && (Number.isNaN(through) || (!Number.isNaN(posted) && through <= posted))) missing.push('validThrough(after datePosted)')
  return missing
}

/**
 * schema.org JobPosting for Google for Jobs
 * (https://developers.google.com/search/docs/appearance/structured-data/job-posting).
 * Only values we hold: a field we don't know is left out, never guessed.
 */
export function jobPostingJsonLd(job: PublicJobRow): Record<string, unknown> {
  const remote = isRemoteJob(job)
  const validThrough = validThroughOf(job)
  const website = job.company?.website && /^https?:\/\//i.test(job.company.website) ? job.company.website : null
  const identifierValue = job.requisitionId || job.externalJobId

  const data: Record<string, unknown> = {
    '@context': 'https://schema.org/',
    '@type': 'JobPosting',
    title: job.title,
    description: descriptionHtml(job.description),
    datePosted: datePostedOf(job).toISOString(),
    ...(validThrough ? { validThrough: validThrough.toISOString() } : {}),
    hiringOrganization: {
      '@type': 'Organization',
      name: job.companyName,
      ...(website ? { sameAs: website } : {}),
    },
    identifier: {
      '@type': 'PropertyValue',
      name: identifierValue ? job.companyName : 'NextChapter',
      value: identifierValue || job.id,
    },
    directApply: false,
  }

  if (remote) {
    data.jobLocationType = 'TELECOMMUTE'
    data.applicantLocationRequirements =
      job.locationCountry === null && job.locationState
        ? { '@type': 'State', name: job.locationState }
        : { '@type': 'Country', name: 'USA' }
  } else {
    data.jobLocation = {
      '@type': 'Place',
      address: {
        '@type': 'PostalAddress',
        ...(job.locationCity ? { addressLocality: job.locationCity } : {}),
        ...(job.locationState ? { addressRegion: job.locationState } : {}),
        addressCountry: 'US',
      },
    }
  }

  const pay = plausiblePay(job)
  if (pay) {
    const value: Record<string, unknown> = { '@type': 'QuantitativeValue', unitText: pay.unit }
    if (pay.min && pay.max && pay.min !== pay.max) {
      value.minValue = pay.min
      value.maxValue = pay.max
    } else {
      value.value = pay.min || pay.max
    }
    data.baseSalary = { '@type': 'MonetaryAmount', currency: job.salaryCurrency || 'USD', value }
  }

  const type = isFractionalJob(job) ? 'PART_TIME' : job.employmentType ? EMPLOYMENT_TYPE[job.employmentType] : undefined
  if (type) data.employmentType = type

  return data
}


/**
 * A company name with any stray markup removed. One feed delivered "ShipMonk</em" for 32 live jobs (2026-11-03), and the name goes
 * into the page title, the heading and the JobPosting data Google reads. The stored name is left as it is; the page cleans it.
 */
export function cleanCompanyText(name: string): string {
  return name.replace(/<\/?[a-z][^>]*>?/gi, '').replace(/[<>]/g, '').replace(/\s+/g, ' ').trim()
}
