import 'server-only'
import { boardHeld } from '@/lib/jobs/board-shortlist'
import { quickSource } from '@/lib/jobs/board-quick'
import { firstBoard } from '@/lib/jobs/first-board'
import { computeMatchState, type MatchProfile } from '@/lib/personalization/match-compute'
import { DataTimeoutError } from '@/lib/perf/timed'
import { MARKET_TOO_FEW } from '@/lib/market/market-size'

export interface MatchCount {
  matches: number
  strong: number
  /** Counted over the jobs filed under the member's own field in their places, not every job: there are at least this many. */
  atLeast: boolean
}

/** How long a page's section waits for the whole board, when the short read could not answer. */
export const SECTION_BOARD_WAIT_MS = 15_000

/**
 * How many open jobs match the member, for a page. A server that holds the board counts over all of it. One that does not counts over a
 * short database read (board-quick.ts, up to 2,300 rows, about 0.9 MB) by the same rules, instead of loading ~640k jobs while the member
 * waits (19-40 s in December 2026). Null when matching has nothing to go on. Throws when nothing answered in time.
 */
export async function loadMatchCount(profile: MatchProfile): Promise<MatchCount | null> {
  const { count } = await firstBoard<{ count: MatchCount | null }>({
    held: boardHeld(),
    full: async () => {
      const state = await computeMatchState(profile, { live: true })
      return { count: state && { matches: state.counts.matches, strong: state.counts.strong, atLeast: false } }
    },
    quick: async () => {
      const source = quickSource({ candidate: profile, search: null, functionLabel: null, postedWithinHours: null, allDates: true, ai: false, signals: false, industry: null })
      const state = await computeMatchState(profile, { rowsFrom: source.rowsFrom })
      if (!state) return { count: null }
      // A small count is only worth telling (it says "widen your search") when every job in their field and places was read.
      if (source.partial() && state.counts.matches < MARKET_TOO_FEW) return null
      return { count: { matches: state.counts.matches, strong: state.counts.strong, atLeast: true } }
    },
    late: () => new DataTimeoutError('matchCount', SECTION_BOARD_WAIT_MS),
    waits: { full: SECTION_BOARD_WAIT_MS },
  })
  return count
}
