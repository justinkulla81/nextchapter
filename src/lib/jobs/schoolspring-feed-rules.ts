// Pure rules for the SchoolSpring feed (src/lib/jobs/schoolspring-feed.ts). SchoolSpring (PowerSchool) is the national job board
// thousands of US school districts post to; its own search API (api.schoolspring.com, the call www.schoolspring.com's job search
// page makes) lists every job newest first.

export const SCHOOLSPRING_API = 'https://api.schoolspring.com/api/Jobs'
export const SCHOOLSPRING_PAGE = 500
/** Jobs shown on SchoolSpring for longer than this are stale "posted until filled" listings (some date from 2018): not read. */
export const SCHOOLSPRING_WINDOW_DAYS = 120
export const SCHOOLSPRING_MAX_PAGES = 200
export const SCHOOLSPRING_LIST_BUDGET_MS = 120_000
export const SCHOOLSPRING_TOTAL_BUDGET_MS = 270_000
export const SCHOOLSPRING_MAX_NEW_PER_RUN = 400

export type SchoolSpringListJob = { jobId: number; employer?: string | null; title?: string | null; location?: string | null; displayDate?: string | null }

export const schoolSpringUrl = (jobId: number | string) => `https://www.schoolspring.com/jobdetail?jobId=${jobId}`

/** The job id in a SchoolSpring job link; null for any other link. */
export function schoolSpringIdOf(url: string): string | null {
  const m = /^https:\/\/www\.schoolspring\.com\/jobdetail\?jobId=(\d+)(?:$|&)/i.exec(url)
  return m ? m[1] : null
}

/** True when the listing is within the window (by the date SchoolSpring shows it from). */
export function inWindow(displayDate: string | null | undefined, now: Date): boolean {
  if (!displayDate) return false
  const t = new Date(displayDate).getTime()
  return !Number.isNaN(t) && now.getTime() - t <= SCHOOLSPRING_WINDOW_DAYS * 86_400_000
}

/**
 * SchoolSpring's own pay figures, as a yearly range: only an annual amount is used (an hourly or daily rate is left for the
 * text to state, so a sub's day rate is never read as a salary).
 */
export function yearlyPay(min: number | null | undefined, max: number | null | undefined): { min: number; max: number } | null {
  const lo = typeof min === 'number' && min > 0 ? min : null
  const hi = typeof max === 'number' && max > 0 ? max : lo
  if (lo == null || lo < 15_000 || lo > 500_000) return null
  return { min: Math.round(lo), max: Math.round(hi != null && hi >= lo && hi <= 500_000 ? hi : lo) }
}
