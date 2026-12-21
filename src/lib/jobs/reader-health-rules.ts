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

export type FlagKind = 'blocked' | 'failing' | 'drop'

export interface ReaderState { failStreak: number; lastFailure: string | null; lastFailedLast: boolean }

/** What a source is flagged for, worst first: turned away, failing three reads in a row, or more than half its jobs gone in a week. */
export function flagFor(before: number | null, now: number, state: ReaderState | null): FlagKind | null {
  if (state?.lastFailedLast && isBlocked(state.lastFailure)) return 'blocked'
  if (state && state.failStreak >= FAIL_STREAK_FLAG) return 'failing'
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
