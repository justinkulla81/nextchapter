// The NextChapter White Collar Employment Report: the list of published editions.
//
// This is the one place a new edition is registered. Adding next month is a
// single entry at the top of REPORT_EDITIONS; the hub, the sitemap, the news
// feed and /reports/latest all read from here.

/** The report's name from the October 2026 edition on. */
export const REPORT_NAME = 'NextChapter White Collar Employment Report'

/** URL-slug prefix for editions published under the current name. */
export const REPORT_SLUG_PREFIX = 'white-collar-employment-report-'

const MONTH_SLUGS = [
  'january', 'february', 'march', 'april', 'may', 'june',
  'july', 'august', 'september', 'october', 'november', 'december',
]

/**
 * The slug for a new edition, e.g. reportSlugFor(2026, 10) is
 * 'white-collar-employment-report-october-2026'. Month is 1 to 12.
 */
export function reportSlugFor(year: number, month: number): string {
  if (!Number.isInteger(year) || year < 2000 || year > 2100) throw new Error(`Invalid report year: ${year}`)
  if (!Number.isInteger(month) || month < 1 || month > 12) throw new Error(`Invalid report month: ${month}`)
  return `${REPORT_SLUG_PREFIX}${MONTH_SLUGS[month - 1]}-${year}`
}

/** The production origin, spelled out so absolute URLs (JSON-LD, OG, feeds) agree. */
export const SITE_URL = 'https://launchyournextchapter.com'

export interface ReportEdition {
  /** URL slug under /reports — also the folder name of its page. */
  slug: string
  /** Human month label, e.g. "September 2026". */
  month: string
  /** Cover headline for the edition. */
  title: string
  /** One- to two-sentence summary for cards and listings. */
  dek: string
  /** ISO date (YYYY-MM-DD) the edition was published. */
  publishedAt: string
  /** ISO date of the latest revised version, when the edition has been updated since. */
  updatedAt?: string
  /** 1200×630 share image under /public. */
  ogImage: string
  /**
   * Set while an edition ships before its month's early-warning snapshot exists (the Census CPS file for the month is published weeks
   * after the BLS jobs report). The early-warning test skips an edition with this set, and fails once the snapshot exists, so the flag is
   * removed when the section is added. The value says what the edition is waiting for.
   */
  earlyWarningPending?: string
  /** Organizations and researchers the edition cites, as keys of the social tag registry (src/lib/social/tags.ts). The announcement post tags those that have a verified handle. */
  cites?: string[]
}

// Newest first is the job of helpers below; author order here is free.
export const REPORT_EDITIONS: ReportEdition[] = [
  {
    slug: 'white-collar-employment-report-november-2026',
    month: 'November 2026',
    title: 'Hiring stalled in November, and white-collar job seekers who lose a job are taking longer to get back in',
    dek: 'Payrolls fell 6,000 in November and unemployment was 4.0%, while 28.7% of unemployed white-collar workers had been out of work six months or more in January to September, up from 23.3%. Software engineers, parents returning to work and AI in layoffs and hiring.',
    publishedAt: '2026-12-04',
    ogImage: '/reports/white-collar-employment-report-2026-11-og.png',
    earlyWarningPending: 'November CPS file (mid-December)',
  },
  {
    slug: 'white-collar-employment-report-october-2026',
    month: 'October 2026',
    title: 'Hiring improved, but more unemployed white-collar workers are in long spells',
    dek: 'October added 165,000 jobs and unemployment fell to 4.1%, but 28.5% of unemployed white-collar workers had been out of work six months or more in January to September, up from 23.2%, and 39.1% at ages 55 to 64.',
    publishedAt: '2026-11-06',
    updatedAt: '2026-11-09',
    ogImage: '/reports/white-collar-employment-report-2026-10-og.png',
  },
  {
    slug: 'white-collar-employment-report-september-2026',
    month: 'September 2026',
    title: 'Jobs are growing, and some searches are taking longer',
    dek: 'The economy added 612,000 jobs in the first nine months of 2026 and there is about one opening per unemployed person, while long searches among managers and professionals were about a third more common than a year earlier. The monthly read on how people are working, being hired and changing jobs, with what public programs and technology are adding.',
    publishedAt: '2026-10-05',
    updatedAt: '2026-10-13',
    ogImage: '/reports/white-collar-employment-report-2026-09-og.png',
  },
]

/** Editions newest-first by publish date. */
export function reportsNewestFirst(): ReportEdition[] {
  return [...REPORT_EDITIONS].sort((a, b) => b.publishedAt.localeCompare(a.publishedAt))
}

/** The most recent edition, or null if none are registered yet. */
export function latestReport(): ReportEdition | null {
  return reportsNewestFirst()[0] ?? null
}

/** The canonical path for an edition, e.g. /reports/white-collar-employment-report-september-2026. */
export function reportPath(edition: ReportEdition): string {
  return `/reports/${edition.slug}`
}
