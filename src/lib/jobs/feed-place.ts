import { US_STATES } from '@/lib/constants/us-states'
import { placeKeys } from '@/lib/workforce/places'
import placeCounty from '@/lib/workforce/data/place-county.json'

// The town and state of a government feed's job, from the location it gives ("Louisville, KY", "Seattle, WA, WA, United
// States", "Augusta, Maine", "AUSTIN, TX"), stored as locationCity / locationState so the job counts on its place's pages
// and in region counts (owner approved 2026-12-10). Only a town found in the bundled place list (place-county.json, the
// same list the county counts use) is taken; a county, a campus, "Statewide" or "Location Negotiable" is not a town.
// No database access.

const BY_NAME = new Map(US_STATES.map((s) => [s.name.toLowerCase(), s.code]))
const CODES = new Set(US_STATES.map((s) => s.code))
const PLACES = placeCounty as Record<string, string>
const NOT_A_TOWN = /\b(county|counties|statewide|various|throughout|campus|remote|negotiable|multiple|island|region|area|locations?|nationwide|district of|parish|borough of|township of)\b|\d/i

function stateOf(raw: string): string | null {
  const t = raw.trim()
  if (/^[A-Za-z]{2}$/.test(t) && CODES.has(t.toUpperCase())) return t.toUpperCase()
  return BY_NAME.get(t.toLowerCase()) ?? null
}

const tidy = (city: string) => (city === city.toUpperCase() ? city.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase()) : city)

/** The job's town and state when its location names a known town; null otherwise. */
export function feedPlace(location: string | null | undefined): { city: string; state: string } | null {
  const parts = (location ?? '').split(',').map((p) => p.trim()).filter((p) => p && !/^(united states( of america)?|usa|us)$/i.test(p))
  if (parts.length < 2) return null
  const city = parts[0]
  const state = stateOf(parts[1].replace(/\s+\d{5}(-\d{4})?$/, ''))
  if (!state || !city || NOT_A_TOWN.test(city) || city.length > 40) return null
  if (!placeKeys(city).some((k) => PLACES[`${state}|${k}`])) return null
  return { city: tidy(city), state }
}
