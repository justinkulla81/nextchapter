// Figures a reporter can cite, with where each comes from. Anything computed (the index, the layoff counts, the AI-skill pay
// premium) is read live by the /press page from the same functions the source pages use. The January-September comparison is in
// src/lib/facts/current-figures.ts, with every other figure the site quotes.

export const PRESS_CONTACT_EMAIL = 'justin@launchyournextchapter.com'

export { LTU_JAN_SEP } from '@/lib/facts/current-figures'

/** What a single month's reading of the index can and cannot say. Stated in the report; repeated wherever the index is quoted. */
export const SINGLE_MONTH_CAUTION =
  'The margin of error on the three-month index is about ±17 points, so its gap with a year ago is within sampling noise on its own, and a single month is noisier still. The January–September comparison is the one to rely on.'

/** Corrections to published figures, newest first. Empty is fine; an entry is dated and says what changed and what did not. */
export const PRESS_CORRECTIONS: { date: string; text: string }[] = [
  {
    date: '2026-12-30',
    text: 'Share of the unemployed out 27+ weeks, January to September: the margins on the change are now the more conservative ones published in the November 2026 report, ±3.4 points for white-collar workers (was ±2.3) and ±1.7 for all workers (was ±1.1). The all-worker change is +3.2 points from unrounded shares (was +3.1). The shares did not change, and each rise is still larger than its margin.',
  },
  {
    date: '2026-10-27',
    text: 'White-Collar Long-Search Index page: the year-over-year change was worked out from the two rounded levels (162 minus 128 = 34). From the unrounded values it is 33.4, now shown as 33. The levels (161.6 for August 2026, 128.2 for August 2025) and the data file did not change.',
  },
]

/** When this page's wording was last reviewed by a person (the figures in it update on their own). */
export const PRESS_PAGE_REVIEWED = '2026-12-30'

/** "NextChapter, “title”, <as of or period>, <url>, accessed <date>, CC BY 4.0." One shape for every figure. */
export function citationText(title: string, asOf: string, url: string, accessed: string, license = 'CC BY 4.0'): string {
  return `NextChapter, “${title}”, ${asOf}, ${url}. Accessed ${accessed}. Licensed ${license}.`
}
