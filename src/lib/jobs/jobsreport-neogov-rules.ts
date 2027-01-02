import type { SitemapJob } from '@/lib/jobs/gov-feed-core'
import { isRelevantTitle } from '@/lib/jobs/gov-titles'
import { nationalShard } from '@/lib/jobs/neogov-national-rules'

// The rules of the jobs report's NEOGOV reader (jobsreport_posting, geo 'us-neogov') on the GitHub relay, since 2027-01-02. It is
// the report's frame, not the board's: every white-collar title at every level (the feed's title screen only, no seniority floor,
// entry level included), as the weekly Vercel cron (jobsreport-neogov) and scripts/jobsreport/neogov_national.py did. No database.

export const REPORT_GEO = 'us-neogov'
export const REPORT_SOURCE = 'neogov-national'
/** Job pages the report asks the runner for per daily run, on top of the board's (newest first); the rest wait a week. */
export const REPORT_MAX_FETCH = 700
/** A row missing from this many whole sitemaps in a row is closed. */
export const REPORT_CLOSE_AFTER = 2

/** The report row id of a sitemap job (`5571539-0` → `us-neogov:neogov-national:5571539-0`). */
export const reportPid = (jobId: string) => `${REPORT_GEO}:${REPORT_SOURCE}:${jobId}`

const JOB_URL = /^https:\/\/www\.governmentjobs\.com\/jobs\/(\d+-\d+)\/([^\s?#<>"/]*)$/

/** A job page's sitemap id and title slug (as words), or null when the url is not a governmentjobs.com job page. */
export function reportJobFromUrl(url: string): { id: string; title: string } | null {
  const m = JOB_URL.exec(url)
  return m ? { id: m[1], title: m[2].replace(/-/g, ' ') } : null
}

export interface ReportOpenRow { posting_id: string; missed_runs: number | null }

/**
 * What a whole sitemap does to the report's open rows: listed and relevant rows are seen (the day's share, plus any row that had
 * missed a read, so a miss never outlives a listing); a row not listed (or whose title no longer passes) counts a miss, unless
 * this is a second read the same day (`countMisses` false), and closes at REPORT_CLOSE_AFTER misses in a row.
 */
export function reportSweep(open: ReportOpenRow[], listed: Set<string>, day: number, countMisses = true): {
  seen: string[]
  missed: string[]
  closing: string[]
} {
  const seen: string[] = []
  const missed: string[] = []
  const closing: string[] = []
  for (const r of open) {
    if (listed.has(r.posting_id)) {
      if ((r.missed_runs ?? 0) > 0 || nationalShard(r.posting_id.split(':').pop() ?? '') === day) seen.push(r.posting_id)
    } else if (countMisses) {
      missed.push(r.posting_id)
      if ((r.missed_runs ?? 0) + 1 >= REPORT_CLOSE_AFTER) closing.push(r.posting_id)
    }
  }
  return { seen, missed, closing }
}

/**
 * The job pages the report wants from the day's share: relevant titles it does not hold open (a closed row listed again is read
 * again and reopened), newest first, leaving out those the board already asked for (the runner fetches those once for both), at
 * most `max`.
 */
export function reportFetch(jobs: SitemapJob[], day: number, open: Set<string>, boardFetch: Set<string>, max = REPORT_MAX_FETCH): string[] {
  return jobs
    .filter((j) => nationalShard(j.id) === day && isRelevantTitle(j.title) && !open.has(reportPid(j.id)) && !boardFetch.has(j.url))
    .sort((a, b) => Number(b.id.split('-')[0]) - Number(a.id.split('-')[0]))
    .slice(0, max)
    .map((j) => j.url)
}
