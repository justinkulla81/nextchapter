// The privacy rule for a college's Career Outcomes report, outcomes by major and the trustee dashboard, all shown outside the
// college's own staff (the public, admissions, the president and trustees): docs/privacy-reporting.md. Pure, so the report
// builder (outcomes-report.ts) and its tests share it.

import { REPORT_MIN_CELL, reportCount, reportShare } from '@/lib/privacy/reporting'

export const OUTCOMES_MIN_CELL = REPORT_MIN_CELL

export type OutcomeRaw = {
  joined: number
  landed: number // distinct alumni with an outcome report in the window
  daysToLand: number[] // one per placed transition
  answered: number // answered "Did the college help?"
  helped: number // of those, said yes
  promotions: number
  programsCompleted: number
  mentorCalls: number
}

export type OutcomeFigures = {
  joined: number | null
  landed: number | null
  medianDaysToLand: number | null
  helpedShare: number | null
  promotions: number | null
  programsCompleted: number | null
  mentorCalls: number | null
}

/** Each figure, or null when it may not be shown (a count from 1 to 9, a median or share of fewer than 10 people). */
export function outcomeFigures(raw: OutcomeRaw): OutcomeFigures {
  const days = [...raw.daysToLand].sort((a, b) => a - b)
  return {
    joined: reportCount(raw.joined),
    landed: reportCount(raw.landed),
    medianDaysToLand: days.length >= OUTCOMES_MIN_CELL ? Math.round(days[Math.floor(days.length / 2)]) : null,
    helpedShare: reportShare(raw.helped, raw.answered),
    promotions: reportCount(raw.promotions),
    programsCompleted: reportCount(raw.programsCompleted),
    mentorCalls: reportCount(raw.mentorCalls),
  }
}

/** A major is shown only when at least OUTCOMES_MIN_CELL alumni on the roster have it. */
export const majorShown = (alumni: number) => alumni >= OUTCOMES_MIN_CELL

/**
 * The employers or titles a major's alumni share, each named only when at least OUTCOMES_MIN_CELL of them share it (a name
 * that 2 alumni of a small major share points to them). Most first, at most `limit`.
 */
export function sharedByMajor(values: (string | null)[], limit = 6): [string, number][] {
  const m = new Map<string, number>()
  for (const x of values) if (x) m.set(x, (m.get(x) ?? 0) + 1)
  return [...m.entries()].filter(([, n]) => n >= OUTCOMES_MIN_CELL).sort((a, b) => b[1] - a[1]).slice(0, limit)
}
