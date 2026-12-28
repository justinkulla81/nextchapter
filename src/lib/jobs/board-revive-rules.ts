// Board revive: the pure half (no database, no network). The job is src/lib/jobs/board-revive.ts.
import { BOARD_URL_PATTERNS } from '@/lib/jobs/board-reverify-rules'

/** Close reasons that say "not re-read in time", not "the employer closed it": the only rows the job reopens. */
export const BOARD_REVIVE_REASONS = ['expired', 'aged_out'] as const
/** Rows archived longer ago than this are left closed: a job still listed after two months is rare and its text is likely stale. */
export const BOARD_REVIVE_WITHIN_DAYS = 60
export const BOARD_REVIVE_ROWS = 8000
/** From the start of the run to the last board request, leaving the route's 300 s room for the writes (as board-reverify). */
export const BOARD_REVIVE_BUDGET_MS = 200_000

/** Employer and title, as one key: one open row per job. */
export function reviveKey(companyName: string | null | undefined, title: string | null | undefined): string {
  const norm = (s: string | null | undefined) => (s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
  return `${norm(companyName)}|${norm(title)}`
}

/**
 * The WHERE of the partial index prisma/manual/2026-12-21-board-revive-index.sql, word for word: a parameter in its place would keep
 * the planner from using the index (it cannot prove a $1 array implies the index's literal one).
 */
export const BOARD_REVIVE_PREDICATE_SQL =
  `"closeReason" IN (${BOARD_REVIVE_REASONS.map((r) => `'${r}'`).join(', ')}) AND source = 'ats_feed'
    AND url LIKE ANY (ARRAY[${BOARD_URL_PATTERNS.map((p) => `'${p}'`).join(', ')}])`
