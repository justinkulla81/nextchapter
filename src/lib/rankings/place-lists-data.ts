import 'server-only'
import { readBoardFigure } from '@/lib/jobs/stored-board-figures'
import { memoTtl } from '@/lib/db/heavy'
import type { MetroStat } from '@/lib/rankings/metro-places'
import type { PlaceProgram } from '@/lib/workforce/peer-compare'
import placesFile from '@/lib/workforce/data/place-programs.json'
import employersFile from '@/lib/rankings/data/new-grad-employers.json'
import type { NewGradEmployer } from '@/lib/rankings/place-lists'
import { metroForCity, metroForCounties, placeStandings, type PlaceStanding } from '@/lib/rankings/place-standing'
import type { OrgPage } from '@/lib/seo/org-pages'
import { getRelocateSnapshot } from '@/lib/relocate/store'

// Data use: the place programs are a bundled file (no database read). The metric lists and the workforce board pages read the
// one 'metro-stats' BoardFigure row (~0.4 MB), held 6 hours per instance: 4 reads a day × a few instances × 0.4 MB, under 0.02 GB a day.

const FILE = placesFile as unknown as { checked: string; metros: string[]; metroNames: Record<string, string>; programs: PlaceProgram[] }
export const PLACE_PROGRAMS = FILE.programs
export const PLACES_CHECKED = FILE.checked
export const RESEARCHED_METROS = FILE.metros.length
/** "Louisville/Jefferson County, KY-IN" from the research list. */
export const metroName = (cbsa: string) => FILE.metroNames[cbsa] ?? null

const EMPLOYERS_FILE = employersFile as unknown as { checked: string; minOpenings: number; employers: NewGradEmployer[] }
/** Employers hiring the most new graduates and people without experience, at their US headquarters: a dated snapshot of the job board. */
export const NEW_GRAD_EMPLOYERS = EMPLOYERS_FILE.employers.filter((e) => !!e.hqState)
export const NEW_GRAD_CHECKED = EMPLOYERS_FILE.checked
export const NEW_GRAD_MIN_OPENINGS = EMPLOYERS_FILE.minOpenings

// Held 6 hours per server instance: the figure is rebuilt monthly, and the workforce board pages read it too.
const load = memoTtl(6 * 60 * 60_000, () => 'all', () => readBoardFigure<{ builtAt: string; metros: MetroStat[] }>('metro-stats'))
export const loadMetroStats = (): Promise<{ builtAt: string; metros: MetroStat[] } | null> => load().catch(() => null)

/** The metro each remote-worker program place sits in, from the relocation snapshot (one BoardFigure row, held an hour per
 *  instance by its store). An empty map before the snapshot carries metro codes: the programs then count for their state only. */
export async function remoteMetroOf(): Promise<(slug: string) => { cbsa: string; name: string } | null> {
  const snap = await getRelocateSnapshot()
  const by = new Map((snap?.areas ?? []).flatMap((a) => (a.areaKind === 'metro' && a.cbsa ? [[a.slug, { cbsa: a.cbsa, name: a.areaName.replace(/ metro area$/, '') }] as const] : [])))
  return (slug) => by.get(slug) ?? null
}

/** Where an area stands on the place rankings: its metro (the one holding at least half of its counties), else, statewide or
 *  outside a metro, its state. Null when it is on no list. */
export async function areaPlaceStandings(area: { state: string; fips: string[]; statewide?: boolean }): Promise<{ metro: string | null; standings: PlaceStanding[] } | null> {
  const [metros, remote] = await Promise.all([loadMetroStats().then((x) => x?.metros ?? []), remoteMetroOf()])
  const metro = area.statewide ? null : metroForCounties(area.fips, metros)
  const standings = placeStandings({ metro, state: area.state }, PLACE_PROGRAMS, metros, metroName, NEW_GRAD_EMPLOYERS, remote)
  return standings.length ? { metro: metro ? metro.name : null, standings } : null
}

/** A workforce board's, job center's or economic development organization's area on the place rankings. */
export const orgPlaceStandings = (p: OrgPage) =>
  areaPlaceStandings({ state: p.row.state, statewide: p.area.statewide, fips: p.area.counties.map((c) => c.fips).filter((f): f is string => !!f) })

// A job page's place: held per city and state for 6 hours per instance (job pages are the busiest pages; the standings are nine list
// rankings worked out from held data, so no database read, only the shared 'metro-stats' row above).
const cityStandings = memoTtl(
  6 * 60 * 60_000,
  (city: string, state: string) => `${city.toLowerCase()}|${state}`,
  async (city: string, state: string) => {
    const [metros, remote] = await Promise.all([loadMetroStats().then((x) => x?.metros ?? []), remoteMetroOf()])
    const metro = metroForCity(city, state, metros)
    const standings = placeStandings({ metro, state }, PLACE_PROGRAMS, metros, metroName, NEW_GRAD_EMPLOYERS, remote)
    return standings.length ? { metro: metro ? metro.name : null, standings } : null
  },
)
/** Where a job's city stands on the place rankings: its metro when the city is one a metro is named for, else its state. */
export const cityPlaceStandings = (city: string | null | undefined, state: string): Promise<{ metro: string | null; standings: PlaceStanding[] } | null> =>
  cityStandings(city ?? '', state.toUpperCase()).catch(() => null)
