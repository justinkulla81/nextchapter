import 'server-only'
// The program builder's reads (pure parts in ./program-builder.ts). Everything is read from stored snapshots or with
// bounded queries, never a scan of the job board:
// - jobs per county: the board-figures cron's org-job-stats:<state> row per state of her metro (~6-9 KB each)
// - markets: the 'metro-stats' row (~150 KB, held 6 hours per instance by loadMetroStats) and, for Louisville's three
//   demo markets, the 'demo-louisville-talent' row (~27 KB)
// - county names, colleges and 90-day layoffs: GeoArea by id for her metro's counties (~15 rows)
// - grants: the open FundingOpportunity list (≤500 narrow rows), held an hour per instance and state
// - to-do signals: WarnNotice in her markets' states, 14 days, ≤60 rows of 6 columns; regionNotices (≤60 rows);
//   two counts; one grouped count of campaign page views since the oldest campaign (one row per campaign).
// Data use: about 2 MB per instance per hour at most, well under 0.1 GB a day.

import { prisma } from '@/lib/prisma'
import { memoTtl } from '@/lib/db/heavy'
import { readBoardFigure } from '@/lib/jobs/stored-board-figures'
import { loadMetroStats } from '@/lib/rankings/place-lists-data'
import { loadCountyContext } from './county-context-data'
import { currentMetro, loadMetros } from './metro-compare-data'
import { shortMetroName } from './metro-compare'
import { placeKeys } from './places'
import { readLocal } from './local'
import { regionNotices } from '@/lib/higher-ed/rapid-response'
import { opportunitiesForKinds } from '@/lib/funding-opportunities/store'
import { RELOCATE_PROGRAMS } from '@/lib/relocate/programs'
import { loadDemoSnapshot } from '@/lib/demo/louisville-talent-data'
import { LOUISVILLE, MARKETS, SOC_MAJOR, recruitMatches, type DemoSnapshot } from '@/lib/demo/louisville-talent'
import { mainOrigin, orgAppPath, orgAppUrl } from '@/lib/org-hosts'
import topEmployersFile from './data/louisville-top-employers.json'
import {
  buildTodos, demoProgram, readMarkets, readProgram,
  type ModuleKey, type ProgramState, type Todo, type TodoSignals, type TrackKey,
} from './program-builder'

const DAY = 86_400_000
const WORKFORCE_TYPES = new Set(['ECONOMIC_DEVELOPMENT', 'CHAMBER', 'WORKFORCE_BOARD'])
export const usesProgramBuilder = (orgType: string) => WORKFORCE_TYPES.has(orgType)

export interface CountyOption { fips: string; name: string; state: string; jobs: number; entry: number; colleges: number; layoffs90d: number }
export interface EmployerRow { name: string; counties: string[]; member: boolean; jobs: number; status: 'in' | 'missing' | 'none_open' }
export interface MetroOption {
  cbsa: string; name: string; st: string
  openings: number | null; payMed: number | null; payAdj: number | null
  /** White-collar workers laid off in 12 months, estimated from the rate per 1,000 and the metro's white-collar workers. */
  laidOff12m: number | null
  aiExposure: number | null; colleges: number | null; ccPer100k: number | null; population: number
}
export interface MarketDetail {
  topEmployers: { label: string; n: number }[]
  topTitles: { label: string; n: number }[]
  layoffs: { notices: number; workers: number; employers: { employer: string; workers: number }[] } | null
  /** Laid-off employers there matched to your open jobs. */
  matches: { employer: string; workers: number; fits: string[] }[]
}
export interface ModuleFigure { key: ModuleKey; figure: string | null }

export interface BuilderData {
  orgId: string
  slug: string
  /** The portal's root path (…/<slug>), for links. */
  base: string
  variant: 'full' | 'partner'
  demo: boolean
  canEdit: boolean
  org: { name: string; programName: string; tagline: string; logoUrl: string | null; orgType: string }
  home: { cbsa: string; name: string; city: string; state: string } | null
  counties: CountyOption[]
  employers: EmployerRow[]
  employersSource: string | null
  jobKinds: { code: string; label: string; n: number | null }[]
  metros: MetroOption[]
  suggestedMarkets: string[]
  marketDetail: Record<string, MarketDetail>
  incentives: { program: string; place: string; pays: string; url: string }[]
  grants: { title: string; agency: string; closesAt: string | null; url: string }[]
  grantsCount: number | null
  regionLayoffs90d: number | null
  landingJobs: { title: string; company: string; city: string | null }[]
  state: ProgramState
  markets: { cbsa: string; tracks: TrackKey[] }[]
  campaigns: Record<string, { link: string | null; visits: number }>
  modules: ModuleFigure[]
  todos: Todo[]
}

const EMPLOYERS = (topEmployersFile as { employers: { e: string; c: string[]; m: boolean; n: number; s: 'in' | 'missing' | 'none_open' }[] }).employers

type StateFigure = { cityJobs: { city: string; open: number; entry: number }[] }
type CityTop = { tops: Record<string, { name: string; n: number }[]> }

const grantsFor = memoTtl(60 * 60_000, (state: string) => state, async (state: string) =>
  opportunitiesForKinds(['LOCAL_GOV', 'NONPROFIT'], { state, limit: 50 }).catch(() => []))

/** The three demo markets' extra detail come from the Louisville demo snapshot; null anywhere else or when it is missing. */
async function snapshotFor(homeCbsa: string | null): Promise<DemoSnapshot | null> {
  if (homeCbsa !== LOUISVILLE.cbsa) return null
  return loadDemoSnapshot().catch(() => null)
}

/**
 * The tracked link for a campaign. Today only the Louisville three-market landing page exists
 * (/demo/louisville-talent), so a campaign gets a link when her region is Louisville and the market is one of its three.
 * TODO(claude/louisville-campaigns): when the campaign-link builder and "Louisville vs your city" pages merge, point every
 * market here at its own page and drop the restriction.
 */
export function campaignLink(args: { homeCbsa: string | null; cbsa: string; campaignId: string; slug: string }): string | null {
  if (args.homeCbsa !== LOUISVILLE.cbsa) return null
  const m = MARKETS.find((x) => x.cbsa === args.cbsa)
  if (!m) return null
  const q = new URLSearchParams({ utm_source: m.key, utm_medium: 'campaign', utm_campaign: args.campaignId, market: m.key, pb: args.slug })
  return `${mainOrigin()}/demo/louisville-talent?${q.toString()}#landing`
}

/** Page views of each campaign's link since it started (the site's own public page-view log; the owner's IPs are not logged). */
async function campaignVisits(campaigns: ProgramState['campaigns']): Promise<Record<string, number>> {
  if (!campaigns.length) return {}
  const since = new Date(Math.max(Date.now() - 90 * DAY, Math.min(...campaigns.map((c) => Date.parse(c.createdAt)))))
  const ids = campaigns.map((c) => c.id)
  try {
    const rows = await prisma.$queryRaw<{ c: string; n: bigint }[]>`
      select substring(path from 'utm_campaign=([A-Za-z0-9-]+)') c, count(*) n from "HomepageVisitEvent"
       where "eventType" = 'PAGE_VIEW' and "createdAt" >= ${since} and path like '/demo/louisville-talent?%' and path like '%utm_campaign=pb-%'
       group by 1`
    const out: Record<string, number> = {}
    for (const r of rows) if (r.c && ids.includes(r.c)) out[r.c] = Number(r.n)
    return out
  } catch {
    return {}
  }
}

/** The campaign headline a public landing page shows for ?pb=<slug>&utm_campaign=<id>. Held five minutes per slug. */
const headlinesFor = memoTtl(5 * 60_000, (slug: string) => slug, async (slug: string) => {
  const row = await prisma.institution.findUnique({ where: { slug }, select: { enabledFeatures: true } }).catch(() => null)
  return row ? readProgram(row.enabledFeatures).campaigns.map((c) => [c.id, c.headline] as const) : []
})
export async function campaignHeadline(slug: string | undefined, id: string | undefined): Promise<string | null> {
  if (!slug || !id || !/^[a-z0-9-]{3,80}$/.test(slug) || !/^pb-[a-z0-9-]{1,40}$/.test(id)) return null
  return (await headlinesFor(slug)).find(([cid]) => cid === id)?.[1] ?? null
}

/** Signals for the to-do list: what happened in her region and markets. */
async function todoSignals(args: {
  institutionId: string; base: string; orgName: string; homeCity: string; homeCbsa: string | null; slug: string
  state: ProgramState; markets: { cbsa: string }[]; metroNames: Map<string, string>; metroCounties: Map<string, string[]>
}): Promise<TodoSignals> {
  const { institutionId, state } = args
  const now = Date.now()
  const marketCbsas = args.markets.map((m) => m.cbsa)
  const metroStats = (await loadMetroStats())?.metros ?? []
  const marketStates = [...new Set(metroStats.filter((m) => marketCbsas.includes(m.cbsa)).flatMap((m) => m.states.split('-')))].filter((s) => /^[A-Z]{2}$/.test(s))
  const countyFips = marketCbsas.flatMap((c) => args.metroCounties.get(c) ?? [])
  const [notices, countyNames, region, postsWaiting, joined, visits] = await Promise.all([
    marketStates.length
      ? prisma.warnNotice.findMany({
          where: { state: { in: marketStates }, dismissedAt: null, noticeDate: { gte: new Date(now - 14 * DAY) } },
          orderBy: { noticeDate: 'desc' }, take: 60,
          select: { id: true, employer: true, state: true, county: true, employees: true, noticeDate: true },
        }).catch(() => [])
      : Promise.resolve([]),
    countyFips.length ? prisma.geoArea.findMany({ where: { id: { in: countyFips.slice(0, 800) } }, select: { id: true, name: true, state: true } }).catch(() => []) : Promise.resolve([]),
    regionNotices(institutionId).catch(() => []),
    prisma.exclusiveJobPosting.count({ where: { institutionScopeId: institutionId, status: 'org_pending', archivedAt: null } }).catch(() => 0),
    prisma.ecosystemPartner.findMany({ where: { institutionId, status: 'CLAIMED' }, orderBy: { claimedAt: 'desc' }, take: 5, select: { id: true, name: true, claimedAt: true } }).catch(() => []),
    campaignVisits(state.campaigns),
  ])
  // A notice belongs to a market when its county is one of the market's counties.
  const countyKey = (s: string) => s.toLowerCase().replace(/\s+(county|parish|borough)$/, '').trim()
  const cbsaOfCounty = new Map<string, string>()
  for (const c of marketCbsas) for (const f of args.metroCounties.get(c) ?? []) {
    const g = countyNames.find((x) => x.id === f)
    if (g) cbsaOfCounty.set(`${g.state}|${countyKey(g.name)}`, c)
  }
  const marketLayoffs = notices.flatMap((n) => {
    if (!n.county || !n.state) return []
    const cbsa = cbsaOfCounty.get(`${n.state}|${countyKey(n.county)}`)
    return cbsa ? [{ id: n.id, employer: n.employer, city: n.county, cbsa, workers: n.employees, date: n.noticeDate?.toISOString() ?? null }] : []
  })
  const campaignLinks: Record<string, string | null> = {}
  for (const c of state.campaigns) campaignLinks[c.id] = campaignLink({ homeCbsa: args.homeCbsa, cbsa: c.cbsa, campaignId: c.id, slug: args.slug })
  return {
    base: args.base,
    publicUrl: orgAppUrl(args.slug, 'workforce'),
    orgName: args.orgName,
    homeCity: args.homeCity,
    marketLayoffs,
    regionLayoffs: region.filter((n) => !n.responseId).map((n) => ({ id: n.id, employer: n.employer, workers: n.employees, date: n.noticeDate?.toISOString() ?? null })),
    postsWaiting,
    partnersJoined: joined.map((p) => ({ id: p.id, name: p.name, at: p.claimedAt?.toISOString() ?? null })),
    campaignVisits: visits,
    marketNames: Object.fromEntries([...args.metroNames].filter(([c]) => marketCbsas.includes(c))),
    campaignLinks,
  }
}

/** Is this organization a partner another organization invited (it opened its portal from an invite)? */
async function isInvitedPartner(institutionId: string): Promise<boolean> {
  return (await prisma.ecosystemPartner.count({ where: { linkedInstitutionId: institutionId } }).catch(() => 0)) > 0
}

export async function loadProgramBuilder(args: { institutionId: string; slug: string; base: string; isDemo: boolean; canEdit: boolean }): Promise<BuilderData> {
  const { institutionId, slug, base, isDemo } = args
  const inst = await prisma.institution.findUniqueOrThrow({
    where: { id: institutionId },
    select: { name: true, programBrandName: true, logoUrl: true, orgType: true, enabledFeatures: true, profile: true },
  })
  const profile = (inst.profile ?? {}) as { tagline?: string }
  const local = readLocal(inst.enabledFeatures)
  const [metros, homeMetro, ctxFile, metroStatsFile, partner] = await Promise.all([
    loadMetros(),
    local ? currentMetro(local.anchorCity, local.anchorState).catch(() => null) : Promise.resolve(null),
    loadCountyContext(),
    loadMetroStats(),
    isInvitedPartner(institutionId),
  ])
  const metroStats = metroStatsFile?.metros ?? []
  const home = homeMetro ? { cbsa: homeMetro.cbsa, name: shortMetroName(homeMetro.name), city: local!.anchorCity, state: local!.anchorState } : null

  // Counties: her metro's, with names, colleges and 90-day layoffs (GeoArea) and open jobs (the per-state job figure).
  const fips = homeMetro?.counties ?? []
  const geo = fips.length ? await prisma.geoArea.findMany({ where: { id: { in: fips } }, select: { id: true, name: true, state: true, higherEdCount: true, layoffs90d: true } }).catch(() => []) : []
  const states = [...new Set([...geo.map((g) => g.state), ...(local ? [local.anchorState] : [])])].filter((s) => /^[A-Z]{2}$/.test(s))
  const stateFigures = await Promise.all(states.map((s) => readBoardFigure<StateFigure>(`org-job-stats:${s}`).catch(() => null)))
  const jobsByFips = new Map<string, { open: number; entry: number }>()
  states.forEach((st, i) => {
    for (const c of stateFigures[i]?.cityJobs ?? []) {
      const f = placeKeys(c.city).map((k) => ctxFile.placeCounty[`${st}|${k}`]).find(Boolean)
      if (!f || !fips.includes(f)) continue
      const cur = jobsByFips.get(f) ?? { open: 0, entry: 0 }
      jobsByFips.set(f, { open: cur.open + c.open, entry: cur.entry + (c.entry ?? 0) })
    }
  })
  const counties: CountyOption[] = geo
    .map((g) => ({ fips: g.id, name: g.name, state: g.state, jobs: jobsByFips.get(g.id)?.open ?? 0, entry: jobsByFips.get(g.id)?.entry ?? 0, colleges: g.higherEdCount, layoffs90d: g.layoffs90d }))
    .sort((a, b) => b.jobs - a.jobs)

  // The largest employers and whether their jobs are in: the Louisville coverage list, else the anchor city's top hiring employers.
  let employers: EmployerRow[] = []
  let employersSource: string | null = null
  if (home?.cbsa === LOUISVILLE.cbsa) {
    employers = EMPLOYERS.map((e) => ({ name: e.e, counties: e.c, member: e.m, jobs: e.n, status: e.s }))
    employersSource = 'NextChapter’s check of the region’s largest employers, December 2026'
  } else if (local) {
    const top = await readBoardFigure<CityTop>(`org-city-top:${local.anchorState}`).catch(() => null)
    const list = top?.tops?.[local.anchorCity.toLowerCase()] ?? []
    employers = list.slice(0, 30).map((e) => ({ name: e.name, counties: [], member: false, jobs: e.n, status: 'in' as const }))
    employersSource = employers.length ? `Employers with the most open jobs in ${local.anchorCity} on our board` : null
  }

  const snapshot = await snapshotFor(home?.cbsa ?? null)
  const louT = snapshot?.tracking.find((t) => t.key === 'louisville')
  const byGroup = new Map<string, number>()
  for (const o of louT?.topOccupations ?? []) byGroup.set(o.soc.slice(0, 2), (byGroup.get(o.soc.slice(0, 2)) ?? 0) + o.n)
  const jobKinds = Object.entries(SOC_MAJOR).map(([code, label]) => ({ code, label, n: louT ? byGroup.get(code) ?? 0 : null }))

  const metroOptions: MetroOption[] = metroStats
    .filter((m) => m.cbsa !== home?.cbsa)
    .map((m) => ({
      cbsa: m.cbsa, name: m.name, st: m.st, openings: m.openings ?? null, payMed: m.payMed, payAdj: m.payAdj,
      laidOff12m: m.layoffsPer1k != null && m.wcWorkers ? Math.round((m.layoffsPer1k * m.wcWorkers) / 1000) : null,
      aiExposure: m.aiOpeningExposure, colleges: m.colleges ?? null, ccPer100k: m.communityCollegesPer100k, population: m.population,
    }))
    .sort((a, b) => b.population - a.population)
  const metroNames = new Map<string, string>([...metroOptions.map((m) => [m.cbsa, m.name] as const)])
  const metroCounties = new Map(metros.map((m) => [m.cbsa, m.counties]))

  // Suggested markets: Louisville's three demo markets, else the three metros that laid off the most white-collar workers.
  const suggestedMarkets = home?.cbsa === LOUISVILLE.cbsa
    ? MARKETS.map((m) => m.cbsa)
    : [...metroOptions].filter((m) => m.laidOff12m != null).sort((a, b) => (b.laidOff12m ?? 0) - (a.laidOff12m ?? 0)).slice(0, 3).map((m) => m.cbsa)

  const marketDetail: Record<string, MarketDetail> = {}
  if (snapshot && louT) {
    for (const m of MARKETS) {
      const t = snapshot.tracking.find((x) => x.key === m.key)
      if (!t) continue
      marketDetail[m.cbsa] = {
        topEmployers: t.topEmployers.slice(0, 5),
        topTitles: t.topTitles.slice(0, 5),
        layoffs: { notices: t.layoffs.notices, workers: t.layoffs.workers, employers: t.layoffs.employers.slice(0, 3).map((e) => ({ employer: e.employer, workers: e.workers })) },
        matches: recruitMatches(t, louT, 3).map((r) => ({ employer: r.employer, workers: r.workers, fits: r.matches.map((x) => `${x.label} (${x.louisvilleOpen} open)`) })),
      }
    }
  }

  const homeState = local?.anchorState ?? null
  const incentives = RELOCATE_PROGRAMS.filter((p) => p.st === homeState && p.status !== 'closed').slice(0, 6).map((p) => ({ program: p.program, place: p.place, pays: p.pays, url: p.url }))
  const grantRows = homeState ? await grantsFor(homeState) : []

  // Stored choices; a demo with nothing stored opens pre-filled (and never saves).
  let state = readProgram(inst.enabledFeatures)
  let markets = readMarkets(inst.enabledFeatures)
  if (isDemo && !state.startedAt && Object.keys(state.steps).length === 0) {
    const d = demoProgram(new Date(), { counties: counties.map((c) => c.fips), markets: suggestedMarkets, homeCbsa: home?.cbsa ?? '' })
    state = d.state
    if (!markets.length) markets = d.markets
  }

  const regionLayoffs90d = counties.length ? counties.reduce((t, c) => t + c.layoffs90d, 0) : null
  const chosen = state.region.counties.length ? counties.filter((c) => state.region.counties.includes(c.fips)) : counties
  const regionJobs = chosen.reduce((t, c) => t + c.jobs, 0)
  const regionEntry = chosen.reduce((t, c) => t + c.entry, 0)
  const regionColleges = chosen.reduce((t, c) => t + c.colleges, 0)
  const partnerCount = await prisma.ecosystemPartner.count({ where: { institutionId, status: { in: ['CONFIRMED', 'CLAIMED', 'INVITED'] } } }).catch(() => 0)

  const signals = await todoSignals({ institutionId, base, orgName: inst.name, homeCity: local?.anchorCity ?? 'your region', homeCbsa: home?.cbsa ?? null, slug, state, markets, metroNames, metroCounties })
  const campaigns: BuilderData['campaigns'] = {}
  for (const c of state.campaigns) campaigns[c.id] = { link: signals.campaignLinks[c.id] ?? null, visits: signals.campaignVisits[c.id] ?? 0 }
  const n = (x: number) => x.toLocaleString('en-US')
  const marketNames = markets.map((m) => metroNames.get(m.cbsa)).filter(Boolean) as string[]
  const modules: ModuleFigure[] = [
    { key: 'hiring', figure: regionJobs ? `${n(regionJobs)} jobs in your region` : null },
    { key: 'layoffs', figure: regionLayoffs90d != null ? `${n(regionLayoffs90d)} workers in layoff notices, 90 days` : null },
    { key: 'markets', figure: marketNames.length ? marketNames.slice(0, 3).join(', ') + (marketNames.length > 3 ? ` and ${marketNames.length - 3} more` : '') : null },
    { key: 'campaigns', figure: state.campaigns.length ? `${state.campaigns.length} running · ${n(Object.values(signals.campaignVisits).reduce((a, b) => a + b, 0))} visits` : null },
    { key: 'internships', figure: regionEntry ? `${n(regionEntry)} entry-level jobs` : null },
    { key: 'retraining', figure: regionColleges ? `${n(regionColleges)} colleges in your counties` : null },
    { key: 'grants', figure: grantRows.length ? `${grantRows.length}${grantRows.length >= 50 ? '+' : ''} open for ${homeState}` : null },
    { key: 'partners', figure: partnerCount || state.partners.length ? `${n(Math.max(partnerCount, state.partners.length))} partners` : null },
    { key: 'reports', figure: null },
  ]

  return {
    orgId: institutionId,
    slug,
    base,
    variant: partner ? 'partner' : 'full',
    demo: isDemo,
    canEdit: args.canEdit && !isDemo,
    org: { name: inst.name, programName: inst.programBrandName ?? '', tagline: profile.tagline ?? '', logoUrl: inst.logoUrl, orgType: inst.orgType },
    home,
    counties,
    employers,
    employersSource,
    jobKinds,
    metros: metroOptions,
    suggestedMarkets,
    marketDetail,
    incentives,
    grants: grantRows.slice(0, 5).map((g) => ({ title: g.title, agency: g.agency, closesAt: g.closesAt ? new Date(g.closesAt).toISOString() : null, url: g.url })),
    grantsCount: homeState ? grantRows.length : null,
    regionLayoffs90d,
    landingJobs: (snapshot?.louisvilleJobs ?? []).slice(0, 4).map((j) => ({ title: j.title, company: j.company, city: j.city })),
    state,
    markets,
    campaigns,
    modules,
    todos: buildTodos(state, signals),
  }
}

/**
 * The open to-dos of one organization, for other features (the Monday email, claude/louisville-monday-email). Same
 * bounded reads as the portal; [] for an organization that does not use the program builder or on any failure.
 */
export async function listOpenTodos(institutionId: string): Promise<Todo[]> {
  try {
    const inst = await prisma.institution.findUnique({ where: { id: institutionId }, select: { slug: true, orgType: true, isDemo: true } })
    if (!inst || !usesProgramBuilder(inst.orgType)) return []
    const base = orgAppPath(inst.slug, 'workforce')
    const d = await loadProgramBuilder({ institutionId, slug: inst.slug, base, isDemo: inst.isDemo, canEdit: false })
    return d.todos
  } catch (err) {
    console.error('listOpenTodos failed:', err)
    return []
  }
}
