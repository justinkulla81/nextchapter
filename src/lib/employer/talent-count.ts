// What a Free member employer sees instead of the people who share their profile with hiring companies (owner decision,
// 2026-12-21): counts only, and who they are unlocks on Hiring (planAllows 'shared_people'). Pure, no database. Counts follow
// the consent view (private.v_employer_dossiers), so nobody who hasn't shared is counted, and any count under REPORT_MIN_CELL
// shows as "Fewer than 10".

import { REPORT_MIN_CELL, reportCountText } from '@/lib/privacy/reporting'

export interface TalentCounts {
  /** People who share and match the employer's open jobs (everyone who shares when it has no open jobs to match). */
  matching: number
  /** Of those, people who said they plan to move to the area. */
  moving: number
  /** Whether the employer has open jobs to match against. */
  hasJobs: boolean
}

const people = (n: number) => (n < REPORT_MIN_CELL ? reportCountText(n) : `${n.toLocaleString('en-US')}`)

/** "24 people match your open jobs, 11 of them moving to Louisville." */
export function talentCountLine(c: TalentCounts, areaLabel: string): string {
  const n = people(c.matching)
  // A count of one is never printed (it shows as "Fewer than 10"), so the words are always plural.
  const head = c.hasJobs ? `${n} people match your open jobs` : `${n} people chose to share their profile with hiring companies`
  if (c.matching < REPORT_MIN_CELL) return `${head}.`
  const m = c.moving < REPORT_MIN_CELL ? reportCountText(c.moving).toLowerCase() : c.moving.toLocaleString('en-US')
  return `${head}, ${m} of them moving to ${areaLabel}.`
}

/** Which people count as matching: those whose field is one the employer's open jobs are in; everyone when it has none. */
export function matchingIds(people: { memberId: string; field: string | null }[], jobFields: string[]): string[] {
  if (!jobFields.length) return people.map((p) => p.memberId)
  const want = new Set(jobFields)
  return people.filter((p) => p.field && want.has(p.field)).map((p) => p.memberId)
}
