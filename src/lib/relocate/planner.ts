// The relocation planner's pure parts: which metro areas to suggest, how each one ranks under the four "Rank places by"
// choices, and the program a job seeker can actually use there. No database, so each rule is unit-tested
// (src/test/relocation-planner.test.ts). The server side is planner-server.ts.

import placeCounty from '@/lib/workforce/data/place-county.json'
import { placeKeys } from '@/lib/workforce/places'
import { countyOfProgram } from './match'
import type { RelocateProgram } from './programs'

/** A place is suggested only with at least this many open roles for the member there. */
export const MIN_OPEN = 5
/** Rows on the first view; the rest open behind "Show more places". */
export const FIRST_VIEW = 5

export type PlannerFilter = 'both' | 'standout' | 'pays' | 'cost'
export const PLANNER_FILTERS: PlannerFilter[] = ['both', 'standout', 'pays', 'cost']
/** The newest openings for the member's role sampled per place for "Where you'd stand out". */
export const STANDOUT_SAMPLE = 25
/** A place needs at least this many sampled openings to rank on stand-out. */
export const STANDOUT_MIN_SAMPLE = 10

export interface PlannerProgram {
  slug: string
  program: string
  /** What it offers, as the program page says it ("$1,000 cash and a one-year welcome program"). */
  offer: string
  /** Who can use it, in one line. */
  who: string
  cash: number | null
}

export interface PlannerPlace {
  cbsa: string
  /** "Charlotte, NC". */
  name: string
  /** The metro's first state, and every state it reaches. */
  st: string
  states: string[]
  /** Open roles for the member there, at their level and one below. */
  you: number
  /** For the partner, when they share their work with the member; null otherwise. */
  them: number | null
  /** What the member's pay buys there against home, in percent (+14 = buys 14% more). Null without price parities. */
  buys: number | null
  rentPct: number | null
  homePct: number | null
  program: PlannerProgram | null
  /** In the member's state or a state next to it. */
  near: boolean
  /** The value the "Add to my search" button sends (setSearchExpansion 'city'). */
  searchValue: string
  /** Already in the member's search. */
  added: boolean
  /** Of the newest openings for the member's role there (sampled, at most STANDOUT_SAMPLE), how many fit them strongly. */
  strong: number
  sampled: number
  /** The employer with the most strong-fit openings among them; null when none. */
  employer: string | null
  /** People working in the member's occupation there (BLS OEWS) for each open role; null when either is unknown. */
  perOpening: number | null
}

const PLACES = placeCounty as Record<string, string>
const knownPlace = (st: string, name: string) => placeKeys(name).some((k) => PLACES[`${st}|${k}`])

/**
 * A metro's main town and first state, from its Census name: "Charlotte-Concord-Gastonia, NC-SC" is Charlotte, NC;
 * "Winston-Salem, NC" stays Winston-Salem (the longest leading run of names that is a real town);
 * "Louisville/Jefferson County, KY-IN" is Louisville.
 */
export function metroTown(metroName: string): { city: string; st: string; states: string[] } {
  const [head, tail = ''] = metroName.replace(/ (Metro|Micro) Area$/, '').split(', ')
  const states = tail.split('-').map((s) => s.trim()).filter((s) => /^[A-Z]{2}$/.test(s))
  const st = states[0] ?? ''
  const first = head.split('/')[0].trim()
  const parts = first.split('-')
  for (let n = parts.length; n > 1; n--) {
    const name = parts.slice(0, n).join('-')
    if (st && knownPlace(st, name)) return { city: name, st, states }
  }
  return { city: parts[0].trim(), st, states }
}

/** Where the member lives, as people say it: "Boston, MA" for a metro area, the state's own name otherwise. */
export function homeLabel(areaName: string, isMetro: boolean): string {
  const name = areaName.replace(/ (Metro|Micro) Area$/, '')
  if (!isMetro) return name
  const t = metroTown(name)
  return t.st ? `${t.city}, ${t.st}` : name
}

/**
 * The program a person looking for work can use in a metro: open now or recruiting, and for people taking a local job or
 * anyone moving. Remote-worker tracks need a job you keep, and moving-back tracks need a past there, so neither counts.
 * Cash first, then perks, then a no-cash recruiting program.
 */
export function programsByMetro(programs: RelocateProgram[], cbsaOfCounty: (fips: string) => string | undefined): Map<string, PlannerProgram> {
  const out = new Map<string, { p: RelocateProgram; rank: number }>()
  for (const p of programs) {
    if (p.status !== 'open' && p.status !== 'active') continue
    if (!p.tracks.some((t) => t === 'local_job' || t === 'everyone')) continue
    const fips = countyOfProgram(p, PLACES)
    const cbsa = fips ? cbsaOfCounty(fips) : undefined
    if (!cbsa) continue
    const rank = (p.cash ?? 0) * 10 + (p.value ?? 0)
    const had = out.get(cbsa)
    if (!had || rank > had.rank) out.set(cbsa, { p, rank })
  }
  return new Map(
    [...out].map(([cbsa, { p }]) => [
      cbsa,
      { slug: p.slug, program: p.program, offer: p.pays.replace(/\.$/, ''), who: p.eligibility.replace(/\.$/, ''), cash: p.cash },
    ]),
  )
}

/** The ranking score for one place under a choice; null leaves the place out of that list. */
export function plannerScore(p: PlannerPlace, filter: PlannerFilter, partnered: boolean): number | null {
  if (p.you < MIN_OPEN) return null
  const jobs = Math.log1p(p.you)
  // Shrunk toward zero on a small sample, so 5 of 8 does not outrank 14 of 25.
  const share = p.sampled ? p.strong / (p.sampled + 10) : 0
  if (filter === 'standout') {
    if (p.sampled < STANDOUT_MIN_SAMPLE || p.strong === 0) return null
    // Share of openings that fit strongly (shrunk toward zero on a small sample), less a little for crowded places.
    return 100 * share - (p.perOpening ? 4 * Math.log10(p.perOpening) : 0)
  }
  if (filter === 'cost') return p.buys === null ? null : p.buys + jobs / 100
  if (filter === 'pays') return p.program ? (p.program.cash ? 1000 : 0) + p.you : null
  // Best overall: your openings first (on a log scale, so New York does not win on size alone), then how many of them
  // fit you strongly, what your pay buys, the partner's openings, and a program that recruits you.
  return 10 * jobs + 12 * share + 0.6 * (p.buys ?? 0) + (partnered && p.them !== null ? 4 * Math.log1p(p.them) : 0) + (p.program ? 3 : 0)
}

export interface PlannerToggles {
  /** Rent lower than where the member lives. */
  rentLower?: boolean
  /** In the member's state or one next to it. */
  near?: boolean
}

/** The places for one choice and set of switches, best first. */
export function rankPlaces(places: PlannerPlace[], filter: PlannerFilter, partnered: boolean, toggles: PlannerToggles = {}): PlannerPlace[] {
  return places
    .filter((p) => (!toggles.rentLower || (p.rentPct !== null && p.rentPct < 0)) && (!toggles.near || p.near))
    .map((p) => ({ p, s: plannerScore(p, filter, partnered) }))
    .filter((x): x is { p: PlannerPlace; s: number } => x.s !== null)
    .sort((a, b) => b.s - a.s || b.p.you - a.p.you)
    .map((x) => x.p)
}

type SampleRow = { title: string; companyName: string | null; location: string | null; postedAt: Date | null; createdAt: Date }

/**
 * The newest openings for one role in each metro area: rows whose title is the role (inRole), placed in a metro by their
 * location (metroOf), newest first, at most `size` per metro.
 */
export function newestByMetro<R extends SampleRow>(rows: R[], inRole: (title: string) => boolean, metroOf: (location: string | null) => string | null, size = STANDOUT_SAMPLE): Map<string, R[]> {
  const by = new Map<string, R[]>()
  for (const r of rows) {
    if (!inRole(r.title)) continue
    const cbsa = metroOf(r.location)
    if (!cbsa) continue
    const list = by.get(cbsa)
    if (list) list.push(r)
    else by.set(cbsa, [r])
  }
  const at = (r: R) => (r.postedAt ?? r.createdAt).getTime()
  for (const [cbsa, list] of by) by.set(cbsa, list.sort((a, b) => at(b) - at(a)).slice(0, size))
  return by
}

const HIDDEN_EMPLOYER = /confidential|undisclosed|not disclosed|^\s*$/i

/** How many of a place's sampled openings fit the member strongly, and the employer with the most of them. */
export function standOutOf<R extends SampleRow>(sample: R[], strong: (r: R) => boolean): { strong: number; sampled: number; employer: string | null } {
  const counts = new Map<string, number>()
  let n = 0
  for (const r of sample) {
    if (!strong(r)) continue
    n++
    const name = r.companyName?.trim()
    if (name && !HIDDEN_EMPLOYER.test(name)) counts.set(name, (counts.get(name) ?? 0) + 1)
  }
  // Most strong openings first; on a tie, the one seen first (the newest opening).
  let employer: string | null = null
  let best = 0
  for (const [name, c] of counts) if (c > best) [employer, best] = [name, c]
  return { strong: n, sampled: sample.length, employer }
}

/** "2027-03" as "March 2027"; null for anything else. */
export function moveMonthLabel(moveBy: string | null | undefined): string | null {
  const m = moveBy?.match(/^(\d{4})-(0[1-9]|1[0-2])$/)
  if (!m) return null
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, 1)).toLocaleString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' })
}
