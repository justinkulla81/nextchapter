// The labor-market figures our public pages, emails and posts quote, in one place. Change a number here and every page that quotes it
// changes. Client-safe: no server imports.
//
// Update this file in the same change that publishes a new White Collar Employment Report. src/test/current-figures.test.ts fails until
// CHECKED_FOR_EDITION names the newest edition, and checks the report's own figures against its text.

/** The newest report edition these figures were read against. */
export const CHECKED_FOR_EDITION = 'white-collar-employment-report-november-2026'

/** Unemployed workers out 27 weeks or more, as a share of the unemployed: the report's January to September comparison. */
export const LTU_JAN_SEP = {
  period: 'January–September 2026 compared with January–September 2025',
  months: 'January to September 2026',
  /** Margins are the report's conservative 90% margins on the change. November 2026 widened October's (±2.3 and ±1.1). */
  whiteCollarShare: { y2026: 28.5, y2025: 23.2, change: 5.3, margin90: 3.4 },
  allShare: { y2026: 25.8, y2025: 22.7, change: 3.2, margin90: 1.7 },
  /** Unemployed white-collar workers aged 55 to 64. No margin is quoted for this group. */
  whiteCollar55to64: { y2026: 39.1, y2025: 27.0 },
  edition: 'November 2026',
  reportPath: `/reports/${CHECKED_FOR_EDITION}`,
  source:
    'NextChapter calculation from U.S. Census Bureau Current Population Survey microdata. Margins are 90% margins on the change, by a conservative rule: a sample one fifth the size.',
} as const

/** Average weeks unemployed so far, everyone unemployed. BLS Table A-12, seasonally adjusted (LNS13008275). */
export const AVERAGE_WEEKS_UNEMPLOYED = { month: 'November 2026', weeks: 27.4, yearEarlier: 23.1, url: 'https://www.bls.gov/news.release/empsit.t12.htm' } as const

/** Layoffs and discharges, the months added up. BLS JOLTS, seasonally adjusted (JTS000000000000000LDL), read 2026-12-30. */
export const LAYOFFS_AND_DISCHARGES = { period: 'January to October 2026', millions: 17.2 } as const
