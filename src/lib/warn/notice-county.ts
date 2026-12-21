// The county a layoff notice is in, from the place its filing names, for states whose filings give a town and no county (Indiana
// writes "Charlestown", "Indianapolis & Yorktown"). Pure: the caller hands in the Census places (GeoPlace rows) for the towns'
// keys; the bundled place list (place-county.json, larger towns only) is the fallback. Stored as WARN filings name counties
// elsewhere ("Clark", as Kentucky's say "Jefferson"), so the region matching that reads WarnNotice.county by name
// (org-feed-rules.ts, org-context-data.ts) finds it.

import placeCountyJson from '@/lib/workforce/data/place-county.json'
import countyNamesJson from '@/lib/notifications/data/county-names.json'
import { cityFromAddress, placeKeys } from '@/lib/workforce/places'

const PLACES = placeCountyJson as Record<string, string>
const COUNTY_NAMES = countyNamesJson as Record<string, string>

/** "St. Joseph County" → "St. Joseph": a Census county name as WARN filings write a county. */
export const countyFromCensusName = (name: string) => name.replace(/\s+(County|Parish|Borough)$/i, '').trim()

/**
 * The towns a notice's place text names, or null when it names none we should place: "Statewide", "Nationwide", "Lake and Porter
 * Counties" (two counties is not one county). A street address gives its city.
 */
export function noticeTowns(state: string | null | undefined, place: string | null | undefined): string[] | null {
  if (!state || !place) return null
  const st = state.toUpperCase()
  const text = place.replace(/\s+/g, ' ').trim()
  if (!text || /\b(statewide|nationwide|various|multiple|counties|county|remote)\b/i.test(text)) return null
  const city = cityFromAddress(text, st)
  const towns = city ? [city] : text.split(/\s*(?:,|&|\band\b|;|\/)\s*/i).map((t) => t.trim()).filter(Boolean)
  return towns.length ? towns : null
}

/** Every key a GeoPlace row may be filed under for these towns (GeoPlace.nameKey), for the caller's one read. */
export const townKeys = (towns: string[]) => [...new Set(towns.flatMap((t) => placeKeys(t)))]

export interface PlaceRow { nameKey: string; name: string; county: string | null }

/** One town's county name: the Census places with its key (townships left out: many share a name), when they agree on one. */
function townCounty(state: string, town: string, rows: PlaceRow[]): string | null {
  const keys = new Set(placeKeys(town))
  const counties = new Set(rows.filter((r) => keys.has(r.nameKey) && r.county && !/\btownship$/i.test(r.name)).map((r) => countyFromCensusName(r.county!)))
  if (counties.size === 1) return [...counties][0]
  if (counties.size > 1) return null
  for (const k of keys) {
    const fips = PLACES[`${state}|${k}`]
    const named = fips ? COUNTY_NAMES[fips] : null
    if (named) {
      const [s, key] = named.split('|')
      if (s === state && key) return key.charAt(0).toUpperCase() + key.slice(1)
    }
  }
  return null
}

/**
 * The county a notice's place names, or null. A list of towns ("Avon, Brownsburg, Indianapolis") counts only when every town is
 * in the same county; a town we cannot place gives null, never a guess.
 */
export function noticeCounty(state: string | null | undefined, place: string | null | undefined, rows: PlaceRow[]): string | null {
  const towns = noticeTowns(state, place)
  if (!towns || !state) return null
  const st = state.toUpperCase()
  const found = new Set<string>()
  for (const t of towns) {
    const c = townCounty(st, t, rows)
    if (!c) return null
    found.add(c.toLowerCase().replace(/[^a-z]/g, ''))
    if (found.size > 1) return null
  }
  return townCounty(st, towns[0], rows)
}
