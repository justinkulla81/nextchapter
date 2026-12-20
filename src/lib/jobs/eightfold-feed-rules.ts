// The Eightfold feed's pure rules (no database, no network). The job is src/lib/jobs/eightfold-feed.ts.

export interface EightfoldListJob {
  id?: number | string
  name?: string
  locations?: string[]
  standardizedLocations?: string[]
  postedTs?: number
  department?: string
}

/** Eightfold's search returns 10 jobs a page whatever is asked. */
export const EIGHTFOLD_PAGE = 10
/** Pages of a board read in one run: page 0 (the newest jobs) and one window of the rest, a different window each hour (with the
 *  spacing and the odd 429 wait, about what one run has time for). */
export const EIGHTFOLD_WINDOW_PAGES = 12
/** Eightfold answers 429 "Please try again later" to a career site called faster than about every 4 seconds (measured 2026-12-19, with some 429s still at 4.2 s);
 *  each board is read on its own, at this spacing, all boards at once. */
export const EIGHTFOLD_SPACING_MS = 5_000
/** Every request finishes by these (getJson): listing by 175 s, job pages by 255 s, leaving ~45 s of the route's 300 s for the writes. */
export const EIGHTFOLD_LIST_BUDGET_MS = 175_000
export const EIGHTFOLD_TOTAL_BUDGET_MS = 255_000
export const EIGHTFOLD_MAX_NEW_PER_BOARD = 12

/** The pages a run reads: 0, then window (hour mod windows); a board of at most one window is read whole. */
export function pagesForRun(total: number, now: Date): { pages: number[]; whole: boolean } {
  const all = Math.ceil(total / EIGHTFOLD_PAGE)
  if (all <= EIGHTFOLD_WINDOW_PAGES) return { pages: Array.from({ length: all }, (_, i) => i), whole: true }
  const windows = Math.ceil((all - 1) / EIGHTFOLD_WINDOW_PAGES)
  const w = Math.floor(now.getTime() / 3_600_000) % windows
  const from = 1 + w * EIGHTFOLD_WINDOW_PAGES
  const pages = [0]
  for (let p = from; p < Math.min(all, from + EIGHTFOLD_WINDOW_PAGES); p++) pages.push(p)
  return { pages, whole: false }
}

/** "Nashville, TN, US" -> city and state; a job is in the US when any of its standardized locations ends in US. */
export function usPlace(job: EightfoldListJob): { city: string | null; state: string | null } | null {
  const locs = (job.standardizedLocations ?? []).map((l) => l.split(',').map((p) => p.trim()).filter(Boolean))
  const us = locs.filter((p) => p[p.length - 1] === 'US')
  if (!us.length) return null
  const best = us.find((p) => p.length >= 3) ?? us.find((p) => p.length === 2) ?? us[0]
  if (best.length >= 3) return { city: best[best.length - 3], state: best[best.length - 2] }
  if (best.length === 2 && /^[A-Z]{2}$/.test(best[0])) return { city: null, state: best[0] }
  return { city: null, state: null }
}

export function listLocation(job: EightfoldListJob): string | null {
  const p = usPlace(job)
  if (!p) return null
  return [p.city, p.state].filter(Boolean).join(', ') || 'United States'
}

export function eightfoldJobUrl(host: string, id: number | string): string {
  return `https://${host}/careers/job/${id}`
}

/** A rate-limit answer is plain text, not JSON. */
export function isRateLimited(status: number, body: string): boolean {
  return status === 429 || /try again later/i.test(body.slice(0, 200))
}
