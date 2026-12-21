// Remote-worker relocation programs for one place's page: those whose area (the metro, or the county outside a metro) holds the
// place's county, and the rest in the same state. Pure: the page passes the snapshot's areas in.

import type { RelocateProgram } from '@/lib/relocate/programs'
import type { RelocateArea } from '@/lib/relocate/score'

const byCash = (a: RelocateProgram, b: RelocateProgram) => (b.cash ?? 0) - (a.cash ?? 0) || (b.value ?? 0) - (a.value ?? 0) || a.place.localeCompare(b.place)

/** `fips` is the place's county, or every county of its metro (a job page knows the metro, not the county). */
export function remoteProgramsFor(place: { state: string; fips: string | string[] | null }, programs: RelocateProgram[], areas: Pick<RelocateArea, 'slug' | 'counties'>[]): { here: RelocateProgram[]; inState: RelocateProgram[] } {
  const counties = new Map(areas.map((a) => [a.slug, a.counties ?? []]))
  const want = new Set(place.fips == null ? [] : Array.isArray(place.fips) ? place.fips : [place.fips])
  const isHere = (p: RelocateProgram) => (counties.get(p.slug) ?? []).some((f) => want.has(f)) || (!!p.fips && want.has(p.fips))
  const inState = programs.filter((p) => p.st === place.state)
  return { here: inState.filter(isHere).sort(byCash), inState: inState.filter((p) => !isHere(p)).sort(byCash) }
}
