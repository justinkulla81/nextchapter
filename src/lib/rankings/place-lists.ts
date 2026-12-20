// Public rankings of places (/rankings/places/<slug>): which states and large metros court data centers, fund AI work, court
// AI talent, help small businesses and pay for AI training, from the place research (src/lib/workforce/data/place-programs.json),
// and which metros are losing white-collar jobs, lose the most workers to layoffs and whose open jobs are most exposed to AI,
// from the metro figures (BoardFigure 'metro-stats'). Pure: the page passes the data in.

import type { MetroStat } from '@/lib/rankings/metro-places'
import { eligible } from '@/lib/rankings/metro-places'
import { livePlaces, type PlaceCategory, type PlaceProgram } from '@/lib/workforce/peer-compare'
import { stateName } from '@/lib/seo/states'
import { RELOCATE_PROGRAMS, type RelocateProgram } from '@/lib/relocate/programs'

export const PLACES_PATH = '/rankings/places'
export const placeListPath = (slug: string) => `${PLACES_PATH}/${slug}`

interface ProgramList {
  kind: 'programs'
  slug: string
  title: string
  h1: string
  /** What the list counts, one sentence. */
  what: string
  pick: (xs: PlaceProgram[]) => PlaceProgram[]
  /** Order places by named dollars first (funding lists) rather than by the number of programs. */
  byDollars?: boolean
  /** Lists only metros (college programs are local by nature). */
  metrosOnly?: boolean
}

interface MetricList {
  kind: 'metric'
  slug: string
  title: string
  h1: string
  what: string
  valueLabel: string
  value: (m: MetroStat) => number | null
  show: (v: number) => string
  /** Largest first, or smallest first. */
  order: 'desc' | 'asc'
  keep?: (v: number) => boolean
  extra?: { label: string; value: (m: MetroStat) => number | null; show: (v: number) => string }
}

interface EmployerList {
  kind: 'employers'
  slug: string
  title: string
  h1: string
  what: string
}

interface RemoteList {
  kind: 'remote'
  slug: string
  title: string
  h1: string
  what: string
}

export type PlaceList = ProgramList | MetricList | EmployerList | RemoteList

const pct1 = (v: number) => `${(v * 100).toFixed(1)}%`
const pct0 = (v: number) => `${Math.round(v * 100)}%`
const signed = (v: number) => `${v >= 0 ? '+' : '−'}${Math.abs(v * 100).toFixed(1)}%`
const cats = (c: PlaceCategory[]) => (xs: PlaceProgram[]) => livePlaces(xs, c)

export const PLACE_LISTS: PlaceList[] = [
  {
    kind: 'programs', slug: 'places-attracting-data-centers', title: 'States and cities attracting data centers, and what they offer',
    h1: 'States and cities attracting data centers',
    what: 'Sales and use tax exemptions on servers and equipment, property tax breaks, power deals and local data center programs, read on each program\'s own page. A state that has paused or ended its break is noted but not counted.',
    pick: cats(['DATA_CENTER']),
  },
  {
    kind: 'programs', slug: 'places-funding-ai-innovation', title: 'States and cities funding AI innovation: AI grants, funds and hubs',
    h1: 'Places with funding and grants for AI innovation',
    what: 'State and city AI funds, AI grant programs and challenges, and federal designations placed there (EDA Tech Hubs, NSF AI Institutes and Regional Innovation Engines), ordered by the money named.',
    pick: cats(['AI_FUNDING']), byDollars: true,
  },
  {
    kind: 'programs', slug: 'places-attracting-ai-talent-and-investment', title: 'Cities and states attracting AI talent and investment',
    h1: 'Places attracting AI talent and investment',
    what: 'Programs that recruit or keep AI and tech workers (fellowships, tech talent relocation, AI talent pipelines) and programs that put money into AI companies and research.',
    pick: cats(['AI_TALENT', 'AI_FUNDING']),
  },
  {
    kind: 'programs', slug: 'places-with-small-business-incentives', title: 'Cities and states with the most incentives for small businesses and startups',
    h1: 'Places courting small businesses and startups',
    what: 'Small business grants, microloans and loan funds, storefront grants, startup funds and startup tax credits run by cities, counties, regions and states.',
    pick: cats(['SMALL_BUSINESS']),
  },
  {
    kind: 'programs', slug: 'cities-with-the-most-ai-training-at-colleges', title: 'Cities whose colleges offer the most AI training for working adults',
    h1: 'Cities with the most AI retraining at local colleges',
    what: 'AI certificates, bootcamps and continuing-education courses for working adults at the metro\'s community colleges and universities.',
    pick: (xs) => livePlaces(xs, ['AI_RETRAINING']).filter((p) => p.sponsorType === 'COLLEGE'), metrosOnly: true,
  },
  {
    kind: 'programs', slug: 'places-sponsoring-white-collar-ai-retraining', title: 'Who pays for AI retraining for professionals: cities, states and employers',
    h1: 'Places that sponsor AI retraining for white-collar workers',
    what: 'AI training for office and professional workers paid for by a state, city, county, workforce board, employer or foundation. Training aimed at trades and manufacturing is left out.',
    pick: (xs) => livePlaces(xs, ['AI_RETRAINING']).filter((p) => p.sponsorType !== 'COLLEGE' && p.whiteCollar === true),
  },
  {
    kind: 'remote', slug: 'places-recruiting-remote-workers-to-move-there', title: 'Places recruiting remote workers to move there, by state and metro',
    h1: 'Places recruiting remote workers to move there',
    what: 'Cities, counties and regions that offer people who keep a remote job cash, perks or help to move there (Tulsa Remote, Ascend WV and the like), read on each program\'s own page. Closed programs are left out.',
  },
  {
    kind: 'employers', slug: 'cities-where-employers-hiring-new-graduates-are-based', title: 'Where the employers hiring the most new graduates are based',
    h1: 'Where the employers hiring new graduates are based',
    what: 'Employers with at least 60 open entry-level or no-experience jobs on our job board, placed in the metro and state of their US headquarters. Staffing firms, government agencies and school districts are left out.',
  },
  {
    kind: 'metric', slug: 'cities-losing-white-collar-jobs', title: 'Cities losing white-collar jobs',
    h1: 'Cities where white-collar jobs are declining',
    what: 'Change in the number of white-collar workers (Census major occupation groups 1 and 2) over the latest years of Census county data. Only metros with fewer white-collar workers than before are listed.',
    valueLabel: 'Change in white-collar workers', value: (m) => m.wcGrowth, show: signed, order: 'asc', keep: (v) => v < 0,
    extra: { label: 'White-collar workers', value: (m) => m.wcWorkers, show: (v) => Math.round(v).toLocaleString('en-US') },
  },
  {
    kind: 'metric', slug: 'cities-hit-hardest-by-white-collar-layoffs', title: 'Cities hit hardest by white-collar layoffs',
    h1: 'Cities hit hardest by white-collar layoffs',
    what: 'Workers in WARN notices and announced layoffs over the last year, per 1,000 white-collar workers in the metro.',
    valueLabel: 'Laid off per 1,000 white-collar workers', value: (m) => m.layoffsPer1k, show: (v) => v.toFixed(1), order: 'desc', keep: (v) => v > 0,
    extra: { label: 'White-collar workers', value: (m) => m.wcWorkers, show: (v) => Math.round(v).toLocaleString('en-US') },
  },
  {
    kind: 'metric', slug: 'cities-where-jobs-are-most-at-risk-from-ai', title: 'Cities where white-collar jobs are most exposed to AI',
    h1: 'Cities where white-collar jobs are most at risk of AI disruption',
    what: 'The average observed AI exposure of the metro\'s open white-collar jobs by occupation (Anthropic Economic Index), with the share of private-sector jobs in the industries most exposed to AI.',
    valueLabel: 'AI exposure of open white-collar jobs', value: (m) => m.aiOpeningExposure, show: pct1, order: 'desc',
    extra: { label: 'Jobs in AI-exposed industries', value: (m) => m.aiSectorShare, show: pct0 },
  },
]

export const placeListBySlug = (slug: string) => PLACE_LISTS.find((l) => l.slug === slug) ?? null

export interface ProgramRow { rank: number; key: string; place: string; scope: 'state' | 'metro'; count: number; dollars: number; programs: PlaceProgram[] }

/** Each place's programs on a list, ranked by count (or named dollars) then by how many were confirmed on official pages. */
export function rankProgramPlaces(list: ProgramList, programs: PlaceProgram[], metroName: (cbsa: string) => string | null): { metros: ProgramRow[]; states: ProgramRow[] } {
  const group = (scope: 'state' | 'metro') => {
    const by = new Map<string, PlaceProgram[]>()
    for (const p of list.pick(programs.filter((x) => x.scope === scope))) {
      const k = scope === 'metro' ? (p.cbsa as string) : p.state
      by.set(k, [...(by.get(k) ?? []), p])
    }
    const rows = [...by.entries()].map(([k, ps]) => ({
      key: k, scope, programs: ps, count: ps.length, dollars: ps.reduce((s, p) => s + (p.dollars ?? 0), 0),
      verified: ps.filter((p) => p.verified).length,
      place: scope === 'metro' ? metroName(k) ?? k : stateName(k),
    }))
    rows.sort((a, b) => (list.byDollars ? b.dollars - a.dollars : 0) || b.count - a.count || b.dollars - a.dollars || b.verified - a.verified || a.place.localeCompare(b.place))
    return rows.map(({ verified: _v, ...r }, i) => ({ ...r, rank: i + 1 }))
  }
  return { metros: group('metro'), states: list.metrosOnly ? [] : group('state') }
}

export interface MetricRow { rank: number; cbsa: string; place: string; value: number; extra: number | null }

/** Metros ranked on one figure, only those big enough for the white-collar rankings. */
export function rankMetric(list: MetricList, stats: MetroStat[], limit = 100): MetricRow[] {
  const rows = stats.filter(eligible).flatMap((m) => {
    const v = list.value(m)
    return v != null && Number.isFinite(v) && (!list.keep || list.keep(v)) ? [{ cbsa: m.cbsa, place: `${m.name}, ${m.states}`, value: v, extra: list.extra?.value(m) ?? null }] : []
  })
  rows.sort((a, b) => (list.order === 'desc' ? b.value - a.value : a.value - b.value))
  return rows.slice(0, limit).map((r, i) => ({ ...r, rank: i + 1 }))
}

export const fmtDollars = (v: number) => (v >= 1e9 ? `$${(v / 1e9).toFixed(1)} billion` : v >= 1e6 ? `$${(v / 1e6).toFixed(1)} million` : v >= 1e3 ? `$${Math.round(v / 1e3)},000` : `$${Math.round(v)}`)

/** An employer with many open entry-level or no-experience jobs, placed at its US headquarters (src/lib/rankings/data/new-grad-employers.json). */
export interface NewGradEmployer { name: string; openings: number; noExperience: number; hqCity: string; hqState: string; cbsa: string | null; metro: string | null; source: string | null; companyId: string; companyKey: string }
export interface EmployerRow { rank: number; key: string; place: string; scope: 'state' | 'metro'; count: number; openings: number; employers: NewGradEmployer[] }

/** Metros and states ranked by how many of these employers are headquartered there, then by their open entry-level jobs. */
export function rankEmployerPlaces(employers: NewGradEmployer[]): { metros: EmployerRow[]; states: EmployerRow[] } {
  const group = (scope: 'state' | 'metro') => {
    const by = new Map<string, { place: string; employers: NewGradEmployer[] }>()
    for (const e of employers) {
      const k = scope === 'metro' ? e.cbsa : e.hqState
      if (!k) continue
      const g = by.get(k) ?? { place: scope === 'metro' ? e.metro ?? k : stateName(k), employers: [] }
      g.employers.push(e)
      by.set(k, g)
    }
    const rows = [...by.entries()].map(([key, g]) => ({ key, scope, place: g.place, employers: [...g.employers].sort((a, b) => b.openings - a.openings), count: g.employers.length, openings: g.employers.reduce((t, e) => t + e.openings, 0) }))
    rows.sort((a, b) => b.count - a.count || b.openings - a.openings || a.place.localeCompare(b.place))
    return rows.map((r, i) => ({ ...r, rank: i + 1 }))
  }
  return { metros: group('metro'), states: group('state') }
}

/** Remote-worker relocation programs still taking people (Tulsa Remote, Ascend WV, MakeMyMove towns): the remote track, not closed. */
export const remoteWorkerPrograms = (xs: RelocateProgram[] = RELOCATE_PROGRAMS) => xs.filter((p) => p.tracks.includes('remote') && p.status !== 'closed')

export interface RemoteRow { rank: number; key: string; place: string; scope: 'state' | 'metro'; count: number; topCash: number; programs: RelocateProgram[] }

/** Metros (from the relocation snapshot's areas) and states ranked by remote-worker programs, then by the most cash one pays. */
export function rankRemotePlaces(programs: RelocateProgram[], metroOf: (slug: string) => { cbsa: string; name: string } | null): { metros: RemoteRow[]; states: RemoteRow[] } {
  const group = (scope: 'state' | 'metro') => {
    const by = new Map<string, { place: string; programs: RelocateProgram[] }>()
    for (const p of programs) {
      const m = scope === 'metro' ? metroOf(p.slug) : null
      const k = scope === 'metro' ? m?.cbsa : p.st
      if (!k) continue
      const g = by.get(k) ?? { place: scope === 'metro' ? (m as { name: string }).name : stateName(k), programs: [] }
      g.programs.push(p)
      by.set(k, g)
    }
    const rows = [...by.entries()].map(([key, g]) => ({ key, scope, place: g.place, programs: [...g.programs].sort((a, b) => (b.cash ?? 0) - (a.cash ?? 0) || a.place.localeCompare(b.place)), count: g.programs.length, topCash: Math.max(0, ...g.programs.map((p) => p.cash ?? 0)) }))
    rows.sort((a, b) => b.count - a.count || b.topCash - a.topCash || a.place.localeCompare(b.place))
    return rows.map((r, i) => ({ ...r, rank: i + 1 }))
  }
  return { metros: group('metro'), states: group('state') }
}
