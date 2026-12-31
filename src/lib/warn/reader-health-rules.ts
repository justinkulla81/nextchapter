/** A state's layoff list is broken when it has not been read without an error for this long (every state is read daily). */
export const STATE_READ_LATE_DAYS = 4
/** ...or quiet when it reads but the state has filed nothing new for this long and for six times its usual gap. */
export const STATE_QUIET_DAYS = 35
const QUIET_GAPS = 6

/**
 * States we know cannot be read automatically: their sites refuse automated requests, and we never get around a block. Nevada and
 * Minnesota are copied by hand (sources.ts FILE_STATES); Mississippi began answering 403 on 2026-12-15, and Missouri a bot check on 2026-12-10.
 */
export const NOT_READ_AUTOMATICALLY: ReadonlySet<string> = new Set(['NV', 'MN', 'MS', 'MO'])

export interface StateRead {
  state: string
  lastOkAt: Date | null
  lastError: string | null
  /** When its newest filing was first stored, and how many it filed in the last year. */
  lastNewAt: Date | null
  filedInYear: number
}

export interface BrokenState { state: string; why: string }

const days = (from: Date, now: Date) => Math.floor((now.getTime() - from.getTime()) / 86_400_000)

/** The states whose layoff filings have stopped reaching us, and why we think so. */
export function brokenStates(reads: StateRead[], now: Date): BrokenState[] {
  const out: BrokenState[] = []
  for (const r of reads) {
    if (NOT_READ_AUTOMATICALLY.has(r.state)) continue
    const late = r.lastOkAt ? days(r.lastOkAt, now) : null
    if (late === null || late >= STATE_READ_LATE_DAYS) {
      out.push({ state: r.state, why: `${late === null ? 'not read in the last 90 days' : `last read ${late} days ago`}${r.lastError ? ` (${r.lastError})` : ''}` })
      continue
    }
    if (!r.lastNewAt || r.filedInYear < 1) continue
    const quiet = days(r.lastNewAt, now)
    if (quiet >= Math.max(STATE_QUIET_DAYS, (QUIET_GAPS * 365) / r.filedInYear)) {
      out.push({ state: r.state, why: `reads without an error, but nothing new for ${quiet} days (it filed ${r.filedInYear} in the last year)` })
    }
  }
  return out.sort((a, b) => a.state.localeCompare(b.state))
}
