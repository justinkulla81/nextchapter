import 'server-only'
// The program builder's reads (pure parts in ./program-builder.ts). Everything is read from stored snapshots or with
// bounded queries, never a scan of the job board:
// - jobs per county: the region board's shared snapshot when she has a region board (regionJobCounts, no read of its own), else
//   the board-figures cron's org-job-stats:<state> row per state of her metro (~6-9 KB each)
// - markets: the 'metro-stats' row (~150 KB, held 6 hours per instance by loadMetroStats) and, for Louisville's three
//   demo markets, the 'demo-louisville-talent' row (~27 KB)
// - county names, colleges and 90-day layoffs: GeoArea by id for her metro's counties (~15 rows)
// - grants: the open FundingOpportunity list (≤500 narrow rows), held an hour per instance and state
// - campaign visits: one grouped count of the public page-view log since the oldest campaign (one row out per campaign)
// Event to-dos (layoffs, posts to approve, partners who joined) come from the org live feed, so nothing here reads notices.
// Data use: about 2 MB per instance per hour at most, well under 0.1 GB a day.

import { prisma } from '@/lib/prisma'
import { memoTtl } from '@/lib/db/heavy'
import { readBoardFigure } from '@/lib/jobs/stored-board-figures'
import { loadMetroStats } from '@/lib/rankings/place-lists-data'
import { regionForOrg } from '@/lib/regions/region-org'
import { readCampaignLinks } from './edo-reports'
import { campaignCounters } from '@/lib/notifications/org-notifications'
import { regionJobCounts } from '@/lib/regions/region-board-server'
import { loadCountyContext } from './county-context-data'
import { currentMetro } from './metro-compare-data'
import { shortMetroName } from './metro-compare'
import { placeKeys } from './places'
import { readLocal } from './local'
import { opportunitiesForKinds } from '@/lib/funding-opportunities/store'
import { fitsEconomicDevelopment } from '@/lib/funding-opportunities/eligibility'
import { RELOCATE_PROGRAMS } from '@/lib/relocate/programs'
import { loadDemoSnapshot, readMarketTracks } from '@/lib/demo/louisville-talent-data'
import { campaignUrl } from '@/lib/campaigns/campaign-links'
import { regionLayoffTodos } from './layoff-outreach'
import { openRelocatorTodos } from './relocators'
import { brokenNewcomerLinkTodos } from '@/lib/newcomers/link-check-server'
import { orgHostKindOf } from '@/lib/higher-ed/workspaces'
import type { EventTodo } from './program-builder'
import { DEFAULT_MARKETS, LOUISVILLE_CBSA, SOC_MAJOR, recruitMatches, type DemoSnapshot } from '@/lib/demo/louisville-talent'
import { mainOrigin, orgAppPath, orgAppUrl } from '@/lib/org-hosts'
import topEmployersFile from './data/louisville-top-employers.json'
import {
  PARTNER_STEP_KEYS, buildSetupTodos, progressLine, campaignHref, demoProgram, readDismissed, readDrafts, readMarkets, readProgram, splitTodos,
  type ModuleKey, type ProgramState, type SetupDrafts, type Todo, type TrackKey,
} from './program-builder'
import { industryChoices, readLayoffMin, readTrackedIndustries } from './industries'
import { regionIndustries } from './industries-data'
import { currentSetupStep, readSkipped, setupSteps, type SetupFacts, type SetupStep, type SetupStepKey } from './setup-sequence'

const DAY = 86_400_000
const WORKFORCE_TYPES = new Set(['ECONOMIC_DEVELOPMENT', 'CHAMBER', 'WORKFORCE_BOARD'])
// Every workforce organization (all but colleges) sets up with the program builder; its org-type choice offers these three.
export const usesProgramBuilder = (orgType: string) => orgType !== 'COLLEGE'
export const BUILDER_ORG_TYPES = WORKFORCE_TYPES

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
  org: { name: string; programName: string; tagline: string; logoUrl: string | null; accentColor: string | null; orgType: string }
  home: { cbsa: string; name: string; city: string; state: string } | null
  counties: CountyOption[]
  employers: EmployerRow[]
  employersSource: string | null
  jobKinds: { code: string; label: string; n: number | null }[]
  metros: MetroOption[]
  suggestedMarkets: string[]
  /** The Industries step: the region's suggested industries, the rest, what is tracked and the layoff size; null without a region. */
  industries?: { suggested: ReturnType<typeof industryChoices>['suggested']; others: ReturnType<typeof industryChoices>['others']; tracked: string[]; layoffMin: number } | null
  marketDetail: Record<string, MarketDetail>
  incentives: { program: string; place: string; pays: string; url: string }[]
  grants: { title: string; agency: string; closesAt: string | null; url: string }[]
  grantsCount: number | null
  regionLayoffs90d: number | null
  landingJobs: { title: string; company: string; city: string | null }[]
  state: ProgramState
  markets: { cbsa: string; tracks: TrackKey[] }[]
  campaigns: Record<string, { link: string | null; visits: number }>
  campaignPages: { page: string | null; markets: Record<string, string> | null }
  /** The setup registry's steps with what is done, the step to open, and what she skipped. */
  steps: SetupStep[]
  initial: SetupStepKey | null
  skipped: SetupStepKey[]
  drafts: SetupDrafts
  modules: ModuleFigure[]
  /** The standing setup list, and what she dismissed from it. */
  todos: Todo[]
  dismissedTodos: Todo[]
  /** What is happening now (eventTodos), filled in by the page that shows the program home. */
  events: EventTodo[]
}

const EMPLOYERS = (topEmployersFile as { employers: { e: string; c: string[]; m: boolean; n: number; s: 'in' | 'missing' | 'none_open' }[] }).employers

type StateFigure = { cityJobs: { city: string; open: number; entry: number }[] }
type CityTop = { tops: Record<string, { name: string; n: number }[]> }

const grantsFor = memoTtl(60 * 60_000, (state: string) => state, async (state: string) =>
  opportunitiesForKinds(['LOCAL_GOV', 'NONPROFIT'], { state, limit: 50 }).catch(() => []))

/** The three demo markets' extra detail come from the Louisville demo snapshot; null anywhere else or when it is missing. */
async function snapshotFor(homeCbsa: string | null): Promise<DemoSnapshot | null> {
  if (homeCbsa !== LOUISVILLE_CBSA) return null
  return loadDemoSnapshot().catch(() => null)
}

/**
 * Where campaign links go. Today the landing page that exists is Louisville's (/demo/louisville-talent), which takes any metro
 * by its code since #2068, so a campaign gets a link when her region is Louisville.
 * TODO(claude/louisville-campaigns): when the campaign-link builder and "<home> vs your city" pages merge, point other home
 * regions at their own page here.
 */
export function campaignPages(homeCbsa: string | null): { page: string | null; markets: Record<string, string> | null } {
  if (homeCbsa !== LOUISVILLE_CBSA) return { page: null, markets: {} }
  return { page: `${mainOrigin()}/demo/louisville-talent`, markets: null }
}

/** Page views of each campaign's link since it started (the site's own public page-view log; the owner's IPs are not logged). */
async function campaignVisits(institutionId: string, campaigns: ProgramState['campaigns']): Promise<Record<string, number>> {
  if (!campaigns.length) return {}
  const keyed = campaigns.filter((c) => c.link)
  if (keyed.length) {
    // A campaign started on a campaign link: the visits /i/<slug>/c/<key> counted (the Campaign report's own count).
    const since = new Date(Date.now() - 90 * DAY)
    const keys = keyed.map((c) => c.link as string)
    const rows = await prisma.$queryRaw<{ link: string; n: bigint }[]>`
      select properties->>'campaignLink' as link, count(*) n from "AnalyticsEvent"
       where event = 'campaign_link_visited' and "createdAt" >= ${since} and properties->>'institutionId' = ${institutionId}
         and properties->>'campaignLink' = any(${keys}) group by 1`.catch(() => [])
    const byKey = new Map(rows.map((r) => [r.link, Number(r.n)]))
    const out: Record<string, number> = Object.fromEntries(keyed.map((c) => [c.id, byKey.get(c.link as string) ?? 0]))
    const rest = campaigns.filter((c) => !c.link)
    return rest.length ? { ...(await campaignVisits(institutionId, rest)), ...out } : out
  }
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

/** Is this organization a partner another organization invited (it opened its portal from an invite)? */
async function isInvitedPartner(institutionId: string): Promise<boolean> {
  return (await prisma.ecosystemPartner.count({ where: { linkedInstitutionId: institutionId } }).catch(() => 0)) > 0
}

/** The counts the setup steps read that WorkforceOverview already has. */
export type OverviewFacts = Pick<SetupFacts, 'otherStaff' | 'staffRoles' | 'partnersInvited' | 'partnersJoined' | 'memberCompanies'>

export async function loadProgramBuilder(args: { institutionId: string; slug: string; base: string; isDemo: boolean; canEdit: boolean; facts: OverviewFacts; requestedStep?: string | null }): Promise<BuilderData> {
  const { institutionId, slug, base, isDemo } = args
  const inst = await prisma.institution.findUniqueOrThrow({
    where: { id: institutionId },
    select: { name: true, programBrandName: true, logoUrl: true, accentColor: true, orgType: true, enabledFeatures: true, profile: true },
  })
  const profile = (inst.profile ?? {}) as { tagline?: string }
  const local = readLocal(inst.enabledFeatures)
  const [homeMetro, ctxFile, metroStatsFile, partner] = await Promise.all([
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
  // The counties on her region board count what the board shows (its shared snapshot: no read of its own), so Admin, the feed
  // and the public board agree; a county off the board keeps the per-state city figure.
  const board = regionForOrg(inst.enabledFeatures)
  const boardCounts = board ? await regionJobCounts(board).catch(() => null) : null
  if (board && boardCounts) for (const c of board.counties) if (fips.includes(c.fips)) jobsByFips.set(c.fips, boardCounts.byFips.get(c.fips) ?? { open: 0, entry: 0 })
  const counties: CountyOption[] = geo
    .map((g) => ({ fips: g.id, name: g.name, state: g.state, jobs: jobsByFips.get(g.id)?.open ?? 0, entry: jobsByFips.get(g.id)?.entry ?? 0, colleges: g.higherEdCount, layoffs90d: g.layoffs90d }))
    .sort((a, b) => b.jobs - a.jobs)

  // The largest employers and whether their jobs are in: the Louisville coverage list, else the anchor city's top hiring employers.
  let employers: EmployerRow[] = []
  let employersSource: string | null = null
  if (home?.cbsa === LOUISVILLE_CBSA) {
    employers = EMPLOYERS.map((e) => ({ name: e.e, counties: e.c, member: e.m, jobs: e.n, status: e.s }))
    employersSource = 'NextChapter’s check of the region’s largest employers, December 2026'
  } else if (local) {
    const top = await readBoardFigure<CityTop>(`org-city-top:${local.anchorState}`).catch(() => null)
    const list = top?.tops?.[local.anchorCity.toLowerCase()] ?? []
    employers = list.slice(0, 30).map((e) => ({ name: e.name, counties: [], member: false, jobs: e.n, status: 'in' as const }))
    employersSource = employers.length ? `Employers with the most open jobs in ${local.anchorCity} on our board` : null
  }

  const snapshot = await snapshotFor(home?.cbsa ?? null)
  const louT = snapshot?.louisville.tracking ?? null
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

  // Suggested markets: Louisville's three demo markets, else the three metros that laid off the most white-collar workers.
  const suggestedMarkets = home?.cbsa === LOUISVILLE_CBSA
    ? [...DEFAULT_MARKETS]
    : [...metroOptions].filter((m) => m.laidOff12m != null).sort((a, b) => (b.laidOff12m ?? 0) - (a.laidOff12m ?? 0)).slice(0, 3).map((m) => m.cbsa)

  const marketDetail: Record<string, MarketDetail> = {}
  if (snapshot && louT) {
    // Each stored market's own row (BoardFigure 'metro-track:<cbsa>', read by key, never built here): the three defaults and
    // the markets she tracks, at most 8 + 3 rows.
    const wanted = [...new Set([...DEFAULT_MARKETS, ...readMarkets(inst.enabledFeatures).map((m) => m.cbsa)])]
    const stored = await readMarketTracks(wanted).catch(() => [])
    for (const track of stored) {
      const t = track.tracking
      marketDetail[track.cbsa] = {
        topEmployers: t.topEmployers.slice(0, 5),
        topTitles: t.topTitles.slice(0, 5),
        layoffs: { notices: t.layoffs.notices, workers: t.layoffs.workers, employers: t.layoffs.employers.slice(0, 3).map((e) => ({ employer: e.employer, workers: e.workers })) },
        matches: recruitMatches(t, louT, 3).map((r) => ({ employer: r.employer, workers: r.workers, fits: r.matches.map((x) => `${x.label} (${x.louisvilleOpen} open)`) })),
      }
    }
  }

  const homeState = local?.anchorState ?? null
  const incentives = RELOCATE_PROGRAMS.filter((p) => p.st === homeState && p.status !== 'closed').slice(0, 6).map((p) => ({ program: p.program, place: p.place, pays: p.pays, url: p.url }))
  // An economic development organization sees economic and workforce development money only (eligibility.ts).
  const grantRows = (homeState ? await grantsFor(homeState) : []).filter((g) => inst.orgType !== 'ECONOMIC_DEVELOPMENT' || fitsEconomicDevelopment(g))

  // Stored choices; a demo with nothing stored opens pre-filled (and never saves).
  let state = readProgram(inst.enabledFeatures)
  let markets = readMarkets(inst.enabledFeatures)
  let drafts = readDrafts(inst.enabledFeatures)
  if (isDemo && !state.startedAt && Object.keys(state.steps).length === 0) {
    const d = demoProgram(new Date(), { counties: counties.map((c) => c.fips), markets: suggestedMarkets })
    state = d.state
    if (!markets.length) markets = d.markets
    if (!Object.keys(drafts).length) drafts = d.drafts
  }
  // A demo's campaigns go through the organization's own campaign link for their market (/i/<slug>/c/<key>, counted in the
  // Campaign report like a real one), never the sales demo page.
  if (isDemo) {
    const links = readCampaignLinks(inst.enabledFeatures).filter((l) => !l.partnerId)
    state = { ...state, campaigns: state.campaigns.map((c) => (c.link ? c : { ...c, link: links.find((l) => l.market === c.cbsa)?.key })) }
  }
  const skipped = readSkipped((inst.enabledFeatures as { setupSkipped?: unknown } | null)?.setupSkipped)
  const steps = setupSteps({
    ...args.facts,
    orgSaved: !!(inst.logoUrl || inst.accentColor) || state.steps.org?.status === 'done',
    region: local ? { label: `${local.anchorCity}, ${local.anchorState}`, radiusMiles: local.radiusMiles } : null,
    trackedMarkets: markets.map((m) => m.cbsa),
    trackedIndustries: readTrackedIndustries(inst.enabledFeatures),
    campaigns: state.campaigns.length,
    rulesSaved: state.steps.rules?.status === 'done',
    staffDrafted: drafts.staff?.rows ?? 0,
    partnersDrafted: (drafts.partners?.rows ?? 0) + (drafts.companies?.rows ?? 0),
  })

  // The Industries step's suggestions: the home region's industries (one stored figure by key, or the bundled county figures).
  const industryFig = home && !partner ? await regionIndustries(home.cbsa).catch(() => null) : null
  const industries = home && !partner
    ? { ...industryChoices(industryFig), tracked: readTrackedIndustries(inst.enabledFeatures), layoffMin: readLayoffMin(inst.enabledFeatures) }
    : null

  const regionLayoffs90d = counties.length ? counties.reduce((t, c) => t + c.layoffs90d, 0) : null
  const chosen = state.region.counties.length ? counties.filter((c) => state.region.counties.includes(c.fips)) : counties
  const regionJobs = chosen.reduce((t, c) => t + c.jobs, 0)
  const regionEntry = chosen.reduce((t, c) => t + c.entry, 0)
  const regionColleges = chosen.reduce((t, c) => t + c.colleges, 0)

  const pages = campaignPages(home?.cbsa ?? null)
  const visits = await campaignVisits(institutionId, state.campaigns)
  // A demo's linked campaigns with no real visits show the sample counts its feed and Campaign report show.
  if (isDemo && state.campaigns.some((c) => c.link && !visits[c.id])) {
    const sample = await campaignCounters(institutionId)
    for (const c of state.campaigns) if (c.link && !visits[c.id]) visits[c.id] = sample.get(c.link)?.visits ?? 0
  }
  const campaigns: BuilderData['campaigns'] = {}
  for (const c of state.campaigns) campaigns[c.id] = { link: c.link ? campaignUrl(slug, c.link) : campaignHref(pages, slug, c), visits: visits[c.id] ?? 0 }
  const n = (x: number) => x.toLocaleString('en-US')
  const marketNames = markets.map((m) => metroNames.get(m.cbsa)).filter(Boolean) as string[]
  const partnerTotal = args.facts.partnersInvited + args.facts.memberCompanies
  const modules: ModuleFigure[] = [
    { key: 'hiring', figure: regionJobs ? `${n(regionJobs)} jobs in your region` : null },
    { key: 'layoffs', figure: regionLayoffs90d ? `${n(regionLayoffs90d)} workers in layoff notices, 90 days` : null },
    { key: 'markets', figure: marketNames.length ? marketNames.slice(0, 3).join(', ') + (marketNames.length > 3 ? ` and ${marketNames.length - 3} more` : '') : null },
    { key: 'campaigns', figure: state.campaigns.length ? `${state.campaigns.length} running · ${n(Object.values(visits).reduce((a, b) => a + b, 0))} visits` : null },
    { key: 'internships', figure: regionEntry ? `${n(regionEntry)} entry and early-career jobs` : null },
    { key: 'retraining', figure: regionColleges ? `${n(regionColleges)} colleges in your counties` : null },
    { key: 'grants', figure: grantRows.length ? `${grantRows.length}${grantRows.length >= 50 ? '+' : ''} open for ${homeState}` : null },
    { key: 'partners', figure: partnerTotal ? `${n(partnerTotal)} partners and members` : null },
    { key: 'reports', figure: null },
  ]

  const variant: 'full' | 'partner' = partner ? 'partner' : 'full'
  const all = buildSetupTodos({
    steps, state, drafts, markets,
    marketNames: Object.fromEntries(markets.map((m) => [m.cbsa, metroNames.get(m.cbsa) ?? m.cbsa])),
    campaignLinks: Object.fromEntries(Object.entries(campaigns).map(([id, c]) => [id, c.link])),
    orgName: inst.programBrandName ?? inst.name,
    homeCity: local?.anchorCity ?? 'your region',
    publicUrl: orgAppUrl(slug, 'workforce'),
    setupHref: `${base}/admin`,
    hasLogo: !!inst.logoUrl,
    memberCompanies: args.facts.memberCompanies,
    only: variant === 'partner' ? PARTNER_STEP_KEYS : undefined,
  })
  const split = splitTodos(all, readDismissed(inst.enabledFeatures), state)

  return {
    orgId: institutionId,
    slug,
    base,
    variant,
    demo: isDemo,
    canEdit: args.canEdit && !isDemo,
    org: { name: inst.name, programName: inst.programBrandName ?? '', tagline: profile.tagline ?? '', logoUrl: inst.logoUrl, accentColor: inst.accentColor, orgType: inst.orgType },
    home,
    counties,
    employers,
    employersSource,
    jobKinds,
    metros: metroOptions,
    suggestedMarkets,
    industries,
    marketDetail,
    incentives,
    grants: grantRows.slice(0, 5).map((g) => ({ title: g.title, agency: g.agency, closesAt: g.closesAt ? new Date(g.closesAt).toISOString() : null, url: g.url })),
    grantsCount: homeState ? grantRows.length : null,
    regionLayoffs90d,
    landingJobs: (snapshot?.louisvilleJobs ?? []).slice(0, 4).map((j) => ({ title: j.title, company: j.company, city: j.city })),
    state,
    markets,
    campaigns,
    campaignPages: pages,
    steps,
    initial: currentSetupStep(steps, skipped, args.requestedStep),
    skipped,
    drafts,
    modules,
    todos: split.open,
    dismissedTodos: split.dismissed,
    events: [],
  }
}

/** The counts the setup steps read, for callers outside WorkforceOverview (a few bounded counts). */
async function overviewFacts(institutionId: string, plan: string): Promise<OverviewFacts> {
  const { institutionEntitlements } = await import('@/lib/plans/entitlements')
  const [otherStaff, partnersInvited, partnersJoined, memberCompanies] = await Promise.all([
    prisma.institutionUser.count({ where: { institutionId, revokedAt: null, role: { not: 'INSTITUTION_ADMIN' } } }),
    prisma.ecosystemPartner.count({ where: { institutionId, isSampleData: false, status: { not: 'UNINVITED' } } }),
    prisma.ecosystemPartner.count({ where: { institutionId, isSampleData: false, status: 'CONFIRMED' } }),
    prisma.memberCompany.count({ where: { institutionId } }),
  ])
  return { otherStaff, staffRoles: institutionEntitlements({ plan }).staffRoles, partnersInvited, partnersJoined, memberCompanies }
}

/**
 * The open setup to-dos of one organization (the standing list), for other features: the org live feed's count and the Monday
 * email. Same reads as the portal; [] for an organization that does not use the program builder, or on any failure.
 */
export async function listSetupTodos(institutionId: string): Promise<Todo[]> {
  try {
    const inst = await prisma.institution.findUnique({ where: { id: institutionId }, select: { slug: true, orgType: true, isDemo: true, plan: true } })
    if (!inst || !usesProgramBuilder(inst.orgType)) return []
    const d = await loadProgramBuilder({ institutionId, slug: inst.slug, base: orgAppPath(inst.slug, 'workforce'), isDemo: inst.isDemo, canEdit: false, facts: await overviewFacts(institutionId, inst.plan) })
    return d.todos
  } catch (err) {
    console.error('listSetupTodos failed:', err)
    return []
  }
}
/** The compact card on the organization's home: the standing list, what she dismissed, and the progress line. */
/**
 * What is happening now, next to the setup to-dos: layoffs in her region nobody has reached yet (layoff-outreach.ts, at most 60
 * narrow WARN rows and their outreach rows) and relocators waiting on her (relocators.ts, at most 100 narrow handoff rows). Each
 * leaves the list when the work is done there. Fail-soft: either source failing leaves the other.
 */
export async function eventTodos(institutionId: string, limit = 10): Promise<EventTodo[]> {
  const [layoffs, relocators, links] = await Promise.all([
    regionLayoffTodos(institutionId, limit).catch(() => []),
    openRelocatorTodos(institutionId, limit).catch(() => []),
    // Newcomer welcome items whose link the monthly check found broken (src/lib/newcomers/link-check.ts): one small read of the
    // organization row, and titles only when something is flagged.
    prisma.institution.findUnique({ where: { id: institutionId }, select: { slug: true, orgType: true, enabledFeatures: true } })
      .then((i) => (i ? brokenNewcomerLinkTodos(institutionId, i.enabledFeatures, orgAppUrl(i.slug, orgHostKindOf(i.orgType), '/region/benefits#list-h')) : []))
      .catch(() => []),
  ])
  return [
    ...layoffs.map((t) => ({ key: `layoff:${t.warnNoticeId}:${t.kind}`, source: 'layoff' as const, title: t.title, why: t.why, href: t.href })),
    ...relocators.map((t) => ({ key: `relocator:${t.id}`, source: 'relocator' as const, title: t.title, why: t.why, href: t.href })),
    ...links.map((t) => ({ key: `newcomer_link:${t.id}`, source: 'newcomer_link' as const, title: t.title, why: t.why, href: t.href })),
  ].slice(0, limit)
}

export async function setupTodosCard(institutionId: string): Promise<{ open: Todo[]; dismissed: Todo[]; progress: { on: number; total: number; line: string }; events: EventTodo[] } | null> {
  try {
    const inst = await prisma.institution.findUnique({ where: { id: institutionId }, select: { slug: true, orgType: true, isDemo: true, plan: true } })
    if (!inst || !usesProgramBuilder(inst.orgType)) return null
    const d = await loadProgramBuilder({ institutionId, slug: inst.slug, base: orgAppPath(inst.slug, 'workforce'), isDemo: inst.isDemo, canEdit: false, facts: await overviewFacts(institutionId, inst.plan) })
    const steps = d.variant === 'partner' ? d.steps.filter((s) => PARTNER_STEP_KEYS.includes(s.key)) : d.steps
    const events = await eventTodos(institutionId)
    return { open: d.todos, dismissed: d.dismissedTodos, progress: progressLine(steps), events }
  } catch (err) {
    console.error('setupTodosCard failed:', err)
    return null
  }
}

/** The same list, under the name the Monday email build asked for. */
export const listOpenTodos = listSetupTodos
