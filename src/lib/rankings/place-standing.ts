// Where one area stands on the place rankings (src/lib/rankings/place-lists.ts), for a workforce board's public page: its metro on
// every list it appears on, or its state on the program lists when the board is statewide or outside a metro. Pure.

import type { MetroStat } from '@/lib/rankings/metro-places'
import { mostlyInside, type PlaceProgram } from '@/lib/workforce/peer-compare'
import { PLACE_LISTS, placeListPath, rankEmployerPlaces, rankMetric, rankProgramPlaces, rankRemotePlaces, remoteWorkerPrograms, type NewGradEmployer } from '@/lib/rankings/place-lists'

/** "Laid off per 1,000" → "laid off per 1,000"; an acronym ("AI exposure") stays as it is. */
const lowerFirst = (x: string) => (/^[A-Z][a-z]/.test(x) ? x.charAt(0).toLowerCase() + x.slice(1) : x)

export interface PlaceStanding { slug: string; href: string; list: string; rank: number; of: number; unit: 'metros' | 'states'; detail: string }

/** The metro holding at least half of the area's counties (the one holding the most), else null. */
export function metroForCounties(fips: string[], metros: MetroStat[]): MetroStat | null {
  if (!fips.length) return null
  let best: MetroStat | null = null, hit = 0
  for (const m of metros) {
    const inside = new Set(m.counties)
    if (!mostlyInside(fips, inside)) continue
    const n = fips.filter((f) => inside.has(f)).length
    if (n > hit) { best = m; hit = n }
  }
  return best
}

const cityKey = (x: string) => x.toLowerCase().replace(/^(st\.?|saint)\s+/, 'st ').replace(/[^a-z ]/g, '').replace(/\s+/g, ' ').trim()

/** The metro a city names: one whose title lists the city among its principal cities ("Louisville/Jefferson County", KY-IN, holds
 *  Louisville) and whose states include the city's. Suburbs a title does not name get no metro (their state's rank stands in). */
export function metroForCity(city: string | null | undefined, state: string | null | undefined, metros: MetroStat[]): MetroStat | null {
  if (!city || !state) return null
  const want = cityKey(city)
  if (!want) return null
  const st = state.toUpperCase()
  for (const m of metros) {
    if (!String(m.states ?? '').split('-').includes(st)) continue
    if (m.name.split(/[-/]/).some((c) => cityKey(c) === want)) return m
  }
  return null
}

export function placeStandings(area: { metro: MetroStat | null; state: string }, programs: PlaceProgram[], metros: MetroStat[], metroName: (cbsa: string) => string | null, employers: NewGradEmployer[] = [], remoteMetroOf: (slug: string) => { cbsa: string; name: string } | null = () => null): PlaceStanding[] {
  const out: PlaceStanding[] = []
  const { metro, state } = area
  for (const l of PLACE_LISTS) {
    if (l.kind === 'programs') {
      const { metros: mr, states: sr } = rankProgramPlaces(l, programs, metroName)
      const m = metro ? mr.find((r) => r.key === metro.cbsa) : undefined
      const s = !m ? sr.find((r) => r.key === state) : undefined
      const r = m ?? s
      if (!r) continue
      out.push({ slug: l.slug, href: placeListPath(l.slug), list: l.h1, rank: r.rank, of: (m ? mr : sr).length, unit: m ? 'metros' : 'states', detail: `${r.count} program${r.count === 1 ? '' : 's'}${m ? '' : ` in ${r.place}`}` })
    } else if (l.kind === 'remote') {
      const { metros: mr, states: sr } = rankRemotePlaces(remoteWorkerPrograms(), remoteMetroOf)
      const m = metro ? mr.find((r) => r.key === metro.cbsa) : undefined
      const s = !m ? sr.find((r) => r.key === state) : undefined
      const r = m ?? s
      if (!r) continue
      const names = r.programs.slice(0, 3).map((p) => (m ? p.program : `${p.program} (${p.place})`)).join(', ')
      out.push({ slug: l.slug, href: placeListPath(l.slug), list: l.h1, rank: r.rank, of: (m ? mr : sr).length, unit: m ? 'metros' : 'states', detail: `${r.count} program${r.count === 1 ? '' : 's'}: ${names}${r.count > 3 ? ' and more' : ''}` })
    } else if (l.kind === 'employers') {
      const { metros: mr, states: sr } = rankEmployerPlaces(employers)
      const m = metro ? mr.find((r) => r.key === metro.cbsa) : undefined
      const s = !m ? sr.find((r) => r.key === state) : undefined
      const r = m ?? s
      if (!r) continue
      const names = r.employers.slice(0, 3).map((e) => e.name).join(', ')
      out.push({ slug: l.slug, href: placeListPath(l.slug), list: l.h1, rank: r.rank, of: (m ? mr : sr).length, unit: m ? 'metros' : 'states', detail: `${r.count} employer${r.count === 1 ? '' : 's'} based ${m ? 'here' : `in ${r.place}`}: ${names}${r.count > 3 ? ' and more' : ''}` })
    } else if (metro) {
      const rows = rankMetric(l, metros, Infinity)
      const r = rows.find((x) => x.cbsa === metro.cbsa)
      if (r) out.push({ slug: l.slug, href: placeListPath(l.slug), list: l.h1, rank: r.rank, of: rows.length, unit: 'metros', detail: `${l.show(r.value)} ${lowerFirst(l.valueLabel)}` })
    }
  }
  return out
}
