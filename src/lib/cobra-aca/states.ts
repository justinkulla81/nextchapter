import { ALL_STATE_CODES } from '@/lib/seo/states'
import { MEDICAID, NATIONAL_BENCHMARK, STATE_TABLE_SOURCES, type FplRegion } from '@/lib/cobra-aca/rules'

// Per-state facts for the COBRA vs ACA state pages. Sources and dates: STATE_TABLE_SOURCES and MEDICAID in rules.ts,
// docs/COBRA_VS_ACA_SOURCES.md. Nothing here is estimated: marketplace type and benchmark premiums are KFF's tables for 2027 as
// read on 2026-12-30; Medicaid expansion is KFF's October 2026 status table.

export type MarketplaceType = 'state-based' | 'state-based-federal-platform' | 'federal'

export interface StateFacts {
  /** Medicaid expansion adopted (KFF, October 2026). */
  medicaidExpansion: boolean
  /** Not expanded, but adults up to 100% FPL are covered under a waiver (Georgia, Wisconsin). */
  waiverToFpl100?: boolean
  marketplace: MarketplaceType
  /** KFF average monthly benchmark premium (second-lowest-cost silver, age 40), dollars, by coverage year. */
  benchmark: { 2025: number; 2026: number; 2027: number }
}

/**
 * The coverage year the pages quote, and the year it is compared with. Each November: add the new year's KFF prices and marketplace types
 * below, its IRS table in rules.ts, then move these two on.
 */
export const PRICE_YEAR = 2027 as const
export const PRIOR_YEAR = 2026 as const

const E = true
const N = false

// code: [expansion, marketplace (s = state-based, p = state-based on the federal platform, f = federal) in 2027, then the price in 2025, 2026 and 2027]
const RAW: Record<string, [boolean, 's' | 'p' | 'f', number, number, number]> = {
  AL: [N, 'f', 535, 645, 712], AK: [E, 'f', 1045, 1032, 1284], AZ: [E, 'f', 410, 532, 609], AR: [E, 'p', 458, 774, 757], CA: [E, 's', 512, 570, 633],
  CO: [E, 's', 463, 557, 615], CT: [E, 's', 693, 870, 1005], DE: [E, 'f', 534, 691, 876], DC: [E, 's', 578, 610, 678], FL: [N, 'f', 515, 683, 738],
  GA: [N, 's', 493, 615, 733], HI: [E, 'f', 493, 541, 592], ID: [E, 's', 436, 490, 553], IL: [E, 's', 474, 646, 707], IN: [E, 'f', 382, 474, 537],
  IA: [E, 'f', 429, 501, 528], KS: [N, 'f', 513, 670, 748], KY: [E, 's', 442, 590, 667], LA: [E, 'f', 524, 646, 730], ME: [E, 's', 546, 709, 804],
  MD: [E, 's', 365, 414, 491], MA: [E, 's', 447, 494, 551], MI: [E, 'f', 404, 523, 595], MN: [E, 's', 363, 448, 525], MS: [N, 'f', 485, 662, 814],
  MO: [E, 'f', 489, 605, 675], MT: [E, 'f', 554, 692, 889], NE: [E, 'f', 600, 710, 780], NV: [E, 's', 414, 497, 565], NH: [E, 'f', 325, 401, 486],
  NJ: [E, 's', 492, 545, 665], NM: [E, 's', 515, 623, 725], NY: [E, 's', 790, 817, 1041], NC: [E, 'f', 507, 638, 660], ND: [E, 'f', 537, 570, 610],
  OH: [E, 'f', 441, 513, 603], OK: [E, 'p', 501, 604, 686], OR: [E, 's', 510, 543, 656], PA: [E, 's', 461, 572, 648], RI: [E, 's', 425, 506, 629],
  SC: [N, 'f', 471, 564, 702], SD: [E, 'f', 619, 655, 704], TN: [N, 'f', 516, 711, 796], TX: [N, 'f', 489, 661, 737], UT: [E, 'f', 547, 640, 716],
  VT: [E, 's', 1277, 1299, 1313], VA: [E, 's', 372, 455, 549], WA: [E, 's', 434, 612, 768], WV: [E, 'f', 919, 1073, 1185], WI: [N, 'f', 495, 611, 720],
  WY: [N, 'f', 871, 1090, 1190],
}

const TYPE = { s: 'state-based', p: 'state-based-federal-platform', f: 'federal' } as const

export const STATE_FACTS: Record<string, StateFacts> = Object.fromEntries(
  Object.entries(RAW).map(([code, [expansion, type, b25, b26, b27]]) => [
    code,
    { medicaidExpansion: expansion, waiverToFpl100: code === 'GA' || code === 'WI' ? true : undefined, marketplace: TYPE[type], benchmark: { 2025: b25, 2026: b26, 2027: b27 } } satisfies StateFacts,
  ]),
)

export const NON_EXPANSION_STATES = Object.entries(STATE_FACTS).filter(([, f]) => !f.medicaidExpansion).map(([c]) => c).sort()

export const FPL_REGION = (code: string): FplRegion => (code === 'AK' ? 'AK' : code === 'HI' ? 'HI' : 'contiguous')

export const MARKETPLACE_LABEL: Record<MarketplaceType, string> = {
  'state-based': 'runs its own marketplace',
  'state-based-federal-platform': 'runs its own marketplace but uses the HealthCare.gov enrollment system',
  federal: 'uses the federal marketplace at HealthCare.gov',
}

/** Rank by benchmark premium, 1 = most expensive, among the 50 states and DC. */
export function benchmarkRank(code: string): number {
  const mine = STATE_FACTS[code].benchmark[PRICE_YEAR]
  return 1 + Object.values(STATE_FACTS).filter((f) => f.benchmark[PRICE_YEAR] > mine).length
}

export const benchmarkChangePct = (code: string): number => {
  const b = STATE_FACTS[code].benchmark
  return Math.round(((b[PRICE_YEAR] - b[PRIOR_YEAR]) / b[PRIOR_YEAR]) * 100)
}

export const diffFromNational = (code: string): number => STATE_FACTS[code].benchmark[PRICE_YEAR] - NATIONAL_BENCHMARK[PRICE_YEAR]

/** Every state and DC has a row, and every row is dated and sourced (checked in src/test/cobra-aca.test.ts). */
export const STATE_CODES = ALL_STATE_CODES
export const STATES_AS_OF = STATE_TABLE_SOURCES.asOf
export const MEDICAID_AS_OF = MEDICAID.asOf

/** The page bar for a state page: the data that makes it worth a search result. Below it the page is noindex and out of the sitemap. */
export function stateMeetsBar(code: string): boolean {
  const f = STATE_FACTS[code]
  return !!f && f.benchmark[PRIOR_YEAR] > 0 && f.benchmark[PRICE_YEAR] > 0 && !!f.marketplace
}
