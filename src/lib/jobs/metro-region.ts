import { feedPlace } from '@/lib/jobs/feed-place'
import { placeKeys } from '@/lib/workforce/places'
import placeCounty from '@/lib/workforce/data/place-county.json'
import metroRegions from '@/lib/jobs/data/metro-regions.json'
import type { FeedRegion } from '@/lib/jobs/regional-employer-feed'

// The metros the multi-metro employer feed covers (scripts/metros/build_metros.py → data/metro-regions.json): the 100
// largest CBSAs and every CBSA named on a published ranking list of metro areas or cities. A metro is its counties (Census
// CBSA delineation, 2023). A job is in a metro when its location names a town (feedPlace: "Austin, TX", "Seattle, WA,
// United States") whose county (place-county.json) is one of the metro's. The Louisville pilot keeps its own town list
// (regional-employer-boards.ts); everything else reads metros this way. No database access.

export interface MetroRegion {
  cbsa: string
  name: string
  counties: string[]
  population: number
  why: string[]
  /** Job openings, all occupations (JOLTS state openings x the metro's share of state employment). */
  openings: number
  degreeShare: number
  wcShare: number
  /** Openings in occupations that typically need a bachelor's or more: the 50% goal is measured against this. */
  degreeOpenings: number
  wcOpenings: number
  /** Our board's white-collar openings in the metro at the last rankings build (metro-stats). */
  boardWcOpenings: number | null
}

const PLACES = placeCounty as Record<string, string>
export const METROS: MetroRegion[] = (metroRegions as unknown as { metros: MetroRegion[] }).metros
const BY_CBSA = new Map(METROS.map((m) => [m.cbsa, m]))
const CBSA_OF_COUNTY = new Map(METROS.flatMap((m) => m.counties.map((f) => [f, m.cbsa] as const)))

export const metroByCbsa = (cbsa: string): MetroRegion | null => BY_CBSA.get(cbsa) ?? null

/** The town, state, county and covered metro a job location names; null when it names no known town in a covered metro. */
export function metroPlace(location: string | null | undefined): { city: string; state: string; county: string; cbsa: string } | null {
  const p = feedPlace(location)
  if (!p) return null
  for (const k of placeKeys(p.city)) {
    const county = PLACES[`${p.state}|${k}`]
    const cbsa = county ? CBSA_OF_COUNTY.get(county) : undefined
    if (county && cbsa) return { ...p, county, cbsa }
  }
  return null
}

/** The feed region for one metro: the place test and the town stored on the row. */
export function metroFeedRegion(cbsa: string): FeedRegion {
  const inMetro = (location: string | null | undefined) => metroPlace(location)?.cbsa === cbsa
  return {
    id: cbsa,
    inRegion: inMetro,
    place: (location) => {
      const p = metroPlace(location)
      return p && p.cbsa === cbsa ? { city: p.city, state: p.state } : null
    },
  }
}

/**
 * A national employer's list, read once, split by covered metro (never one read per metro): each item goes to the metro its
 * location names; items in no covered metro are dropped.
 */
export function splitByMetro<T>(items: T[], locationOf: (item: T) => string | null | undefined): Map<string, T[]> {
  const out = new Map<string, T[]>()
  for (const it of items) {
    const cbsa = metroPlace(locationOf(it))?.cbsa
    if (!cbsa) continue
    const list = out.get(cbsa)
    if (list) list.push(it)
    else out.set(cbsa, [it])
  }
  return out
}
