// Remote-worker relocation programs for one place's page: those whose area (the metro, or the county outside a metro) holds the
// place's county, and the rest in the same state. Pure: the page passes the snapshot's areas in.

import type { RelocateProgram } from '@/lib/relocate/programs'
import type { RelocateArea } from '@/lib/relocate/score'

const byCash = (a: RelocateProgram, b: RelocateProgram) => (b.cash ?? 0) - (a.cash ?? 0) || (b.value ?? 0) - (a.value ?? 0) || a.place.localeCompare(b.place)

export function remoteProgramsFor(place: { state: string; fips: string | null }, programs: RelocateProgram[], areas: Pick<RelocateArea, 'slug' | 'counties'>[]): { here: RelocateProgram[]; inState: RelocateProgram[] } {
  const counties = new Map(areas.map((a) => [a.slug, a.counties ?? []]))
  const isHere = (p: RelocateProgram) => !!place.fips && ((counties.get(p.slug) ?? []).includes(place.fips) || p.fips === place.fips)
  const inState = programs.filter((p) => p.st === place.state)
  return { here: inState.filter(isHere).sort(byCash), inState: inState.filter((p) => !isHere(p)).sort(byCash) }
}
