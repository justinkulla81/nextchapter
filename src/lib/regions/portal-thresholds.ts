// When a regional organization's portal shows a figure (owner, 2026-12-21): a new organization's first months have few sign-ups, no
// mover check-ins and a handful of job views, and a screen of "Fewer than 10", zeros and "Not collected yet" reads as a weak product.
// Each figure that needs data shows once it has enough; until then the screen leads with what is always full (open jobs, employers
// hiring, job views) or one plain line on when the figure arrives. A demo shows everything, with a quiet "Shown once there's enough
// data" note where a real organization would not see it yet. Pure and client-safe: the screens, the email and the tests share it.

import type { OriginSplit } from '@/lib/workforce/edo-reports'

/** Movers, returners and locals: the split shows only when each of the three groups has this many people. */
export const SPLIT_MIN = 10
/** "N people say they're moving here": shown at this many or more. */
export const GAP_MIN = 10
/** Mover check-ins sent before kept in region, outcomes, confirmed moves and the Movers report show. */
export const CHECKINS_MIN = 10
/** Visits the busiest campaign link needs before the Campaign report shows its figures. */
export const CAMPAIGN_VISITS_MIN = 10
/** Member value report: view and application counts show at this many views, or at APPLICATIONS_MIN applications. */
export const VALUE_VIEWS_MIN = 25
export const VALUE_APPLICATIONS_MIN = 3
/** "<Region> is hiring" box: its impressions and clicks are reported from this many impressions in a month. */
export const HIRING_BOX_IMPRESSIONS_MIN = 100

/** The quiet note a demo shows on a figure a real organization would not see yet. */
export const ENOUGH_DATA_NOTE = 'Shown once there’s enough data'
/** The one line in place of check-in figures before there are enough. */
export const FIRST_CHECKINS_LINE = 'First check-ins arrive about 30 days after sign-up.'

/**
 * How a gated figure shows: 'show' (enough data), 'demo' (not enough, but a demo shows it with ENOUGH_DATA_NOTE) or 'hide'.
 */
export type Gate = 'show' | 'demo' | 'hide'
export const gate = (enough: boolean, isDemo: boolean): Gate => (enough ? 'show' : isDemo ? 'demo' : 'hide')
export const gateOpen = (g: Gate) => g !== 'hide'

/** Each of movers, returners and locals has SPLIT_MIN or more (a withheld cell is under the privacy threshold, so under it too). */
export function splitEnough(s: Pick<OriginSplit, 'mover' | 'returner' | 'local'>): boolean {
  return [s.mover, s.returner, s.local].every((c) => c.value !== null && c.value >= SPLIT_MIN)
}

/** Every split in a report clears the bar (a report shows its split tables all or none). */
export const splitsEnough = (splits: Pick<OriginSplit, 'mover' | 'returner' | 'local'>[]) => splits.length > 0 && splits.every(splitEnough)

/** The gap line's count clears the bar (`value` is null under the privacy threshold). */
export const gapEnough = (saying: { value: number | null }) => saying.value !== null && saying.value >= GAP_MIN

export const checkinsEnough = (asked: number) => asked >= CHECKINS_MIN

/** The busiest campaign link (this period or the one before) has CAMPAIGN_VISITS_MIN visits. */
export function campaignEnough(visits: Iterable<number>): boolean {
  for (const v of visits) if (v >= CAMPAIGN_VISITS_MIN) return true
  return false
}

/** A member value report prints its view and application counts. */
export const valueCountsEnough = (s: { views: number; applications: number }) => s.views >= VALUE_VIEWS_MIN || s.applications >= VALUE_APPLICATIONS_MIN

/** The hiring box's impressions and clicks are reported (null impressions: not counted, so never enough). */
export const hiringBoxEnough = (impressionsThisMonth: number | null) => impressionsThisMonth !== null && impressionsThisMonth >= HIRING_BOX_IMPRESSIONS_MIN
