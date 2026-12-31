import { US_STATES } from '@/lib/constants/us-states'
import type { RegionalBoard } from '@/lib/jobs/regional-employer-boards'
import type { AmazonBoard, NeogovPlaceBoard, PhenomBoard } from '@/lib/jobs/regional-ats-core'
import type { WorkdayBoard } from '@/lib/jobs/gov-workday-core'
import type { RegionBoards } from '@/lib/jobs/regional-employer-feed'
import { METROS, metroByCbsa, type MetroRegion } from '@/lib/jobs/metro-region'
import metroBoardsData from '@/lib/jobs/data/metro-boards.json'

// Each covered metro's boards (multi-metro employer feed, 2026-12-11). Three kinds:
//  - Generated for every metro from its name: Amazon's own search for the principal city. NEOGOV's place search around the
//    principal city (city, county and special district governments) is generated here too, but read by the GitHub NEOGOV relay
//    (metroNeogovBoards, neogov-relay.ts), never by the feed on this app's servers: governmentjobs.com does not answer them.
//  - National employers read once for all metros and split by metro (metro-region.ts splitByMetro): Phenom sites by state
//    (UPS, Lowe's). A national Workday board is read with the principal city as its search text, which costs the same
//    requests as reading the whole list once (Workday pages 20 jobs at a time) and returns only the metro's jobs.
//  - Found per metro by discovery (scripts/metros/discover.ts): data/metro-boards.json, keyed by CBSA, in the same shape as
//    RegionBoards (hospital systems, universities, school districts, large private employers).
// No database access.

/** Census principal-city names that are not the town's everyday name, or that the hyphen split would cut. */
const CITY_NAME: Record<string, string> = { 'Urban Honolulu': 'Honolulu', 'Boise City': 'Boise', Winston: 'Winston-Salem', 'Kiryas Joel': 'Poughkeepsie' }

/** "Raleigh-Cary, NC" → Raleigh, NC; "Louisville/Jefferson County, KY-IN" → Louisville, KY; "Urban Honolulu, HI" → Honolulu, HI. */
export function principalCity(m: Pick<MetroRegion, 'name'>): { city: string; state: string } {
  const [cities, states = ''] = m.name.split(/,\s*/)
  const city = cities.split(/[-/]/)[0].trim()
  return { city: CITY_NAME[city] ?? city, state: states.split('-')[0].trim() }
}

export function metroStates(m: Pick<MetroRegion, 'name'>): string[] {
  const codes = (m.name.split(/,\s*/)[1] ?? '').split('-').map((s) => s.trim())
  return codes.map((c) => US_STATES.find((s) => s.code === c)?.name).filter((n): n is string => !!n)
}

/** National employers on Workday, read per metro with the principal city as search text. */
const NATIONAL_WORKDAY: { host: string; site: string; employer: string }[] = [
  { host: 'humana.wd5', site: 'Humana_External_Career_Site', employer: 'Humana' },
  { host: 'cvshealth.wd1', site: 'CVS_Health_Careers', employer: 'CVS Health' },
  { host: 'target.wd5', site: 'targetcareers', employer: 'Target' },
]
/** National employers on Phenom, read by state. */
export const NATIONAL_PHENOM: Omit<PhenomBoard, 'place'>[] = [
  { host: 'www.jobs-ups.com', path: 'us/en', lang: 'en_us', country: 'us', link: 'seq-title', employer: 'UPS' },
  { host: 'talent.lowes.com', path: 'us/en', lang: 'en_us', country: 'us', link: 'id', employer: "Lowe's" },
]

const DISCOVERED = metroBoardsData as unknown as Record<string, RegionBoards>

/** Every board the feed reads for one metro (the national Phenom sites are read once for all metros, not here). */
export function metroBoards(cbsa: string): RegionBoards {
  const m = metroByCbsa(cbsa)
  if (!m) return {}
  const { city, state } = principalCity(m)
  const place = `${city}, ${state}`
  const found = DISCOVERED[cbsa] ?? {}
  const amazon: (AmazonBoard & RegionalBoard)[] = [{ employer: 'Amazon', place, cities: [city] }]
  const workday: (WorkdayBoard & RegionalBoard)[] = NATIONAL_WORKDAY.map((b) => ({ ...b, place: 'United States', searchText: city }))
  // NEOGOV boards, generated and discovered, are the relay's (metroNeogovBoards), not the app servers' feed.
  return {
    ...found,
    neogov: [],
    amazon: [...amazon, ...(found.amazon ?? [])],
    workday: [...workday, ...(found.workday ?? [])],
  }
}

/** The metro the Louisville pilot reads with its own boards (NEOGOV agency pages, regional-employer-boards.ts): no place search. */
const LOUISVILLE_CBSA = '31140'

/**
 * One metro's NEOGOV place searches, read by the GitHub NEOGOV relay: the generated one around the principal city (30 miles) and
 * any found by discovery (data/metro-boards.json `neogov`). None for Louisville, which keeps its agency boards.
 */
export function metroNeogovBoards(cbsa: string): (NeogovPlaceBoard & RegionalBoard)[] {
  const m = metroByCbsa(cbsa)
  if (!m || cbsa === LOUISVILLE_CBSA) return []
  const { city, state } = principalCity(m)
  const place = `${city}, ${state}`
  return [{ employer: `${city} area public employers (NEOGOV)`, place, location: place, miles: 30, public: true }, ...(DISCOVERED[cbsa]?.neogov ?? [])]
}

/** Days the relay spreads the metros over: each metro is read once a week. */
export const NEOGOV_RELAY_DAYS = 7

/**
 * The UTC weekday (0 Sunday … 6 Saturday) the relay reads each metro on. Metros are dealt largest first to the day with the least
 * population so far, so each day's run is about the same size (the place searches' list pages, measured 2026-12-31: 279 to 506 a
 * day). Stable while the metro list does not change.
 */
export const NEOGOV_RELAY_DAY: ReadonlyMap<string, number> = (() => {
  const load = Array.from({ length: NEOGOV_RELAY_DAYS }, () => 0)
  const out = new Map<string, number>()
  const metros = METROS.filter((m) => m.cbsa !== LOUISVILLE_CBSA).sort((a, b) => b.population - a.population || a.cbsa.localeCompare(b.cbsa))
  for (const m of metros) {
    let day = 0
    for (let d = 1; d < NEOGOV_RELAY_DAYS; d++) if (load[d] < load[day]) day = d
    load[day] += m.population
    out.set(m.cbsa, day)
  }
  return out
})()

/** The metros the relay reads on one UTC weekday. */
export const metrosForRelayDay = (day: number): string[] => [...NEOGOV_RELAY_DAY].filter(([, d]) => d === day).map(([cbsa]) => cbsa)
