import 'server-only'
import { boardHeld, levelOnlyFilter } from '@/lib/jobs/board-shortlist'
import { quickSource, type QuickRows } from '@/lib/jobs/board-quick'
import { firstBoard } from '@/lib/jobs/first-board'
import { computeMatchState, memberLevelWhere, type MatchProfile, type MatchState, type MatchTiming, type RowsFrom } from '@/lib/personalization/match-compute'
import type { MatchScope } from '@/lib/personalization/match-count'
import type { SnapshotPreference } from '@/lib/personalization/match-inputs'
import { DataTimeoutError } from '@/lib/perf/timed'

/** The short read's limit: the member is shown an error at 20 s (app/dashboard/retune-actions.ts). */
const QUICK_WAIT_MS = 12_000

export interface MatchPair {
  /** Null when matching has nothing to go on. */
  after: MatchState | null
  /** Null when there is no past profile, or it can't be compared with `after` on the same jobs. */
  before: MatchState | null
  /** What both were counted over (match-count.ts). Anything but 'all' makes every count "at least". */
  scope: MatchScope
}

export interface PairTimings {
  after: MatchTiming
  before: MatchTiming
  /** When the past run ended, from the start of the pair. */
  beforeMs: number | null
}

/**
 * The member's matching now, and as it was before their last change, over the same jobs. A server that holds the board runs both over all
 * of it. One that does not runs both over the jobs a short database read finds for either profile (board-quick.ts, up to 2,300 rows each,
 * about 0.9 MB each), instead of loading ~640k jobs while the member waits (21-31 s in December 2026). `timings` is filled in for the
 * run that answered. Throws when nothing answered in time.
 */
export async function loadMatchPair(
  profile: MatchProfile,
  past: { profile: MatchProfile; dismiss: SnapshotPreference[] } | null,
  opts: { deadlineAt: number; timings: PairTimings }
): Promise<MatchPair> {
  const started = Date.now()
  const both = async (timings: PairTimings, sources: { after?: RowsFrom; before?: RowsFrom } = {}) => {
    const [after, before] = await Promise.all([
      computeMatchState(profile, { live: true, timing: timings.after, deadlineAt: opts.deadlineAt, rowsFrom: sources.after }),
      past &&
        computeMatchState(past.profile, { dismiss: past.dismiss, timing: timings.before, deadlineAt: opts.deadlineAt, rowsFrom: sources.before }).finally(() => {
          timings.beforeMs = Date.now() - started
        }),
    ])
    return { after, before }
  }

  const fullTimings: PairTimings = { after: opts.timings.after, before: opts.timings.before, beforeMs: null }
  const answer = await firstBoard<MatchPair & { timings: PairTimings }>({
    held: boardHeld(),
    full: async () => ({ ...(await both(fullTimings)), scope: 'all', timings: fullTimings }),
    quick: async () => {
      const read = async (p: MatchProfile) => {
        const source = quickSource({ candidate: p, search: null, functionLabel: null, postedWithinHours: null, allDates: true, ai: false, signals: false, industry: null })
        const got = await source.rowsFrom(memberLevelWhere(p))
        return { ...got, partial: source.partial() }
      }
      const reads = await Promise.all([read(profile), ...(past ? [read(past.profile)] : [])])
      const jobs = mergeJobs(reads)
      const loadMs = Date.now() - started
      const timings: PairTimings = { after: { loadMs, rows: jobs.rows.length }, before: { loadMs, rows: jobs.rows.length }, beforeMs: null }
      // Each profile sees the jobs in its own level window, as it does on the board.
      const from: RowsFrom = async (levelWhere) => {
        const inLevel = levelOnlyFilter(levelWhere)
        return { rows: inLevel ? jobs.rows.filter(inLevel) : jobs.rows, occupations: jobs.occupations }
      }
      const { after, before } = await both(timings, { after: from, before: from })
      // "At least 0" says nothing: the whole board is worth the wait.
      if (after && after.counts.matches === 0) return null
      const whole = reads.every((r) => !r.partial)
      // Two different reads that each stopped at their limit say nothing about the change: they hold about as many jobs whatever it was.
      const comparable = !!before && before.counts.matches > 0 && (whole || sameJobs(reads[0].rows, reads[1].rows))
      return { after, before: comparable ? before : null, scope: whole ? 'field' : 'sample', timings }
    },
    late: () => new DataTimeoutError('matchPair', QUICK_WAIT_MS),
    waits: { quick: QUICK_WAIT_MS, full: Math.max(1, opts.deadlineAt - started) },
  })
  Object.assign(opts.timings, answer.timings)
  return { after: answer.after, before: answer.before, scope: answer.scope }
}

function sameJobs(a: readonly { id: string }[], b: readonly { id: string }[]): boolean {
  if (a.length !== b.length) return false
  const ids = new Set(a.map((r) => r.id))
  return b.every((r) => ids.has(r.id))
}

/** The jobs of every read, once each, in id order as the board is. */
function mergeJobs(reads: readonly QuickRows[]): QuickRows {
  if (reads.length === 1) return reads[0]
  const rows = new Map(reads.flatMap((r) => r.rows).map((r) => [r.id, r]))
  const occ = reads.map((r) => r.occupations)
  return {
    rows: [...rows.values()].sort((a, b) => (a.id < b.id ? -1 : 1)),
    occupations: {
      socs: new Map(occ.flatMap((o) => [...o.socs])),
      subs: new Map(occ.flatMap((o) => [...o.subs])),
      industries: new Map(occ.flatMap((o) => [...o.industries])),
      skills: new Map(occ.flatMap((o) => [...o.skills])),
      skillIds: new Map(occ.flatMap((o) => [...o.skillIds])),
    },
  }
}
