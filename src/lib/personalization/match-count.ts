import 'server-only'
import { boardHeld } from '@/lib/jobs/board-shortlist'
import { quickSource } from '@/lib/jobs/board-quick'
import { firstBoard } from '@/lib/jobs/first-board'
import { computeMatchState, type MatchProfile, type MatchState } from '@/lib/personalization/match-compute'
import { DataTimeoutError } from '@/lib/perf/timed'
import { MARKET_TOO_FEW } from '@/lib/market/market-size'

/**
 * What a run counted over: every live job ('all'), every live job filed under the member's own field in their places ('field'), or only
 * the newest of those ('sample', when there were more than the read takes). Only 'all' is a total; the other two are "at least".
 */
export type MatchScope = 'all' | 'field' | 'sample'

export interface MatchRun {
  /** Null when matching has nothing to go on. */
  state: MatchState | null
  scope: MatchScope
}

export interface MatchCount {
  matches: number
  strong: number
  /** Not counted over every job: there are at least this many. */
  atLeast: boolean
}

/** How long a page's section waits for the whole board, when the short read could not answer. */
export const SECTION_BOARD_WAIT_MS = 15_000

/**
 * The member's matching, for a page. A server that holds the board runs it over all of it. One that does not runs it over a short database
 * read (board-quick.ts, up to 2,300 rows, about 0.9 MB) by the same rules, instead of loading ~640k jobs while the member waits (19-40 s
 * in December 2026). Throws when nothing answered in time.
 *
 * `minSample`: with fewer matches than this in a 'sample', the whole board is waited for. No match at all in a short read always is:
 * "at least 0" says nothing. `countOnly`: as in computeMatchState, for a caller that reads the number of matches alone.
 */
export async function loadMatchRun(profile: MatchProfile, opts: { minSample?: number; countOnly?: boolean } = {}): Promise<MatchRun> {
  return firstBoard<MatchRun>({
    held: boardHeld(),
    full: async () => ({ state: await computeMatchState(profile, opts.countOnly ? { countOnly: true } : { live: true }), scope: 'all' }),
    quick: async () => {
      const source = quickSource({ candidate: profile, search: null, functionLabel: null, postedWithinHours: null, allDates: true, ai: false, signals: false, industry: null })
      const state = await computeMatchState(profile, { rowsFrom: source.rowsFrom })
      const scope = source.partial() ? 'sample' : 'field'
      if (state && state.counts.matches < (scope === 'sample' ? Math.max(1, opts.minSample ?? 1) : 1)) return null
      return { state, scope }
    },
    late: () => new DataTimeoutError('matchCount', SECTION_BOARD_WAIT_MS),
    waits: { full: SECTION_BOARD_WAIT_MS },
  })
}

/** How many open jobs match the member, for the market report: a small count there says "widen your search", so it is never read from a sample. */
export async function loadMatchCount(profile: MatchProfile): Promise<MatchCount | null> {
  const { state, scope } = await loadMatchRun(profile, { minSample: MARKET_TOO_FEW })
  return state && { matches: state.counts.matches, strong: state.counts.strong, atLeast: scope !== 'all' }
}
