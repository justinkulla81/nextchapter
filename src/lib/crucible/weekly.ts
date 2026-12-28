// The weekly challenge: one judging scenario a week, the same for everyone,
// drawn from the scenario pool and rotating across tracks. Pure: the week
// decides the scenario, so no table holds the schedule.
//
// The week's scenario is left out of the main test while it is live (see
// pickQaScenarioId's exclude list in actions.ts), so the weekly reveal can't
// be copied into the test that same week.
import { CRUCIBLE_QA_POOL, type CrucibleQaScenario, type CrucibleVariantKey } from './variants'

const TRACKS: CrucibleVariantKey[] = ['BUSINESS', 'MARKETING', 'DATA', 'DESIGN', 'CODE']
// Monday 2026-01-05, week 0 of the rotation.
const EPOCH = Date.UTC(2026, 0, 5)
const WEEK_MS = 7 * 24 * 60 * 60 * 1000

// ISO-8601 week key, e.g. '2026-W52'.
export function isoWeekKey(date: Date = new Date()): string {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()))
  const day = d.getUTCDay() || 7
  d.setUTCDate(d.getUTCDate() + 4 - day)
  const yearStart = Date.UTC(d.getUTCFullYear(), 0, 1)
  const week = Math.ceil(((d.getTime() - yearStart) / 86400000 + 1) / 7)
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, '0')}`
}

// Standard and hard scenarios only, one track after another.
function rotation(): { variant: CrucibleVariantKey; scenario: CrucibleQaScenario }[] {
  const out: { variant: CrucibleVariantKey; scenario: CrucibleQaScenario }[] = []
  for (const tier of ['MEDIUM', 'HARD'] as const) {
    const longest = Math.max(...TRACKS.map((t) => CRUCIBLE_QA_POOL[t][tier].length))
    for (let i = 0; i < longest; i++) {
      for (const variant of TRACKS) {
        const scenario = CRUCIBLE_QA_POOL[variant][tier][i]
        if (scenario) out.push({ variant, scenario })
      }
    }
  }
  return out
}

export interface CrucibleWeeklyChallenge {
  weekKey: string
  variant: CrucibleVariantKey
  scenario: CrucibleQaScenario
}

export function weeklyChallenge(date: Date = new Date()): CrucibleWeeklyChallenge {
  const list = rotation()
  const weeks = Math.max(0, Math.floor((date.getTime() - EPOCH) / WEEK_MS))
  const pick = list[weeks % list.length]
  return { weekKey: isoWeekKey(date), variant: pick.variant, scenario: pick.scenario }
}
