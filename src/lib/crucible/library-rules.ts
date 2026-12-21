// The scenario library's rules (Phase 4). Pure: the Monday refresh (library.ts) feeds it answer counts, and it says each scenario's
// measured difficulty and whether to retire it. No person reviews this: a scenario that leaks (its answer spreads, so the solve
// rate jumps) stops being served, and nothing is ever retired when it would leave a track's level with fewer than two scenarios.

export const RECENT_DAYS = 30
// Enough answers in both windows before a jump means anything.
export const MIN_ANSWERS = 30
// Solved by nearly everyone lately, and far more often than before.
export const LEAK_RECENT_RATE = 90
export const LEAK_JUMP = 25
export const MIN_LIVE_PER_POOL = 2

export interface ScenarioCounts {
  scenarioId: string
  // A track pool key like 'BUSINESS:MEDIUM'; null for an industry scenario (its tier falls back to the track pool).
  pool: string | null
  answers: number
  solved: number
  recentAnswers: number
  recentSolved: number
}

export interface ScenarioVerdict {
  scenarioId: string
  answers: number
  solveRate: number | null
  recentAnswers: number
  recentSolveRate: number | null
  retire: boolean
  reason: string | null
}

const rate = (n: number, d: number) => (d > 0 ? Math.round((n / d) * 100) : null)

export function leaked(c: ScenarioCounts): boolean {
  const earlierAnswers = c.answers - c.recentAnswers
  const earlierRate = rate(c.solved - c.recentSolved, earlierAnswers)
  const recentRate = rate(c.recentSolved, c.recentAnswers)
  if (c.recentAnswers < MIN_ANSWERS || earlierAnswers < MIN_ANSWERS || recentRate == null || earlierRate == null) return false
  return recentRate >= LEAK_RECENT_RATE && recentRate - earlierRate >= LEAK_JUMP
}

// live: scenario ids currently served per track pool (before this run), so a retirement never empties a pool.
export function judgeLibrary(counts: ScenarioCounts[], live: Map<string, string[]>, alreadyRetired: Set<string>): ScenarioVerdict[] {
  const liveLeft = new Map([...live.entries()].map(([k, ids]) => [k, ids.filter((id) => !alreadyRetired.has(id)).length]))
  return counts.map((c) => {
    const base = { scenarioId: c.scenarioId, answers: c.answers, solveRate: rate(c.solved, c.answers), recentAnswers: c.recentAnswers, recentSolveRate: rate(c.recentSolved, c.recentAnswers) }
    if (alreadyRetired.has(c.scenarioId) || !leaked(c)) return { ...base, retire: false, reason: null }
    if (c.pool) {
      const left = liveLeft.get(c.pool) ?? 0
      if (left <= MIN_LIVE_PER_POOL) return { ...base, retire: false, reason: null }
      liveLeft.set(c.pool, left - 1)
    }
    return { ...base, retire: true, reason: `Solve rate jumped to ${base.recentSolveRate}% in the last ${RECENT_DAYS} days from ${rate(c.solved - c.recentSolved, c.answers - c.recentAnswers)}% before` }
  })
}
