// Which year the layoff pages cover. No server imports, so client code and tests can use it.
//
// Each year has its own address (/layoffs/2026, /layoffs/2027 ...) that never changes. 2026 has its own route folder; every later year is
// served by src/app/layoffs/year/[year] through a rewrite in next.config.ts, so a new year needs no new code.

export const FIRST_LAYOFF_YEAR = 2026

/** The calendar year today, never before the first year we cover. Its page opens on January 1. */
export const currentLayoffYear = (now = new Date()) => Math.max(FIRST_LAYOFF_YEAR, now.getUTCFullYear())

/**
 * The year a total is quoted for. In January that is still last year: notices take days to be published, so a new year opens near zero
 * (13 notices were dated January 1 to 3, 2026) and "0 layoffs in 2027" would be the headline of every page that shows a total.
 */
export function headlineLayoffYear(now = new Date()): number {
  const y = now.getUTCFullYear()
  return Math.max(FIRST_LAYOFF_YEAR, now.getUTCMonth() === 0 ? y - 1 : y)
}

/** Every year with a page, newest first. */
export function layoffYears(now = new Date()): number[] {
  const out: number[] = []
  for (let y = currentLayoffYear(now); y >= FIRST_LAYOFF_YEAR; y--) out.push(y)
  return out
}

/** The year in an address, or null when it has no page: not a year, before the first one, or not started. */
export function parseLayoffYear(slug: string, now = new Date()): number | null {
  if (!/^20\d\d$/.test(slug)) return null
  const y = Number(slug)
  return y >= FIRST_LAYOFF_YEAR && y <= currentLayoffYear(now) ? y : null
}

export const layoffYearPath = (year: number, month?: string) => `/layoffs/${year}${month ? `/${month}` : ''}`

export const yearRange = (year: number) => ({ start: new Date(Date.UTC(year, 0, 1)), end: new Date(Date.UTC(year + 1, 0, 1)) })
export const yearIsOver = (year: number, now = new Date()) => now.getUTCFullYear() > year

/** The keyword map's wording for the 2026 page, for another year. */
export const forYear = (text: string, year: number) => text.replaceAll('2026', String(year))
