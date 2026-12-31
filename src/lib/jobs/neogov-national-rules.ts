import type { SitemapJob } from '@/lib/jobs/gov-feed-core'
import { isRelevantTitle } from '@/lib/jobs/gov-titles'
import { screenImportedJob } from '@/lib/jobs/import-screen'
import { NEOGOV_JOB_PREFIX } from '@/lib/jobs/regional-ats-core'

// The rules of the national NEOGOV feed on the GitHub relay (neogov-national-relay.ts): which jobs of the sitemap a day's run
// looks at, which job pages it asks the runner for, and which of our rows it confirms, reopens or closes. No database access.

/** The relay board id of the national sitemap. */
export const NATIONAL_RELAY_ID = 'national'
/** A sitemap with fewer jobs than this, or one that did not end, is treated as broken: nothing is confirmed, closed or fetched. */
export const NATIONAL_MIN_JOBS = 20_000
/** Job pages asked for per daily run (newest first); the rest of the day's share waits for its next turn a week later. */
export const NATIONAL_MAX_FETCH = 700
/** Job pages filed per POST (the runner batches them so each body stays well under Vercel's 4.5 MB). */
export const NATIONAL_FILE_BATCH = 50
/** A job page fetched and not kept, or a job a metro or agency relay board listed, is not fetched again for this long. */
export const NATIONAL_SKIP_DAYS = 30
/** Days the work is spread over: each job is looked at, and each of our rows confirmed, once a week. */
export const NATIONAL_DAYS = 7

const KEY = /^(\d+-\d+)\/([^\s?#<>"/]*)$/

/** The sitemap's jobs from the keys the runner sends (`<id>/<slug>`, e.g. `5571539-0/director`); anything else is dropped. */
export function sitemapJobsFromKeys(keys: unknown): SitemapJob[] {
  if (!Array.isArray(keys)) return []
  const out = new Map<string, SitemapJob>()
  for (const k of keys) {
    const m = typeof k === 'string' ? KEY.exec(k) : null
    if (m) out.set(m[1], { id: m[1], url: `${NEOGOV_JOB_PREFIX}${k}`, title: m[2].replace(/-/g, ' ') })
  }
  return [...out.values()]
}

/** A NEOGOV job's number: `5571539` of `/jobs/5571539-0/…` or `/careers/louisvilleky/jobs/5571539/…`. Null for anything else. */
export function neogovJobNumber(urlOrId: string): number | null {
  const m = /(?:^|\/jobs\/)(\d+)(?:-\d+)?(?:\/|$)/.exec(urlOrId)
  return m ? Number(m[1]) : null
}

/** The weekday (0-6) a job belongs to: its number modulo 7. Null when the url names no job number. */
export function nationalShard(urlOrId: string): number | null {
  const n = neogovJobNumber(urlOrId)
  return n === null ? null : n % NATIONAL_DAYS
}

/**
 * Whether a sitemap read is whole: the document ended (`</urlset>`, the runner checks) and lists at least NATIONAL_MIN_JOBS jobs.
 * The sitemap carries no total, so this stands in for the place search's "complete only at the site's own total".
 */
export const sitemapComplete = (jobs: SitemapJob[], closed: boolean) => closed && jobs.length >= NATIONAL_MIN_JOBS

/**
 * The day's jobs worth a job page: in the day's share, a professional or management title (the feed's title screen) that also
 * passes the board's US and seniority screen on the title alone. Newest (highest number) first.
 */
export function nationalCandidates(jobs: SitemapJob[], day: number): SitemapJob[] {
  return jobs
    .filter((j) => nationalShard(j.id) === day && isRelevantTitle(j.title) && screenImportedJob(j.title, 'United States').keep)
    .sort((a, b) => (neogovJobNumber(b.id) ?? 0) - (neogovJobNumber(a.id) ?? 0))
}

/**
 * The job pages to ask for: candidates we do not hold under any source (open or closed), that no relay board owns or recently
 * turned down (FeedSkip), and whose job number is not one we hold under an agency page (`/careers/<agency>/jobs/<n>`: the
 * same job under another address, e.g. Louisville Metro Government's), up to `max`.
 */
export function pickFetch(candidates: SitemapJob[], held: Set<string>, skipped: Set<string>, agencyNumbers: Set<number>, max = NATIONAL_MAX_FETCH): string[] {
  const out: string[] = []
  for (const j of candidates) {
    if (out.length >= max) break
    if (held.has(j.url) || skipped.has(j.url)) continue
    const n = neogovJobNumber(j.id)
    if (n !== null && agencyNumbers.has(n)) continue
    out.push(j.url)
  }
  return out
}

export interface OwnRow { id: string; url: string; archivedAt: Date | null; closeReason: string | null }

/**
 * What a whole sitemap does to this feed's own rows (never another source's):
 *   - open and listed, in the day's share: confirmed (each row once a week, which keeps it inside its 30-day expiry);
 *   - closed only for age ('expired', not re-confirmed while the feed could not reach the site) and listed, in the day's share:
 *     reopened;
 *   - open and no longer listed, any day: closed. When that would close more than a quarter of the open rows (and over 300), the
 *     sitemap is taken as wrong and nothing is closed.
 */
export function sweepOwnRows(rows: OwnRow[], listed: Set<string>, day: number): { confirm: string[]; revive: string[]; archive: string[]; archiveHeld: boolean } {
  const open = rows.filter((r) => !r.archivedAt)
  const confirm = open.filter((r) => listed.has(r.url) && nationalShard(r.url) === day).map((r) => r.id)
  const revive = rows.filter((r) => r.archivedAt && r.closeReason === 'expired' && listed.has(r.url) && nationalShard(r.url) === day).map((r) => r.id)
  const gone = open.filter((r) => !listed.has(r.url)).map((r) => r.id)
  const archiveHeld = gone.length > 300 && gone.length > open.length / 4
  return { confirm, revive, archive: archiveHeld ? [] : gone, archiveHeld }
}
