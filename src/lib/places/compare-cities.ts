// "Louisville vs Dallas": two metro areas side by side on what a move decision turns on (what things cost, what pay is left after
// housing, how many jobs are open, layoffs, commutes, unemployment), each row saying which one comes out ahead, losses included.
// Pure and generic (any two metros); the pages list only the pairs in COMPARE_PAIRS. compare-cities-data.ts reads the figures.

export interface CityFacts {
  cbsa: string
  /** "Louisville", "Dallas": the metro's first city. */
  city: string
  /** "KY": the metro's first state. */
  state: string
  /** "Louisville/Jefferson County, KY-IN" */
  metroName: string
  /** BEA regional price parity, all items (U.S. = 100). */
  rpp: number | null
  /** Census ACS median home value and median gross rent (dollars a month). */
  home: number | null
  rent: number | null
  /** Median wage of the metro's white-collar occupations (BLS OEWS, metro-places.ts), and that pay after a year of owning the median home (payAfterLiving). */
  payMed: number | null
  payAfter: number | null
  /** White-collar openings and white-collar layoffs (WARN and announced, last 12 months) per 1,000 white-collar workers. */
  openingsPer1k: number | null
  layoffsPer1k: number | null
  /** Share of commuters who drive alone more than 30 minutes, 0 to 1. */
  longCommute: number | null
  /** Unemployment rate of all workers, percent, BLS county figures summed over the metro. */
  unemployment: { rate: number; period: string | null } | null
}

export type Winner = 'a' | 'b' | 'even'

export interface CompareRow {
  key: string
  label: string
  a: string | null
  b: string | null
  /** Null when either side has no figure. */
  winner: Winner | null
  /** Which way is better, in words ("Lower is better"). */
  better: string
  source: string
}

export const SOURCES = {
  rpp: 'Bureau of Economic Analysis, regional price parities 2024',
  housing: 'Census Bureau, American Community Survey 2020-2024',
  board: 'NextChapter job board, monthly scan of white-collar openings',
  pay: 'Bureau of Labor Statistics, Occupational Employment and Wage Statistics: the median wage of the metro’s white-collar occupations',
  payAfter: 'BLS white-collar pay (OEWS); Census home values; BEA price parities (method below)',
  layoffs: 'State WARN notices and announced layoffs, last 12 months; Census white-collar workers',
  commute: 'County Health Rankings (Census American Community Survey commuting)',
  unemployment: 'Bureau of Labor Statistics, Local Area Unemployment Statistics',
} as const

const usd = (n: number) => `$${Math.round(n).toLocaleString('en-US')}`
const usdK = (n: number) => `$${Math.round(n / 1000).toLocaleString('en-US')}k`

/**
 * Who wins on a figure. `tol` is the gap that still counts as even: a share of the larger value (relative) or points (absolute).
 */
export function judge(a: number | null, b: number | null, opts: { higherIsBetter: boolean; tol: number; relative: boolean }): Winner | null {
  if (a == null || b == null || !Number.isFinite(a) || !Number.isFinite(b)) return null
  const gap = opts.relative ? Math.abs(a - b) / Math.max(Math.abs(a), Math.abs(b), 1e-9) : Math.abs(a - b)
  if (gap <= opts.tol) return 'even'
  return a > b === opts.higherIsBetter ? 'a' : 'b'
}

const row = (r: Omit<CompareRow, 'winner'> & { va: number | null; vb: number | null; higherIsBetter: boolean; tol: number; relative: boolean }): CompareRow => ({
  key: r.key, label: r.label, better: r.better, source: r.source,
  a: r.a, b: r.b,
  winner: judge(r.va, r.vb, { higherIsBetter: r.higherIsBetter, tol: r.tol, relative: r.relative }),
})

/** The rows, A against B. A figure either side lacks shows as "No figure" and decides nothing. */
export function compareCities(a: CityFacts, b: CityFacts): CompareRow[] {
  const show = <T,>(v: T | null, f: (x: T) => string) => (v == null ? null : f(v))
  return [
    row({ key: 'pay-after', label: 'Pay left after a year of owning the median home', better: 'Higher is better', source: SOURCES.payAfter,
      a: show(a.payAfter, usd), b: show(b.payAfter, usd), va: a.payAfter, vb: b.payAfter, higherIsBetter: true, tol: 0.03, relative: true }),
    row({ key: 'cost', label: 'Cost of living (U.S. = 100)', better: 'Lower is better', source: SOURCES.rpp,
      a: show(a.rpp, (v) => v.toFixed(1)), b: show(b.rpp, (v) => v.toFixed(1)), va: a.rpp, vb: b.rpp, higherIsBetter: false, tol: 1.5, relative: false }),
    row({ key: 'home', label: 'Median home value', better: 'Lower is better', source: SOURCES.housing,
      a: show(a.home, usd), b: show(b.home, usd), va: a.home, vb: b.home, higherIsBetter: false, tol: 0.03, relative: true }),
    row({ key: 'rent', label: 'Median rent, a month', better: 'Lower is better', source: SOURCES.housing,
      a: show(a.rent, usd), b: show(b.rent, usd), va: a.rent, vb: b.rent, higherIsBetter: false, tol: 0.03, relative: true }),
    row({ key: 'pay', label: 'Median white-collar pay', better: 'Higher is better', source: SOURCES.pay,
      a: show(a.payMed, usdK), b: show(b.payMed, usdK), va: a.payMed, vb: b.payMed, higherIsBetter: true, tol: 0.03, relative: true }),
    row({ key: 'openings', label: 'Open white-collar jobs per 1,000 white-collar workers', better: 'Higher is better', source: SOURCES.board,
      a: show(a.openingsPer1k, (v) => v.toFixed(1)), b: show(b.openingsPer1k, (v) => v.toFixed(1)), va: a.openingsPer1k, vb: b.openingsPer1k, higherIsBetter: true, tol: 0.1, relative: true }),
    row({ key: 'layoffs', label: 'White-collar workers laid off per 1,000, last 12 months', better: 'Lower is better', source: SOURCES.layoffs,
      a: show(a.layoffsPer1k, (v) => v.toFixed(1)), b: show(b.layoffsPer1k, (v) => v.toFixed(1)), va: a.layoffsPer1k, vb: b.layoffsPer1k, higherIsBetter: false, tol: 0.1, relative: true }),
    row({ key: 'commute', label: 'Commuters driving alone over 30 minutes', better: 'Lower is better', source: SOURCES.commute,
      a: show(a.longCommute, (v) => `${Math.round(v * 100)}%`), b: show(b.longCommute, (v) => `${Math.round(v * 100)}%`), va: a.longCommute == null ? null : a.longCommute * 100, vb: b.longCommute == null ? null : b.longCommute * 100, higherIsBetter: false, tol: 2, relative: false }),
    row({ key: 'unemployment', label: 'Unemployment rate, all workers', better: 'Lower is better', source: SOURCES.unemployment,
      a: show(a.unemployment, (u) => `${u.rate.toFixed(1)}%`), b: show(b.unemployment, (u) => `${u.rate.toFixed(1)}%`), va: a.unemployment?.rate ?? null, vb: b.unemployment?.rate ?? null, higherIsBetter: false, tol: 0.3, relative: false }),
  ]
}

export function tally(rows: CompareRow[]): { a: number; b: number; even: number; judged: number } {
  const t = { a: 0, b: 0, even: 0, judged: 0 }
  for (const r of rows) {
    if (!r.winner) continue
    t.judged++
    t[r.winner]++
  }
  return t
}

/** Each measure in a few words, for the opening line (the table keeps the full labels and sources). */
const SHORT: Record<string, string> = {
  'pay-after': 'pay left after housing', cost: 'cost of living', home: 'home value', rent: 'rent', pay: 'white-collar pay',
  openings: 'open jobs per 1,000 workers', layoffs: 'layoffs per 1,000 workers', commute: 'commute', unemployment: 'unemployment',
}
/** The table's order, with the first city's usual strengths first: what things cost, then jobs, then the rest. */
const LINE_ORDER = ['cost', 'home', 'rent', 'openings', 'layoffs', 'commute', 'pay', 'pay-after', 'unemployment']
const listOf = (xs: string[]) => (xs.length <= 2 ? xs.join(' and ') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`)

/**
 * The opening line: the first city's wins named first (the page is about moving there), then the second city's, losses included, and
 * the tally. Every win is named so the hero never leaves one out.
 */
export function verdictLine(a: CityFacts, b: CityFacts, rows: CompareRow[]): string {
  const t = tally(rows)
  if (t.judged === 0) return `We do not have enough figures yet to set ${a.city} against ${b.city}.`
  const sorted = [...rows].sort((x, y) => LINE_ORDER.indexOf(x.key) - LINE_ORDER.indexOf(y.key))
  const short = (r: CompareRow) => SHORT[r.key] ?? r.label.charAt(0).toLowerCase() + r.label.slice(1)
  const aWins = sorted.filter((r) => r.winner === 'a').map(short)
  const bWins = sorted.filter((r) => r.winner === 'b').map(short)
  const score = t.a > t.b ? `${a.city} comes out ahead on ${t.a} of ${t.judged} measures` : t.b > t.a ? `${b.city} comes out ahead on ${t.b} of ${t.judged} measures` : `${a.city} and ${b.city} split the ${t.judged} measures`
  const parts: string[] = []
  if (aWins.length) parts.push(`${a.city} wins on ${listOf(aWins)}.`)
  if (bWins.length) parts.push(`${b.city} wins on ${listOf(bWins)}.`)
  return [...parts, `${score}.`].join(' ')
}

// ── Addresses ────────────────────────────────────────────────────────────

/** "Louisville/Jefferson County, KY-IN" → { city: "Louisville", state: "KY" }. */
export function metroCity(name: string): { city: string; state: string } {
  const clean = name.replace(/ (Metro|Micro) Area$/, '')
  const i = clean.lastIndexOf(', ')
  const cities = i >= 0 ? clean.slice(0, i) : clean
  const states = i >= 0 ? clean.slice(i + 2) : ''
  return { city: cities.split(/[-–]/)[0].replace(/\/.*$/, '').trim(), state: states.split('-')[0].trim() }
}

const slugify = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

/** "louisville-ky", "dallas-tx", "washington-dc". */
export function metroSlug(name: string): string {
  const { city, state } = metroCity(name)
  return slugify(`${city} ${state}`)
}

export const COMPARE_PATH = '/rankings/places/compare'
export const comparePath = (aSlug: string, bSlug: string) => `${COMPARE_PATH}/${aSlug}-vs-${bSlug}`

/** "louisville-ky-vs-dallas-tx" → ["louisville-ky", "dallas-tx"]; null for anything else. */
export function parsePair(pair: string): [string, string] | null {
  const m = /^([a-z0-9-]+?)-vs-([a-z0-9-]+)$/.exec(pair)
  if (!m || m[1] === m[2]) return null
  return [m[1], m[2]]
}

/** The pairs we publish (and list in the sitemap): Louisville against the markets One Louisville recruits from. CBSA codes. */
export const LOUISVILLE_CBSA = '31140'
export const COMPARE_MARKETS = ['19100', '34980', '16980', '12060', '26420', '47900', '19740', '26900', '17140', '18140'] as const
export const COMPARE_PAIRS: [string, string][] = COMPARE_MARKETS.map((m) => [LOUISVILLE_CBSA, m])
