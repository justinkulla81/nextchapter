import 'server-only'
import { memoTtl } from '@/lib/db/heavy'
import { prisma } from '@/lib/prisma'
import { readBoardFigure } from '@/lib/jobs/stored-board-figures'
import { getStateCounties } from '@/lib/places/places'
import { listOpenOpportunities } from '@/lib/funding-opportunities/store'
import { inStateScope } from '@/lib/funding-opportunities/eligibility'
import { RELOCATE_PROGRAMS } from '@/lib/relocate/programs'
import { countyOfProgram } from '@/lib/relocate/match'
import { countyKey } from '@/lib/workforce/places'
import { loadCountyContext } from '@/lib/workforce/county-context-data'
import { readLocal } from '@/lib/workforce/local'
import { regionAreas, readProfile } from '@/lib/higher-ed/profile'
import type { MetroStat } from '@/lib/rankings/metro-places'
import wioaFile from './data/wioa-state.json'
import incentivesFile from './data/business-incentives.json'
import placesFile from './data/place-programs.json'
import {
  mostlyInside, benefitTopic, isBenefitRelated, pickPeers, validPeers,
  type BusinessIncentive, type PeerArea, type PlaceCategory, type PlaceProgram, type PeerInitiative, type PeerSignal, type TopicKey, type WioaState,
} from './peer-compare'

// Data use (Data budget rule): the metro figures are one BoardFigure row (~0.4 MB) held an hour per instance; a comparison reads
// the boards of the states involved (~20-60 narrow rows), their initiatives (~100-400 rows × ~400 B), their data center signals
// (≤400 × ~300 B) and open board bids (≤60), held an hour per metro set; open grants are 500 narrow rows held an hour. A few
// dozen portal views a day stay under 0.05 GB a day.

interface MetroStatsFigure { builtAt: string; edition?: string; metros: MetroStat[] }

const loadStats = memoTtl(60 * 60_000, () => 'all', () => readBoardFigure<MetroStatsFigure>('metro-stats'))
export const getMetroStats = (): Promise<MetroStatsFigure | null> => loadStats().catch(() => null)

const WIOA = (wioaFile as unknown as { states: Record<string, WioaState & { performanceFallbackPY2023?: unknown }> }).states
const INCENTIVES = (incentivesFile as unknown as { programs: BusinessIncentive[] }).programs
const RESEARCHED = new Set(INCENTIVES.filter((i) => i.scope === 'metro' && i.cbsa && i.name).map((i) => i.cbsa as string))
export const incentivesFor = (stat: MetroStat) => ({
  state: INCENTIVES.filter((i) => i.scope === 'state' && i.state === stat.st),
  local: INCENTIVES.filter((i) => i.scope === 'metro' && i.cbsa === stat.cbsa),
  localResearched: RESEARCHED.has(stat.cbsa),
})

const PLACES = placesFile as unknown as { metros: string[]; coverage: Record<PlaceCategory, string[]>; programs: PlaceProgram[] }
const PLACE_METROS = new Set(PLACES.metros)
export const placesFor = (stat: MetroStat) => ({
  state: PLACES.programs.filter((p) => p.scope === 'state' && p.state === stat.st),
  local: PLACES.programs.filter((p) => p.scope === 'metro' && p.cbsa === stat.cbsa),
  localResearched: PLACE_METROS.has(stat.cbsa),
  covered: (Object.keys(PLACES.coverage) as PlaceCategory[]).filter((c) => PLACES.coverage[c].includes(stat.cbsa)),
})

export const WIOA_YEARS = { allotments: 'PY2026', performance: 'PY2024' }

/** County FIPS codes for lower-case county names in a state. */
async function fipsFor(state: string, names: string[]): Promise<string[]> {
  if (!names.length) return []
  const counties = await getStateCounties(state).catch(() => [])
  const byName = new Map(counties.map((c) => [countyKey(c.name), c.fips]))
  return names.map((n) => byName.get(countyKey(n))).filter((f): f is string => !!f)
}

/** The organization's metro: the one holding most of its region's counties, else the metro of its anchor city. */
export async function ownMetroFor(inst: { profile: unknown; enabledFeatures: unknown }, metros: MetroStat[]): Promise<MetroStat | null> {
  const areas = regionAreas(readProfile(inst.profile).region)
  const tally = new Map<string, number>()
  for (const a of areas) {
    for (const f of await fipsFor(a.state, a.counties)) {
      const m = metros.find((x) => x.counties.includes(f))
      if (m) tally.set(m.cbsa, (tally.get(m.cbsa) ?? 0) + 1)
    }
  }
  const best = [...tally].sort((a, b) => b[1] - a[1])[0]
  if (best) return metros.find((m) => m.cbsa === best[0]) ?? null
  const local = readLocal(inst.enabledFeatures)
  if (!local) return null
  const { placeCounty } = await loadCountyContext()
  const fips = countyOfProgram({ st: local.anchorState, city: local.anchorCity.toLowerCase() }, placeCounty)
  return fips ? metros.find((m) => m.counties.includes(fips)) ?? null : null
}

export interface PeerRfp { id: string; title: string; agency: string; url: string; postedAt: Date | null; closesAt: Date | null; awardCeiling: number | null; topic: TopicKey; scope: 'national' | 'state' }
export interface PeerBid { id: string; title: string; url: string; deadline: Date | null; metro: string; own: boolean }
export interface StateInitiative { id: string; name: string; state: string; dollars: number | null; sourceUrl: string; kind: string }

export interface PeerCompareData {
  builtAt: string
  /** When this comparison was read, for "new in the last 30 days". */
  readAt: Date
  own: PeerArea
  peers: PeerArea[]
  /** True when the organization chose its peers (Institution.profile.metroPeers) rather than taking the suggested ones. */
  chosen: boolean
  options: { cbsa: string; name: string }[]
  /** The suggested peers, for "Use suggested peers". */
  suggested: string[]
  stateInitiatives: StateInitiative[]
  rfps: PeerRfp[]
  bids: PeerBid[]
}

/** Every metro's boards, initiatives, data center projects, relocation programs and WIOA figures, for a set of metros. */
const loadAreas = memoTtl(60 * 60_000, (cbsas: string[]) => cbsas.join(','), async (cbsas: string[]) => {
  const fig = await getMetroStats()
  const stats = cbsas.map((c) => fig?.metros.find((m) => m.cbsa === c)).filter((m): m is MetroStat => !!m)
  const states = [...new Set(stats.flatMap((m) => m.states.split('-')).filter(Boolean))]
  const [boards, inits, { placeCounty }] = await Promise.all([
    prisma.workforceBoard.findMany({ where: { state: { in: states }, statewide: false }, select: { id: true, state: true, counties: true, placeCounties: true }, take: 400 }),
    prisma.workforceInitiative.findMany({
      where: { state: { in: states }, supersededAt: null, mergedIntoId: null },
      select: { id: true, name: true, kind: true, level: true, state: true, counties: true, boardIds: true, dollars: true, people: true, sourceUrl: true, summary: true, foundAt: true },
      take: 3000,
    }),
    loadCountyContext(),
  ])
  // Each board's counties as FIPS, to place it in a metro.
  const boardFips = new Map<string, string[]>()
  for (const b of boards) boardFips.set(b.id, await fipsFor(b.state, [...b.counties, ...b.placeCounties]))
  // County names of each metro, per state, to match initiatives filed by county.
  const nameOf = new Map<string, { st: string; key: string }>()
  for (const st of states) for (const c of await getStateCounties(st).catch(() => [])) nameOf.set(c.fips, { st, key: countyKey(c.name) })

  // A board belongs to a metro when at least half its counties are in it: a board that reaches one metro county from a wide rural
  // area (Memphis's DeSoto County from northern Mississippi) would otherwise bring that whole area's projects with it.
  const metroBoards = new Map(stats.map((m) => [m.cbsa, boards.filter((b) => mostlyInside(boardFips.get(b.id) ?? [], new Set(m.counties))).map((b) => b.id)]))
  const allBoards = [...new Set([...metroBoards.values()].flat())]
  const signals = allBoards.length
    ? await prisma.workforceAreaSignal.findMany({ where: { boardId: { in: allBoards }, kind: 'DATA_CENTER' }, select: { boardId: true, title: true, url: true, eventDate: true, foundAt: true }, orderBy: { foundAt: 'desc' }, take: 400 })
    : []

  const areas: PeerArea[] = stats.map((stat) => {
    const bs = new Set(metroBoards.get(stat.cbsa) ?? [])
    const counties = new Set(stat.counties.map((f) => nameOf.get(f)).filter(Boolean).map((x) => `${x!.st}|${x!.key}`))
    const mine = inits.filter((i) =>
      i.level === 'STATE'
        ? i.state === stat.st
        : i.counties.length
          ? mostlyInside(i.counties.map((c) => `${i.state}|${countyKey(c)}`), counties)
          : i.boardIds.some((b) => bs.has(b)),
    )
    const initiatives: PeerInitiative[] = mine.map((i) => ({
      id: i.id, name: i.name, kind: i.kind, level: i.level, state: i.state, dollars: i.dollars == null ? null : Number(i.dollars), people: i.people,
      sourceUrl: i.sourceUrl, summary: i.summary.slice(0, 280), foundAt: i.foundAt.toISOString(),
    }))
    const seen = new Set<string>()
    const dataCenters: PeerSignal[] = signals
      .filter((s) => s.boardId && bs.has(s.boardId))
      .filter((s) => (seen.has(s.url) ? false : (seen.add(s.url), true)))
      .map((s) => ({ title: s.title, url: s.url, eventDate: s.eventDate?.toISOString() ?? null, foundAt: s.foundAt.toISOString() }))
    const programs = RELOCATE_PROGRAMS
      .filter((p) => { const f = countyOfProgram(p, placeCounty); return !!f && stat.counties.includes(f) })
      .map((p) => ({ name: p.program, place: p.place, cash: p.cash, pays: p.pays, status: p.status, url: p.url }))
    const w = WIOA[stat.st]
    return { stat, programs, initiatives, dataCenters, wioa: w ? { allot: w.allot, allotPY2025: w.allotPY2025, adult: w.adult, dw: w.dw } : null, incentives: incentivesFor(stat), places: placesFor(stat) }
  })
  return { areas, metroBoards: Object.fromEntries(metroBoards) as Record<string, string[]>, stateInits: inits.filter((i) => i.level === 'STATE') }
})

/** Open grants and RFPs tied to the benefits compared here, open to applicants in the state (or nationwide). Held an hour. */
const loadRfps = memoTtl(60 * 60_000, () => 'all', () => listOpenOpportunities({ audience: 'CUSTOMERS', limit: 500 }))

export async function relatedRfps(state: string, limit = 12): Promise<PeerRfp[]> {
  const all = await loadRfps().catch(() => [])
  return all
    .filter((o) => inStateScope(o.states, state) && isBenefitRelated(o.title, o.agency))
    .sort((a, b) => (b.states.length ? 1 : 0) - (a.states.length ? 1 : 0))
    .slice(0, limit)
    .map((o) => ({ id: o.id, title: o.title, agency: o.agency, url: o.url, postedAt: o.postedAt, closesAt: o.closesAt, awardCeiling: o.awardCeiling, topic: benefitTopic(o.title), scope: o.states.length ? 'state' : 'national' }))
}

/** Load the comparison for an organization: its metro, its peers (chosen in the address or picked), and what each has. */
export async function loadPeerCompare(inst: { profile: unknown; enabledFeatures: unknown }): Promise<PeerCompareData | { missing: 'stats' | 'region' }> {
  const fig = await getMetroStats()
  if (!fig?.metros.length) return { missing: 'stats' }
  const own = await ownMetroFor(inst, fig.metros)
  if (!own) return { missing: 'region' }
  const known = new Set(fig.metros.map((m) => m.cbsa))
  const chosen = validPeers(readProfile(inst.profile).metroPeers, known, own.cbsa)
  const peerStats = chosen.length ? chosen.map((c) => fig.metros.find((m) => m.cbsa === c) as MetroStat) : pickPeers(own, fig.metros)
  const cbsas = [own.cbsa, ...peerStats.map((p) => p.cbsa)]
  const [{ areas, metroBoards, stateInits }, rfps] = await Promise.all([loadAreas(cbsas), relatedRfps(own.st)])
  const byCbsa = new Map(areas.map((a) => [a.stat.cbsa, a]))
  const ownArea = byCbsa.get(own.cbsa) as PeerArea
  const peers = peerStats.map((p) => byCbsa.get(p.cbsa)).filter((a): a is PeerArea => !!a)

  // Open bids from the organization's own boards and its peers' boards: what peers are paying for is an argument to make at home.
  const boardToMetro = new Map<string, string>()
  for (const [cbsa, ids] of Object.entries(metroBoards)) for (const id of ids) if (!boardToMetro.has(id)) boardToMetro.set(id, cbsa)
  const bidRows = boardToMetro.size
    ? await prisma.boardBid.findMany({
        where: { boardId: { in: [...boardToMetro.keys()] }, status: 'OPEN', OR: [{ deadline: null }, { deadline: { gte: new Date() } }] },
        select: { id: true, boardId: true, title: true, url: true, deadline: true },
        orderBy: { firstSeenAt: 'desc' },
        take: 60,
      }).catch(() => [])
    : []
  const nameOf = (cbsa: string) => (cbsa === own.cbsa ? 'You' : byCbsa.get(cbsa)?.stat.name.split(/[-/]/)[0].trim() ?? '')
  const bids: PeerBid[] = bidRows
    .filter((b) => isBenefitRelated(b.title))
    .slice(0, 12)
    .map((b) => { const cbsa = boardToMetro.get(b.boardId) as string; return { id: b.id, title: b.title, url: b.url, deadline: b.deadline, metro: nameOf(cbsa), own: cbsa === own.cbsa } })

  const peerStates = new Set(peers.map((p) => p.stat.st).filter((s) => s !== own.st))
  const stateInitiatives: StateInitiative[] = stateInits
    .filter((i) => peerStates.has(i.state) && i.dollars != null)
    .sort((a, b) => Number(b.dollars ?? 0) - Number(a.dollars ?? 0))
    .slice(0, 8)
    .map((i) => ({ id: i.id, name: i.name, state: i.state, dollars: i.dollars == null ? null : Number(i.dollars), sourceUrl: i.sourceUrl, kind: i.kind }))

  return {
    builtAt: fig.builtAt,
    readAt: new Date(),
    own: ownArea,
    peers,
    chosen: chosen.length > 0,
    suggested: pickPeers(own, fig.metros).map((m) => m.cbsa),
    options: fig.metros.filter((m) => m.cbsa !== own.cbsa).map((m) => ({ cbsa: m.cbsa, name: m.fullName.replace(/ (Metro|Micro) Area$/, '') })).sort((a, b) => a.name.localeCompare(b.name)),
    stateInitiatives,
    rfps,
    bids,
  }
}
