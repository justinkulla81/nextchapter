import { US_STATES } from '@/lib/constants/us-states'
import type { RegionalBoard } from '@/lib/jobs/regional-employer-boards'
import type { AmazonBoard, NeogovPlaceBoard, PhenomBoard } from '@/lib/jobs/regional-ats-core'
import type { WorkdayBoard } from '@/lib/jobs/gov-workday-core'
import type { RegionBoards } from '@/lib/jobs/regional-employer-feed'
import { metroByCbsa, type MetroRegion } from '@/lib/jobs/metro-region'
import metroBoardsData from '@/lib/jobs/data/metro-boards.json'

// Each covered metro's boards (multi-metro employer feed, 2026-12-11). Three kinds:
//  - Generated for every metro from its name: NEOGOV's place search around the principal city (city, county and special
//    district governments), and Amazon's own search for the principal city.
//  - National employers read once for all metros and split by metro (metro-region.ts splitByMetro): Phenom sites by state
//    (UPS, Lowe's). A national Workday board is read with the principal city as its search text, which costs the same
//    requests as reading the whole list once (Workday pages 20 jobs at a time) and returns only the metro's jobs.
//  - Found per metro by discovery (scripts/metros/discover.ts): data/metro-boards.json, keyed by CBSA, in the same shape as
//    RegionBoards (hospital systems, universities, school districts, large private employers).
// No database access.

/** "Raleigh-Cary, NC" → Raleigh, NC; "Louisville/Jefferson County, KY-IN" → Louisville, KY. */
export function principalCity(m: Pick<MetroRegion, 'name'>): { city: string; state: string } {
  const [cities, states = ''] = m.name.split(/,\s*/)
  return { city: cities.split(/[-/]/)[0].trim(), state: states.split('-')[0].trim() }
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
  const neogov: (NeogovPlaceBoard & RegionalBoard)[] = [{ employer: `${city} area public employers (NEOGOV)`, place, location: place, miles: 30, public: true }]
  const amazon: (AmazonBoard & RegionalBoard)[] = [{ employer: 'Amazon', place, cities: [city] }]
  const workday: (WorkdayBoard & RegionalBoard)[] = NATIONAL_WORKDAY.map((b) => ({ ...b, place: 'United States', searchText: city }))
  return {
    ...found,
    neogov: [...neogov, ...(found.neogov ?? [])],
    amazon: [...amazon, ...(found.amazon ?? [])],
    workday: [...workday, ...(found.workday ?? [])],
  }
}
