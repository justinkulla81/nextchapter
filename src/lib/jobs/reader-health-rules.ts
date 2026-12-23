// Job reader health (2026-12-21): the pure part. A job source is keyed by its url host, plus the board slug on hosts that many
// employers share (boards.greenhouse.io/<slug>). The same key is computed in SQL (READER_KEY_SQL) for the daily count and here for
// the feeds' read outcomes, so the two meet on one row. No database access here.

/** Hosts that carry many employers' boards; the first path segment is the employer's board. */
export const SHARED_BOARD_HOSTS = [
  'boards.greenhouse.io',
  'job-boards.greenhouse.io',
  'jobs.lever.co',
  'jobs.eu.lever.co',
  'jobs.ashbyhq.com',
  'jobs.smartrecruiters.com',
  'apply.workable.com',
  'jobs.jobvite.com',
  'ats.rippling.com',
] as const

const SHARED = new Set<string>(SHARED_BOARD_HOSTS)

/** The source key of a job url or a board's url prefix. Mirrors READER_KEY_SQL exactly (split_part is 1-based). */
export function readerKey(url: string): string {
  const parts = url.split('/')
  const host = (parts[2] ?? '').toLowerCase()
  return SHARED.has(host) ? `${host}/${(parts[3] ?? '').toLowerCase()}` : host
}

/** The same key in SQL, over a column named url. */
export const READER_KEY_SQL = `CASE WHEN lower(split_part(url, '/', 3)) IN (${SHARED_BOARD_HOSTS.map((h) => `'${h}'`).join(', ')})
  THEN lower(split_part(url, '/', 3)) || '/' || lower(split_part(url, '/', 4)) ELSE lower(split_part(url, '/', 3)) END`

/** challenge (a Cloudflare bot check) | http-403 | http-<status> | error (no answer: a timeout or a refused connection). */
export type ReaderFailure = string

export function failureKind(status: number, cfMitigated: string | null): ReaderFailure | null {
  if (cfMitigated && /challenge/i.test(cfMitigated)) return 'challenge'
  if (status === 0) return 'error'
  if (status >= 200 && status < 400) return null
  return `http-${status}`
}

/** A bot challenge or a 403: the site is turning our servers away. We never try to get around it; it is flagged at once. */
export const isBlocked = (kind: string | null | undefined) => kind === 'challenge' || kind === 'http-403'

// The latest answer each host gave in this process: the feeds' fetch helpers note it, and the feed reads it when a board's list
// fails, to say why. One entry per host read (a few thousand at most).
const lastAnswer = new Map<string, ReaderFailure | 'ok'>()

export function noteAnswer(url: string, status: number, cfMitigated: string | null = null): void {
  const host = (url.split('/')[2] ?? '').toLowerCase()
  if (host) lastAnswer.set(host, failureKind(status, cfMitigated) ?? 'ok')
}

/** Why the host's last request failed, or null when it answered (a list stopped by the time budget is not a failure). */
export function lastFailureFor(url: string): ReaderFailure | null {
  const a = lastAnswer.get((url.split('/')[2] ?? '').toLowerCase())
  return a && a !== 'ok' ? a : null
}

export const FAIL_STREAK_FLAG = 3
export const DROP_MIN_JOBS = 10
/**
 * A reader is flagged as turned away or failing only when it has had no good read for this long. Workday challenges come and go
 * (2026-12-23: Cadence was turned away at 08:03 and read fine at 11:03); one bad read an hour ago is not a broken reader.
 */
export const STUCK_HOURS = 24

export type FlagKind = 'blocked' | 'failing' | 'drop'

export interface ReaderState {
  failStreak: number
  lastFailure: string | null
  lastFailedLast: boolean
  /** The reader's last good read; null when it has never read its list (owner, 2026-12-23: never-working readers are not shown). */
  lastOkAt?: Date | null
  /** Default: now. */
  at?: Date
}

/**
 * What a source is flagged for, worst first: turned away, failing three reads in a row, or more than half its jobs gone in a week.
 * Only a reader that worked and then stopped is flagged (owner, 2026-12-23): turned away or failing needs a good read once, or 10+
 * jobs held a week ago, and no good read for STUCK_HOURS. A fall by half needs 10+ jobs a week ago, so that reader worked.
 */
export function flagFor(before: number | null, now: number, state: ReaderState | null): FlagKind | null {
  const worked = !!state?.lastOkAt || (before != null && before >= DROP_MIN_JOBS)
  const at = (state?.at ?? new Date()).getTime()
  const stuck = !state?.lastOkAt || at - state.lastOkAt.getTime() >= STUCK_HOURS * 3_600_000
  if (state && worked && stuck) {
    if (state.lastFailedLast && isBlocked(state.lastFailure) && state.failStreak >= 2) return 'blocked'
    if (state.failStreak >= FAIL_STREAK_FLAG) return 'failing'
  }
  if (before != null && before >= DROP_MIN_JOBS && now * 2 < before) return 'drop'
  return null
}

export const FLAG_LABEL: Record<FlagKind, string> = {
  blocked: 'Turned away',
  failing: 'Failing',
  drop: 'Jobs fell by half',
}

export const FLAG_ORDER: Record<FlagKind, number> = { blocked: 0, failing: 1, drop: 2 }

/** The daily count is taken on the first watchdog tick at or after this UTC hour. */
export const SNAPSHOT_HOUR_UTC = 11
