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
