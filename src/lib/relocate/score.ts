// The overall score for the cities-that-pay-you-to-move list, the size label, and "similar places". Pure: no database, so every rule
// is unit-tested. The stored snapshot (build.ts) holds each area's figures; the program terms come from programs.ts at render time,
// so a corrected amount or status changes the ranking without a rebuild.

import { RELOCATE_PROGRAMS, type ProgramStatus, type RelocateProgram } from '@/lib/relocate/programs'

/** One program place's area figures, as the monthly build stores them. */
export interface RelocateArea {
  slug: string
  /** "Tulsa, OK metro area" or "Randolph County, WV". */
  areaName: string
  areaKind: 'metro' | 'county'
  /** The metro's CBSA code (metro areas only; missing in snapshots built before 2026-12-20). */
  cbsa?: string | null
  /** The area's county FIPS codes (the metro's counties, or the one county); missing in snapshots built before 2026-12-20. */
  counties?: string[]
  population: number | null
  /** Population change 2020 to 2024, percent. */
  populationChangePct: number | null
  /** Open jobs we track in the area, every kind of job. */
  openings: number
  /** Share of those openings that are remote or hybrid, 0 to 1 (null under 30 openings). */
  flexShare: number | null
  /** The most common kinds of job open, with their counts. */
  topJobs: { label: string; n: number }[]
  /** The largest industries by private-sector jobs, with their share of jobs (0 to 1). */
  topIndustries: { label: string; share: number }[]
  /** Median white-collar wage (BLS OEWS); metro areas only. */
  payMed: number | null
  /** Price level, US = 100 (BEA regional price parity); the state's where the county is outside a metro. */
  rpp: number | null
  costBasis: 'metro' | 'state' | null
  home: number | null
  rent: number | null
  /** Estimated white-collar unemployment rate, percent. */
  wcUnemp: number | null
  /** Metro areas most like this one in size, prices and the kind of work people do. */
  similar: string[]
  /** The public workforce board that serves the county. */
  board: { id: string; name: string; href: string } | null
  /** The place page for the city, when there is one. */
  placeHref: string | null
}

/** Bump when the build changes what it stores: the hourly rankings-refresh cron rebuilds a snapshot with an older method. */
/** Each place's newest openings (up to 60), for the list page's résumé check: stored as BoardFigure "relocate-titles". */
export interface RelocateTitles { builtAt: string; bySlug: Record<string, { id: string; title: string; company: string; city: string | null }[]> }

export const RELOCATE_METHOD = '2026-12-20b'

export interface RelocateSnapshot { builtAt: string; method?: string; areas: RelocateArea[] }

export interface ScorePart { key: 'money' | 'jobs' | 'cost' | 'flex' | 'market' | 'status'; label: string; weight: number; score: number; known: boolean }

export interface RankedPlace { rank: number; program: RelocateProgram; area: RelocateArea | null; score: number; parts: ScorePart[]; openingsPer1k: number | null }

export const WEIGHTS: Record<ScorePart['key'], { label: string; weight: number; what: string }> = {
  money: { label: 'Money to move', weight: 35, what: 'Cash paid to the person, on a fixed scale: any money scores at least 40, rising to 100 at $15,000 or more; a package paid only in perks counts at half its value; a place that recruits newcomers without money scores 0 here.' },
  jobs: { label: 'Open jobs', weight: 20, what: 'Open jobs we track in the area per 1,000 residents.' },
  cost: { label: 'Cost of living', weight: 15, what: 'Local prices against the national average (BEA regional price parity; the state figure outside metro areas). Lower is better.' },
  flex: { label: 'Remote and hybrid jobs', weight: 10, what: 'Share of the area\'s open jobs that are remote or hybrid.' },
  market: { label: 'Job market', weight: 10, what: 'Estimated unemployment rate for professional jobs. Lower is better.' },
  status: { label: 'Program open now', weight: 10, what: 'Open (or, for a talent program, recruiting now) scores full marks, a waitlist half, a program whose page did not say it is open a quarter, a closed one nothing.' },
}

const STATUS_SCORE: Record<ProgramStatus, number> = { open: 100, active: 100, waitlist: 50, unconfirmed: 25, closed: 0 }

/** Money on a fixed scale, not a percentile, so every paying place stays clearly above every place that pays nothing. */
export const moneyScore = (money: number): number => (money <= 0 ? 0 : Math.round(40 + 60 * Math.min(1, money / 15_000)))

/** The money a program is worth for ranking: its cash, else half the value of a perks-only package. */
export const moneyOf = (p: Pick<RelocateProgram, 'cash' | 'value'>): number => p.cash ?? (p.value != null ? p.value / 2 : 0)

export const openingsPer1k = (a: RelocateArea | null): number | null => (a && a.population && a.population > 0 ? (a.openings / a.population) * 1000 : null)

/** Percentile rank of each value among the known ones, 0 (worst) to 100 (best); ties share the average rank. Null stays null. */
export function percentileScores(values: (number | null)[], lowerIsBetter = false): (number | null)[] {
  const known = values.filter((v): v is number => v != null && Number.isFinite(v))
  if (known.length < 2) return values.map((v) => (v == null ? null : 50))
  return values.map((v) => {
    if (v == null || !Number.isFinite(v)) return null
    const below = known.filter((x) => (lowerIsBetter ? x > v : x < v)).length
    const equal = known.filter((x) => x === v).length
    return Math.round(((below + (equal - 1) / 2) / (known.length - 1)) * 100)
  })
}

/**
 * Ranks every program place. Each part is a percentile among the listed places; a part with no figure for a place scores the
 * middle (50) and is marked unknown, so a missing figure neither lifts nor buries a place. The overall score is the weighted mean.
 */
export function rankPlaces(snapshot: RelocateSnapshot | null, programs: RelocateProgram[] = RELOCATE_PROGRAMS): RankedPlace[] {
  const areaOf = new Map((snapshot?.areas ?? []).map((a) => [a.slug, a]))
  const rows = programs.map((program) => ({ program, area: areaOf.get(program.slug) ?? null }))
  const raw: Record<ScorePart['key'], (number | null)[]> = {
    money: rows.map((r) => moneyScore(moneyOf(r.program))),
    jobs: percentileScores(rows.map((r) => openingsPer1k(r.area))),
    cost: percentileScores(rows.map((r) => r.area?.rpp ?? null), true),
    flex: percentileScores(rows.map((r) => r.area?.flexShare ?? null)),
    market: percentileScores(rows.map((r) => r.area?.wcUnemp ?? null), true),
    status: rows.map((r) => STATUS_SCORE[r.program.status]),
  }
  const total = Object.values(WEIGHTS).reduce((s, w) => s + w.weight, 0)
  const scored = rows.map((r, i) => {
    const parts: ScorePart[] = (Object.keys(WEIGHTS) as ScorePart['key'][]).map((key) => {
      const v = raw[key][i]
      return { key, label: WEIGHTS[key].label, weight: WEIGHTS[key].weight, score: v ?? 50, known: v != null }
    })
    const score = Math.round(parts.reduce((s, p) => s + p.score * p.weight, 0) / total)
    return { ...r, score, parts, openingsPer1k: openingsPer1k(r.area) }
  })
  scored.sort((a, b) => b.score - a.score || moneyOf(b.program) - moneyOf(a.program) || a.program.place.localeCompare(b.program.place))
  return scored.map((r, i) => ({ ...r, rank: i + 1 }))
}

/** "Large metro", "Mid-size metro", "Small metro", "Small town or rural county". */
export function sizeLabel(a: Pick<RelocateArea, 'areaKind' | 'population'> | null): string {
  if (!a || a.population == null) return 'Size not known'
  if (a.areaKind === 'county') return 'Small town or rural county'
  if (a.population >= 1_000_000) return 'Large metro'
  if (a.population >= 250_000) return 'Mid-size metro'
  return 'Small metro'
}

/** A metro's figures for the "similar places" comparison. */
export interface SimilarInput { cbsa: string; name: string; population: number; rpp: number | null; wcShare: number | null; payMed: number | null }

/**
 * The metros nearest to `target` on size (log of population), prices, the share of professional workers and their pay, each
 * scaled by its spread across all metros. Metros missing a figure are compared on the figures they have.
 */
export function similarMetros(target: Omit<SimilarInput, 'cbsa' | 'name'> & { cbsa?: string }, all: SimilarInput[], n = 3): string[] {
  const feats = (m: Omit<SimilarInput, 'cbsa' | 'name'>) => [Math.log10(Math.max(1, m.population)), m.rpp, m.wcShare, m.payMed]
  const cols = [0, 1, 2, 3].map((i) => all.map((m) => feats(m)[i]).filter((v): v is number => v != null && Number.isFinite(v)))
  const sd = cols.map((c) => {
    const mean = c.reduce((s, v) => s + v, 0) / Math.max(1, c.length)
    return Math.sqrt(c.reduce((s, v) => s + (v - mean) ** 2, 0) / Math.max(1, c.length)) || 1
  })
  // Size counts twice: a town of 20,000 is not like a metro of two million, however alike their prices.
  const weight = [2, 1, 1, 1]
  const t = feats(target)
  const dist = (m: SimilarInput) => {
    const f = feats(m)
    let sum = 0
    let used = 0
    for (let i = 0; i < 4; i++) {
      const a = t[i], b = f[i]
      if (a == null || b == null) continue
      sum += weight[i] * ((a - b) / sd[i]) ** 2
      used += weight[i]
    }
    return used ? sum / used : Infinity
  }
  return all
    .filter((m) => m.cbsa !== target.cbsa)
    .map((m) => ({ m, d: dist(m) }))
    .filter((x) => Number.isFinite(x.d))
    .sort((a, b) => a.d - b.d)
    .slice(0, n)
    .map((x) => x.m.name)
}

/** "12% below US", "US average", "Not known". */
export function costLabel(rpp: number | null): string {
  if (rpp == null) return 'Not known'
  const d = Math.round(rpp - 100)
  return d === 0 ? 'US average' : `${Math.abs(d)}% ${d < 0 ? 'below' : 'above'} US`
}

/** "$10,000 cash", "$7,500 in perks", "Recruiting newcomers". */
export function moneyLabel(p: Pick<RelocateProgram, 'cash' | 'value'>): string {
  if (p.cash != null) return `$${p.cash.toLocaleString('en-US')}${p.cash === 0 ? '' : ' cash'}`
  if (p.value != null) return `$${p.value.toLocaleString('en-US')} in perks`
  return 'Recruiting newcomers'
}

export const LIST_SLUG = 'cities-that-pay-you-to-move'
export const LIST_PATH = `/rankings/${LIST_SLUG}`
export const placePath = (slug: string) => `${LIST_PATH}/${slug}`
