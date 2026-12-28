// The intern cohort view for an organization that runs an intern program (a college, an EDO such as One Louisville's intern
// summit, an employer group; docs/internship-journey.md). Pure, so the privacy rules are unit-tested
// (src/test/internship-journey.test.ts):
// - Counts only, and a count is shown only when it covers at least MIN_COHORT people; smaller groups read "fewer than 10".
// - A name is shown only for an intern who consented to being seen by this organization.
// - Intern-to-hire: an intern counts as converted when they started a full-time role at the employer they interned with, or
//   anywhere in the organization's region, within CONVERSION_WINDOW_DAYS of the internship's end.

export const MIN_COHORT = 10
export const CONVERSION_WINDOW_DAYS = 180

export interface CohortIntern {
  /** Shown only when consented is true. */
  name: string
  consented: boolean
  employer: string
  field: string | null
  endedAt: Date | null
  /** The full-time role they started after the internship, if any. */
  hire: { employer: string; inRegion: boolean; startedAt: Date } | null
}

/** A count that is safe to show: the number, or null when it covers fewer than MIN_COHORT people. */
export type SafeCount = number | null

export const safeCount = (n: number): SafeCount => (n >= MIN_COHORT ? n : null)

export interface CohortSummary {
  interns: SafeCount
  finished: SafeCount
  /** Of the finished: hired by the employer they interned with, hired elsewhere in the region, and the share of finished hired. */
  hiredSameEmployer: SafeCount
  hiredInRegion: SafeCount
  conversionShare: number | null
  /** Employers with at least MIN_COHORT interns, largest first; the rest are one "Other employers" line when that line has 10+. */
  byEmployer: { employer: string; interns: number }[]
  otherEmployers: SafeCount
  /** Consented interns only. */
  named: { name: string; employer: string; hiredBy: string | null }[]
  /** True when the whole cohort is under MIN_COHORT: the view shows only "fewer than 10 interns". */
  suppressed: boolean
}

const norm = (s: string) => s.trim().toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

export function converted(i: CohortIntern): 'same_employer' | 'in_region' | null {
  if (!i.hire || !i.endedAt) return null
  const days = (i.hire.startedAt.getTime() - i.endedAt.getTime()) / 86_400_000
  if (days < -30 || days > CONVERSION_WINDOW_DAYS) return null
  if (norm(i.hire.employer) === norm(i.employer)) return 'same_employer'
  return i.hire.inRegion ? 'in_region' : null
}

export function internCohortSummary(interns: CohortIntern[], now = new Date()): CohortSummary {
  const finished = interns.filter((i) => i.endedAt && i.endedAt.getTime() <= now.getTime())
  const same = finished.filter((i) => converted(i) === 'same_employer').length
  const region = finished.filter((i) => converted(i) === 'in_region').length
  const counts = new Map<string, { employer: string; interns: number }>()
  for (const i of interns) {
    const k = norm(i.employer)
    const c = counts.get(k) ?? { employer: i.employer.trim(), interns: 0 }
    c.interns++
    counts.set(k, c)
  }
  const big = [...counts.values()].filter((c) => c.interns >= MIN_COHORT).sort((a, b) => b.interns - a.interns || a.employer.localeCompare(b.employer))
  const other = interns.length - big.reduce((s, c) => s + c.interns, 0)
  const suppressed = interns.length < MIN_COHORT
  const finishedSafe = finished.length >= MIN_COHORT
  return {
    interns: safeCount(interns.length),
    finished: safeCount(finished.length),
    hiredSameEmployer: finishedSafe ? safeCount(same) : null,
    hiredInRegion: finishedSafe ? safeCount(region) : null,
    // Only when the hired group is itself 10+: a share of a small group would point at the few people in it.
    conversionShare: finishedSafe && same + region >= MIN_COHORT ? Math.round(((same + region) / finished.length) * 100) : null,
    byEmployer: suppressed ? [] : big,
    otherEmployers: suppressed ? null : safeCount(other),
    named: interns.filter((i) => i.consented).map((i) => ({ name: i.name, employer: i.employer, hiredBy: converted(i) ? i.hire!.employer : null })),
    suppressed,
  }
}

/** "128", or "Fewer than 10" for a count that is not shown. */
export const countText = (n: SafeCount): string => (n === null ? `Fewer than ${MIN_COHORT}` : n.toLocaleString('en-US'))
