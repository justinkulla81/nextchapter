import 'server-only'
import { prisma } from '@/lib/prisma'
import { memoTtl } from '@/lib/db/heavy'
import { readProfile, regionAreas } from '@/lib/higher-ed/profile'
import { countyOfProgram } from '@/lib/relocate/match'
import { loadCountyContext } from '@/lib/workforce/county-context-data'
import { getMetroStats, ownMetroFor } from '@/lib/workforce/peer-compare-data'
import { countyKey, noticeInRegion, regionFromProfileAreas } from '@/lib/warn/region-export-rules'
import type { MetroStat } from '@/lib/rankings/metro-places'
import { readLocal } from '@/lib/workforce/local'
import { marketJobs } from '@/lib/workforce/market-jobs'
import { moverInterest } from './relocation-network-server'
import { buildAttraction, readHousehold, readIntent, sampleAttraction, timingBucket, type IncomingPerson } from './edo-attraction'
import { loadMoveCounts } from './move-verification-data'
import { areaWageHistory } from './county-wage-history'
import { loadAiWorkforce } from './ai-retraining-data'
import { yearPeriod, type AnnualReportInput } from './annual-report'
import { REGIONS } from '@/lib/regions/regions'
import { trackedMarketCodes } from './org-markets-rules'
import { regionBoardGlance, regionJobCounts } from '@/lib/regions/region-board-server'
import { regionForOrg } from '@/lib/regions/region-org'
import { campaignCounters, campaignLiveSince } from '@/lib/notifications/org-notifications'
import { suggestedFor } from '@/lib/regions/relocation-prompt-server'
import { moveSettingsFrom } from './move-verification'
import { seenCounts } from '@/lib/get-noticed/server'
import { loadBoardVisitors } from '@/lib/regions/board-visits-server'
import { campaignEnough, checkinsEnough } from '@/lib/regions/portal-thresholds'
import { grantProgramFor, pickGrantPeriod, priorGrantPeriod } from './grant-config'
import { loadGrantProgram } from './grant-program-data'
import {
  OTHER, REGION, UNKNOWN, buildActivityReport, buildBoardSummary, gapLine, originFrom, quarterPeriod, suggestedSection, moveSection, type MoversReport, buildCampaignReport, buildEmployerReport, buildGrantReport, buildMarketTracker, monthKey, periodsFor,
  readCampaignLinks, readCampaignSpend, noticedCells,
  type CampaignCounts, type CampaignRow, type MarketName, type MetroFigures, type Period, type PersonRow, type ReportKey,
} from './edo-reports'

// Reads behind the Reports screen (src/lib/workforce/edo-reports.ts builds them). Data use, per organization:
//   - its list: InstitutionMember rows with narrow candidate columns, at most 20,000 × ~200 B (One Louisville: 210 rows, ~40 KB)
//   - first résumé per person (one grouped row each) and applications by its people (NativeJobApplication, ~60 B a row, 2 years)
//   - campaign events: two grouped AnalyticsEvent counts (a few dozen rows) by the (event, createdAt) index
//   - Get noticed: two ApplicationFlag counts by the (institutionId, seenAt) index (src/lib/get-noticed/)
//   - WARN notices in the region's states for two months (≤2,000 × ~100 B) and the cached metro-stats figure (shared, held an hour)
//   - movers, returners and locals: three JSON paths of each person's profile (~70 B a row; One Louisville: 210 rows, ~15 KB)
//   - Monthly activity: the rows above, the grouped campaign counts, one summed BoardJobStat row and the region board's visitors
//     (BoardVisitDay grouped by source: ~15 rows × ~40 B)
//   - the gap line on each Essentials report: the people rows (held 10 minutes) and, with Complete or on a demo, the mover check-ins
// Held 10 minutes per organization, so a few dozen report views a day stay well under 0.05 GB a day.

const DAY = 86_400_000
const MAX_PEOPLE = 20_000
/** The day campaign links started counting visits and sign-ups (this release). Earlier periods say "Collected from" this date. */
export const CAMPAIGN_TRACKING_FROM = '2026-12-21'

const figuresOf = (m: MetroStat): MetroFigures => ({
  cbsa: m.cbsa, name: m.name, openings: m.openings, openingsPer1k: m.openingsPer1k, layoffsPer1k: m.layoffsPer1k,
  aiOpeningExposure: m.aiOpeningExposure, payMed: m.payMed, wcGrowth: m.wcGrowth,
})

/** A "City, ST" as a metro (CBSA code), through its county; null when the place is not in any metro. */
export async function placeToMetro(metros: MetroStat[]) {
  const { placeCounty } = await loadCountyContext()
  const metroOfCounty = new Map<string, string>()
  for (const m of metros) for (const f of m.counties) metroOfCounty.set(f, m.cbsa)
  return (city: string | null | undefined, state: string | null | undefined): string | null => {
    if (!city || !state) return null
    const fips = countyOfProgram({ st: state.toUpperCase(), city: city.toLowerCase() }, placeCounty)
    return (fips && metroOfCounty.get(fips)) || null
  }
}

async function orgBasics(institutionId: string) {
  const inst = await prisma.institution.findUniqueOrThrow({ where: { id: institutionId }, select: { id: true, slug: true, name: true, profile: true, enabledFeatures: true, orgType: true, isDemo: true, plan: true } })
  const stats = await getMetroStats()
  const metros = stats?.metros ?? []
  const own = metros.length ? await ownMetroFor(inst, metros).catch(() => null) : null
  // The same rule Admin and the feed use (an economic development org with none stored tracks the three defaults).
  const trackedCodes = trackedMarketCodes(inst.enabledFeatures, inst.orgType)
  const tracked = trackedCodes.map((c) => metros.find((m) => m.cbsa === c)).filter((m): m is MetroStat => !!m)
  return { inst, metros, own, tracked, edition: stats?.edition ?? null }
}

/** The organization's people as report rows: where they live (as a market), whether they'd move, résumé, applications, outcome. */
async function loadPeople(institutionId: string, own: MetroStat | null, tracked: MetroStat[], metros: MetroStat[], sample = false): Promise<PersonRow[]> {
  const members = await prisma.institutionMember.findMany({
    where: { institutionId, status: { not: 'OPTED_OUT' } },
    take: MAX_PEOPLE,
    select: {
      createdAt: true, claimedAt: true, candidateId: true,
      candidate: { select: { currentCity: true, currentState: true, openToRelocation: true, journeyStage: true, journeyStageChangedAt: true } },
      consents: { where: { scope: 'SHARE_OUTCOME' }, orderBy: { changedAt: 'desc' }, take: 1, select: { granted: true } },
    },
  })
  const ids = [...new Set(members.map((m) => m.candidateId).filter((x): x is string => !!x))]
  const since = new Date(Date.now() - 2 * 365 * DAY)
  const firstResume = new Map<string, Date>()
  const apps = new Map<string, Date[]>()
  for (let i = 0; i < ids.length; i += 5000) {
    const chunk = ids.slice(i, i + 5000)
    const [resumes, applied] = await Promise.all([
      prisma.resume.groupBy({ by: ['candidateId'], where: { candidateId: { in: chunk } }, _min: { uploadedAt: true } }),
      prisma.nativeJobApplication.findMany({ where: { candidateId: { in: chunk }, createdAt: { gte: since } }, select: { candidateId: true, createdAt: true }, take: 50_000 }),
    ])
    for (const r of resumes) if (r._min.uploadedAt) firstResume.set(r.candidateId, r._min.uploadedAt)
    for (const a of applied) apps.set(a.candidateId, [...(apps.get(a.candidateId) ?? []), a.createdAt])
  }
  // What each person said at sign-up (movers, returners and locals): three JSON paths on their profile, ~70 B a row.
  // The region question's timing (0_3, 3_6, 6_12, not_sure) rides on the same read: ~8 B more a row.
  const said = new Map<string, { intent: string | null; home: string | null; lived: string | null; timing: string | null }>()
  for (let i = 0; i < ids.length; i += 5000) {
    const chunk = ids.slice(i, i + 5000)
    const rows = await prisma.$queryRaw<{ id: string; intent: string | null; home: string | null; lived: string | null; timing: string | null }[]>`
      select id, "journeyDetails"->'relocationIntent'->>'intent' as intent, "journeyDetails"->'comeHome'->>'institutionId' as home,
        "journeyDetails"->'relocationIntent'->>'livedBefore' as lived, "journeyDetails"->'relocationIntent'->>'timing' as timing
      from "CandidateProfile" where id = any(${chunk}::text[])`.catch(() => [])
    for (const r of rows) said.set(r.id, { intent: r.intent, home: r.home, lived: r.lived, timing: r.timing })
  }
  const metroOf = await placeToMetro(metros)
  const trackedSet = new Set(tracked.map((m) => m.cbsa))
  const marketOf = (city: string | null | undefined, state: string | null | undefined): string => {
    if (!city || !state) return UNKNOWN
    const cbsa = metroOf(city, state)
    if (!cbsa) return OTHER
    if (own && cbsa === own.cbsa) return REGION
    return trackedSet.has(cbsa) ? cbsa : OTHER
  }
  return members.map((m) => {
    const c = m.candidate
    // SHARE_OUTCOME is on unless the person turned it off (InstitutionConsent: no row = the default).
    const shares = m.consents[0]?.granted !== false
    const market = c ? marketOf(c.currentCity, c.currentState) : UNKNOWN
    const s = m.candidateId ? said.get(m.candidateId) : undefined
    const row: PersonRow = {
      listedAt: m.createdAt,
      joinedAt: m.candidateId ? m.claimedAt ?? m.createdAt : null,
      market,
      origin: originFrom({ market, comeHome: s?.home === institutionId, intent: s?.intent, livedBefore: s?.lived }),
      movingHere: s?.intent === 'yes' || s?.intent === 'maybe',
      timing: s?.timing ?? null,
      openToMove: !!c?.openToRelocation,
      firstResumeAt: m.candidateId ? firstResume.get(m.candidateId) ?? null : null,
      applications: m.candidateId ? apps.get(m.candidateId) ?? [] : [],
      landedAt: c?.journeyStage === 'LANDED' && shares ? c.journeyStageChangedAt ?? null : null,
    }
    return sample && m.candidateId ? withSampleFunnel(row, m.candidateId, c?.journeyStage ?? null) : row
  })
}

/**
 * A demo's made-up people have no résumé files or applications on the board (the generator, ./demo.ts, writes neither), so the
 * funnel would show hires above applications. For a demo only, each sample person past exploring gets a résumé on the day they
 * joined, and each one applying or further gets one to three applications that day, so the funnel narrows the way a real one does.
 */
function withSampleFunnel(row: PersonRow, candidateId: string, stage: string | null): PersonRow {
  if (!row.joinedAt || !stage) return row
  let h = 0
  for (const ch of candidateId) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  const at = row.joinedAt.getTime()
  const applying = ['APPLYING', 'INTERVIEWING', 'OFFER', 'LANDED'].includes(stage)
  const firstResumeAt = row.firstResumeAt ?? (applying || (stage === 'PREPARING' && h % 3 !== 0) ? new Date(at + 60_000) : null)
  const applications = row.applications.length || !applying ? row.applications : Array.from({ length: 1 + (h % 3) }, (_, k) => new Date(at + (k + 2) * 60_000))
  return { ...row, firstResumeAt, applications }
}

const marketNames = (tracked: MetroStat[]): MarketName[] => tracked.map((m) => ({ key: m.cbsa, name: m.name }))

async function campaignCounts(institutionId: string, from: Date, to: Date): Promise<Map<string, CampaignCounts>> {
  const rows = await prisma.$queryRaw<{ link: string; event: string; n: bigint }[]>`
    select properties->>'campaignLink' as link, event, count(*) as n from "AnalyticsEvent"
    where event in ('campaign_link_visited', 'he_member_joined') and "createdAt" >= ${from} and "createdAt" < ${to}
      and properties->>'institutionId' = ${institutionId} and properties->>'campaignLink' is not null
    group by 1, 2`.catch(() => [])
  const out = new Map<string, CampaignCounts>()
  for (const r of rows) {
    const c = out.get(r.link) ?? { visits: 0, signups: 0 }
    if (r.event === 'campaign_link_visited') c.visits += Number(r.n)
    else c.signups += Number(r.n)
    out.set(r.link, c)
  }
  return out
}

async function regionLayoffs(profile: unknown, now: Date) {
  const areas = regionFromProfileAreas(regionAreas(readProfile(profile).region))
  if (!areas.length) return { notices: 0, workers: 0, prevWorkers: 0 }
  const { current, prior } = periodsFor('market', now)
  const rows = await prisma.warnNotice.findMany({
    where: { dismissedAt: null, state: { in: areas.map((a) => a.state) }, OR: [{ noticeDate: { gte: prior.from, lt: current.to } }, { noticeDate: null, effectiveDate: { gte: prior.from, lt: current.to } }] },
    select: { state: true, county: true, employees: true, noticeDate: true, effectiveDate: true },
    take: 2000,
  })
  const inRegion = rows.filter((r) => noticeInRegion(r, areas))
  const at = (r: (typeof rows)[number]) => (r.noticeDate ?? r.effectiveDate)!.getTime()
  const cur = inRegion.filter((r) => at(r) >= current.from.getTime())
  const prev = inRegion.filter((r) => at(r) < current.from.getTime())
  return { notices: cur.length, workers: cur.reduce((n, r) => n + (r.employees ?? 0), 0), prevWorkers: prev.reduce((n, r) => n + (r.employees ?? 0), 0) }
}

/**
 * The organization's people for the attraction dashboard: where they live, their move plans and their résumé keywords (counted
 * against the skills list, never shown). Move plans are newer profile data; they are read by name from the profile row as JSON,
 * so a column that does not exist yet reads as empty rather than failing: relocationIntent (or planToMove / plansToMove),
 * relocationTiming (or moveTiming / relocationTimeline), relocationHouseholdSize (or householdSize).
 * The region sign-up question stores its answer on journeyDetails.relocationIntent ({ intent, timing, household }; src/lib/regions/
 * relocation-intent.ts) and is read first. Its household is a choice, not a size: "just me" reads as 1, "with a partner who also
 * needs a job" as 2 and "with family" as 3 (at least three people).
 * At most 5,000 people × ~300 B, plus the plan fields (~60 B each).
 */
async function loadIncoming(institutionId: string, own: MetroStat | null, tracked: MetroStat[], metros: MetroStat[]): Promise<IncomingPerson[]> {
  const members = await prisma.institutionMember.findMany({
    where: { institutionId, candidateId: { not: null }, status: { not: 'OPTED_OUT' } },
    take: 5000,
    select: { createdAt: true, claimedAt: true, candidateId: true, candidate: { select: { currentCity: true, currentState: true, openToRelocation: true, resumeKeywords: true, primaryFunction: true } } },
  })
  const ids = members.map((m) => m.candidateId!)
  const plans = new Map<string, { intent: unknown; timing: unknown; household: unknown }>()
  for (let i = 0; i < ids.length; i += 2000) {
    const chunk = ids.slice(i, i + 2000)
    const rows = await prisma.$queryRaw<{ id: string; intent: string | null; timing: string | null; household: string | null }[]>`
      select c.id,
        coalesce(j->'journeyDetails'->'relocationIntent'->>'intent', j->>'relocationIntent', j->>'planToMove', j->>'plansToMove') as intent,
        coalesce(j->'journeyDetails'->'relocationIntent'->>'timing', j->>'relocationTiming', j->>'moveTiming', j->>'relocationTimeline') as timing,
        coalesce(case j->'journeyDetails'->'relocationIntent'->>'household' when 'just_me' then '1' when 'partner_job' then '2' when 'family' then '3' end,
          j->>'relocationHouseholdSize', j->>'householdSize') as household
      from "CandidateProfile" c, lateral (select to_jsonb(c) as j) x
      where c.id = any(${chunk}::text[])`.catch(() => [])
    for (const r of rows) plans.set(r.id, { intent: r.intent, timing: r.timing, household: r.household })
  }
  const metroOf = await placeToMetro(metros)
  const trackedSet = new Set(tracked.map((m) => m.cbsa))
  return members.map((m) => {
    const c = m.candidate
    const cbsa = metroOf(c?.currentCity, c?.currentState)
    const market = !c?.currentCity || !c.currentState ? UNKNOWN : !cbsa ? OTHER : own && cbsa === own.cbsa ? REGION : trackedSet.has(cbsa) ? cbsa : OTHER
    const plan = plans.get(m.candidateId!)
    const intentRaw = plan?.intent === 'true' ? true : plan?.intent === 'false' ? false : plan?.intent
    return {
      joinedAt: m.claimedAt ?? m.createdAt,
      market,
      intent: readIntent(intentRaw, !!c?.openToRelocation),
      timing: timingBucket(plan?.timing),
      household: readHousehold(plan?.household),
      keywords: c?.resumeKeywords ?? [],
      field: c?.primaryFunction ?? null,
      candidateId: m.candidateId!,
    }
  })
}

/** Views of the jobs posted through the organization's board in a period (BoardJobStat, by the month a job was posted); null before views were counted. */
async function boardViews(institutionId: string, period: Period): Promise<number | null> {
  const rows = await prisma.$queryRaw<{ n: bigint | null }[]>`
    select sum(s.views) as n from "BoardJobStat" s join "ExclusiveJobPosting" p on p.id = s."postingId"
    where s."institutionId" = ${institutionId} and p."createdAt" >= ${period.from} and p."createdAt" < ${period.to}`.catch(() => null)
  return rows ? Number(rows[0]?.n ?? 0) : null
}

/** The month's (or quarter's) activity: people, where they came from, and views of the board's jobs. */
async function activityFor(institutionId: string, current: Period, prior: Period) {
  const { inst, metros, own, tracked } = await orgBasics(institutionId)
  // The region board the organization runs (RegionConfig.ownerSlug): its visitors by source (one grouped read of BoardVisitDay).
  const board = REGIONS.find((r) => r.ownerSlug === inst.slug) ?? null
  // The board the figures that are always full come from: the one it runs, else its region's (the shared snapshot, no read).
  const glanceRegion = board ?? regionForOrg(inst.enabledFeatures)
  const [people, counts, suggested, views, visits, glance] = await Promise.all([
    loadPeople(institutionId, own, tracked, metros, inst.isDemo),
    campaignCounts(institutionId, current.from, current.to),
    suggestedFor(inst, current.from, current.to).catch(() => null),
    boardViews(institutionId, current),
    board ? loadBoardVisitors(board.slug, current.from, current.to) : Promise.resolve(null),
    glanceRegion ? regionBoardGlance(glanceRegion).catch(() => null) : Promise.resolve(null),
  ])
  const report = buildActivityReport({ people, period: current, prior, links: readCampaignLinks(inst.enabledFeatures), counts, suggested, boardViews: views, boardVisits: visits, trackingFrom: CAMPAIGN_TRACKING_FROM })
  report.glance = { openJobs: glance?.jobs ?? null, employers: glance?.employers ?? null, jobViews: views }
  // An organization with a state grant (grant-config.ts): the month's application lines, leads and counts by county.
  const cfg = grantProgramFor(inst)
  report.program = cfg ? await loadGrantProgram(inst, cfg, { key: 'month', label: current.label, from: current.from, to: current.to }).catch((e) => {
    console.error('[reports] grant program', e)
    return null
  }) : null
  return { key: 'activity' as const, report, regionName: own?.name ?? null }
}

/** The quarterly CSV for the state report: this quarter so far, or the one before. */
export async function loadActivityQuarter(institutionId: string, previous: boolean) {
  const now = new Date()
  const b = previous ? 1 : 0
  return activityFor(institutionId, quarterPeriod(now, b), quarterPeriod(now, b + 1))
}

/**
 * The gap line on each Essentials report: people who say they are moving here in the period, and the confirmed moves (a Complete
 * report) when `withConfirmed`. Held 10 minutes per organization and period.
 */
export const loadGapLine = memoTtl(
  10 * 60_000,
  (institutionId: string, period: Period, withConfirmed: boolean) => `${institutionId}|${period.from.toISOString()}|${period.to.toISOString()}|${withConfirmed ? 1 : 0}`,
  async (institutionId: string, period: Period, withConfirmed: boolean) => {
    const { inst, metros, own, tracked } = await orgBasics(institutionId)
    const [people, confirmed] = await Promise.all([loadPeople(institutionId, own, tracked, metros, inst.isDemo), withConfirmed ? movesFor(inst, period) : Promise.resolve(null)])
    return gapLine(people, period, confirmed)
  },
)

async function build(institutionId: string, key: ReportKey, previous: boolean, grantPeriodKey: string | null = null) {
  const now = new Date()
  let { current, prior } = periodsFor(key, now, previous)
  if (key === 'activity') return activityFor(institutionId, current, prior)
  const { inst, metros, own, tracked, edition } = await orgBasics(institutionId)
  // The state grant report of an organization with a grant runs on the grant's own reporting periods (grant-config.ts).
  const grantCfg = key === 'grant' ? grantProgramFor(inst) : null
  const grantPer = grantCfg ? pickGrantPeriod(grantCfg, grantPeriodKey, now) : null
  if (grantCfg && grantPer) {
    current = grantPer
    prior = priorGrantPeriod(grantCfg, grantPer)
  }
  const names = marketNames(tracked)
  switch (key) {
    case 'board': {
      const people = await loadPeople(institutionId, own, tracked, metros, inst.isDemo)
      return { key, report: buildBoardSummary(people, names, previous ? new Date(now.getTime() - 365 * DAY) : now), regionName: own?.name ?? null }
    }
    case 'attraction': {
      const local = readLocal(inst.enabledFeatures)
      const [people, market] = await Promise.all([
        loadIncoming(institutionId, own, tracked, metros),
        local ? marketJobs(local.anchorCity, local.anchorState).catch(() => null) : Promise.resolve(null),
      ])
      const demand = market?.skills ?? []
      const report = { ...buildAttraction(people, names, demand, current, prior), moves: await movesFor(inst, current) }
      // Before there are people to count, the screen shows what the report will hold, from made-up people, labeled Sample.
      return { key, report, sample: report.empty ? sampleAttraction(names, demand, current, prior) : null, regionName: own?.name ?? null }
    }
    case 'grant': {
      const alumniKeys = readCampaignLinks(inst.enabledFeatures).filter((l) => l.partnerId).map((l) => l.key)
      const [people, moves, noticed, counts, suggested] = await Promise.all([
        loadPeople(institutionId, own, tracked, metros, inst.isDemo), movesFor(inst, current), seenCounts(institutionId, current.from, current.to),
        alumniKeys.length ? campaignCounts(institutionId, current.from, current.to) : Promise.resolve(null),
        suggestedFor(inst, current.from, current.to).catch(() => null),
      ])
      const alumni = counts ? alumniKeys.reduce((n, k) => n + (counts.get(k)?.signups ?? 0), 0) : null
      const report = buildGrantReport(people, names, current, prior, moves, noticed, alumni, suggested)
      report.program = grantCfg && grantPer ? await loadGrantProgram(inst, grantCfg, grantPer, now).catch((e) => {
        console.error('[reports] grant program', e)
        return null
      }) : null
      return { key, report, regionName: own?.name ?? null }
    }
    case 'campaign': {
      const links = readCampaignLinks(inst.enabledFeatures)
      const [real, prev, suggested, sample, live] = await Promise.all([
        campaignCounts(institutionId, current.from, current.to), campaignCounts(institutionId, prior.from, prior.to),
        suggestedFor(inst, current.from, current.to).catch(() => null),
        // A demo's feed shows sample campaign milestones (scripts/org-feed/demo-backfill.sql): the report reads the same counters, so
        // the two agree. Only for the current period of a demo with no real visits; marked Sample in the headline.
        inst.isDemo && !previous ? campaignCounters(institutionId) : Promise.resolve(null),
        campaignLiveSince(institutionId),
      ])
      const useSample = !!sample?.size && real.size === 0
      const cur = useSample ? sample! : real
      const name = (k: string | null) => (k ? metros.find((m) => m.cbsa === k)?.name ?? k : 'Any market')
      const report = buildCampaignReport(links, cur, prev, readCampaignSpend(inst.enabledFeatures, monthKey(current)), current, name, CAMPAIGN_TRACKING_FROM)
      // "Live since": the first counted visit, once per link (src/lib/notifications/org-notifications.ts campaignLiveSince).
      const liveOf = (r: CampaignRow) => ({ ...r, liveSince: live.get(r.key)?.toISOString() ?? null })
      report.rows = report.rows.map(liveOf)
      report.alumni = { ...report.alumni, rows: report.alumni.rows.map(liveOf) }
      if (useSample) report.headline = { ...report.headline, why: `Sample figures: this demo has no real visits, so the report shows the same sample counts as the feed. ${report.headline.why}` }
      const enough = campaignEnough([...cur.values(), ...prev.values()].map((c) => c.visits))
      return { key, report: { ...report, enough, suggested: suggested ? suggestedSection(suggested) : null }, regionName: own?.name ?? null }
    }
    case 'market': {
      const layoffs = await regionLayoffs(inst.profile, previous ? new Date(current.to.getTime() - DAY) : now).catch(() => ({ notices: 0, workers: 0, prevWorkers: 0 }))
      // The region's own counties summed from the bundled QCEW file (src/lib/workforce/data/county-wage-history.json): no database read.
      const areas = regionAreas(readProfile(inst.profile).region)
      const [history, ai] = await Promise.all([
        areas.length ? areaWageHistory(areas).catch(() => null) : Promise.resolve(null),
        // Stored figures and the cached OEWS and exposure tables only (ai-retraining-data.ts).
        loadAiWorkforce(inst).catch(() => null),
      ])
      return { key, report: { ...buildMarketTracker(own ? figuresOf(own) : null, tracked.map(figuresOf), layoffs, current, edition), history, ai }, regionName: own?.name ?? null }
    }
    case 'employer': {
      const [report, movers, noticed] = await Promise.all([
        employerReport(institutionId, own, metros, current, prior),
        moverRows(institutionId, own, tracked, metros, current).catch(() => []),
        seenCounts(institutionId, current.from, current.to),
      ])
      return { key, report: { ...report, movers, noticed: noticedCells(noticed) }, regionName: own?.name ?? null }
    }
    case 'movers': {
      const settings = moveSettingsFrom(inst.enabledFeatures, inst.orgType)
      const { counts } = await loadMoveCounts(institutionId, settings).catch(() => ({ counts: null }))
      // A demo's made-up people get no check-ins: it shows the sample levels (the demo stays full), marked as sample.
      const sample = inst.isDemo && !counts?.asked
      const m = moveSection(sample ? SAMPLE_MOVES : counts ?? { asked: 0, answered: 0, movedSelf: 0, movedAddress: 0, hiredSelf: 0, hiredEmployer: 0, recruited: 0 }, settings.recruited)
      const moves = sample ? { ...m, ruleLabel: `${m.ruleLabel} (sample figures: this demo has no real check-ins)` } : m
      const report: MoversReport = { period: { label: 'Since check-ins started', from: current.from, to: current.to }, headline: { label: 'Recruited households', value: moves.lines[0].text, why: `Counted as: ${moves.ruleLabel.toLowerCase()}. Each level is below.` }, moves }
      return { key, report, regionName: own?.name ?? null }
    }
  }
}

/** The move and hire levels for a report period, under the privacy rule; null when check-ins cannot be read yet. */
async function movesFor(inst: { id: string; enabledFeatures: unknown; orgType: string | null; isDemo?: boolean }, period: Period) {
  const settings = moveSettingsFrom(inst.enabledFeatures, inst.orgType)
  const r = await loadMoveCounts(inst.id, settings, period).catch(() => null)
  // A demo's made-up people get no mover check-ins, so every level would read 0: show sample levels instead, marked as sample.
  if (inst.isDemo && (!r?.available || r.counts.asked === 0)) {
    const m = moveSection(SAMPLE_MOVES, settings.recruited)
    return { ...m, ruleLabel: `${m.ruleLabel} (sample figures: this demo has no real check-ins)` }
  }
  // A real organization's reports show check-in figures once CHECKINS_MIN people were sent one (portal-thresholds.ts); before that
  // the line is left out, never "Fewer than 10" on every level.
  return r?.available && checkinsEnough(r.counts.asked) ? moveSection(r.counts, settings.recruited) : null
}

/** A demo's sample proof-of-moves levels: each level at or under the one before, each at least the 10 the privacy rule shows. */
const SAMPLE_MOVES = { asked: 46, answered: 31, movedSelf: 19, movedAddress: 14, hiredSelf: 16, hiredEmployer: 11, recruited: 12, recruitedRemote: 0 }

async function employerReport(institutionId: string, own: MetroStat | null, metros: MetroStat[], current: Period, prior: Period) {
  const companies = await prisma.memberCompany.findMany({ where: { institutionId }, take: 500, orderBy: { name: 'asc' }, select: { name: true, employerProfileId: true } })
  const profileIds = companies.map((c) => c.employerProfileId).filter((x): x is string => !!x)
  // The organization's own people only: applications by its members to its member employers.
  const members = await prisma.institutionMember.findMany({
    where: { institutionId, candidateId: { not: null }, status: { not: 'OPTED_OUT' } },
    take: MAX_PEOPLE,
    select: { candidateId: true, candidate: { select: { currentCity: true, currentState: true } } },
  })
  const apps = profileIds.length && members.length
    ? await prisma.nativeJobApplication.findMany({
        where: { partnerType: 'employer', partnerId: { in: profileIds }, candidateId: { in: members.map((m) => m.candidateId!) }, createdAt: { gte: prior.from, lt: current.to } },
        select: { candidateId: true, partnerId: true, createdAt: true },
        take: 50_000,
      })
    : []
  // Relocating: lives in a metro other than the organization's own.
  const metroOf = await placeToMetro(metros)
  const relocating = new Set(
    members
      .filter((m) => {
        const cbsa = own ? metroOf(m.candidate?.currentCity, m.candidate?.currentState) : null
        return !!cbsa && cbsa !== own!.cbsa
      })
      .map((m) => m.candidateId!),
  )
  const people = (rows: typeof apps, pid: string, from: Date, to: Date) => new Set(rows.filter((a) => a.partnerId === pid && a.createdAt >= from && a.createdAt < to).map((a) => a.candidateId))
  return buildEmployerReport(
    companies.map((c) => {
      const cur = c.employerProfileId ? people(apps, c.employerProfileId, current.from, current.to) : new Set<string>()
      const prev = c.employerProfileId ? people(apps, c.employerProfileId, prior.from, prior.to) : new Set<string>()
      return { name: c.name, connected: !!c.employerProfileId, applicants: cur.size, relocating: [...cur].filter((id) => relocating.has(id)).length, prevApplicants: prev.size }
    }),
    current,
  )
}

// ── Movers' interest in each member employer's jobs (relocation-network.ts) ──

/** The organization's movers: its people who plan or consider a move and live outside its region, with the market they come from. */
async function moverRows(institutionId: string, own: MetroStat | null, tracked: MetroStat[], metros: MetroStat[], period: Period) {
  const people = await loadIncoming(institutionId, own, tracked, metros)
  const movers = people
    .filter((p) => p.candidateId && (p.intent === 'yes' || p.intent === 'maybe') && p.market !== REGION)
    .map((p) => ({ candidateId: p.candidateId!, market: p.market }))
  const name = (k: string) => (k === OTHER ? 'Other markets' : k === UNKNOWN ? 'Location not given' : metros.find((m) => m.cbsa === k)?.name ?? k)
  return moverInterest(institutionId, movers, period, name)
}

/** One month (or quarter, member-value-report-server.ts) of the mover-interest report for every member employer, held 10 minutes (staff view it; the monthly digest sends it, mover-report-auto.ts). */
export const loadMoverMonth = memoTtl(
  10 * 60_000,
  (institutionId: string, period: Period) => `${institutionId}|${period.from.toISOString()}|${period.to.toISOString()}`,
  async (institutionId: string, period: Period) => {
    const { own, tracked, metros } = await orgBasics(institutionId)
    return moverRows(institutionId, own, tracked, metros, period)
  },
)

const held = memoTtl(10 * 60_000, (institutionId: string, key: ReportKey, previous: boolean, grantPeriodKey: string | null = null) => `${institutionId}|${key}|${previous ? 1 : 0}|${grantPeriodKey ?? ''}`, build)

/**
 * One report for one organization, held 10 minutes. The campaign report is read fresh (two grouped counts) so new spend shows at once.
 * `grantPeriodKey`: the state grant report's period (grant-config.ts periods), for an organization with a grant.
 */
export const loadEdoReport = (institutionId: string, key: ReportKey, previous: boolean, grantPeriodKey: string | null = null) => (key === 'campaign' ? build(institutionId, key, previous) : held(institutionId, key, previous, key === 'grant' ? grantPeriodKey : null))
export type LoadedEdoReport = Awaited<ReturnType<typeof build>>

// ── The year's report (annual-report.ts builds it, annual-report-pdf.tsx draws it) ─────────────────────────────────────────
// Data use per download: the people rows above (One Louisville: 210 × ~200 B), the year's WARN notices in the region's states
// (at most 5,000 × ~100 B), two grouped campaign counts, the mover check-ins (at most 3,000 × ~250 B), the shared region-board
// snapshot (already held an hour for the board) and a handful of counts. Under 1 MB a download, a few downloads a year.

/** Everything the year's report prints, read for one organization and one calendar year (`back` 0 is this year so far). */
export async function loadAnnualReportInput(institutionId: string, back = 0, now = new Date()): Promise<AnnualReportInput> {
  const period = yearPeriod(now, back)
  const { inst, metros, own, tracked } = await orgBasics(institutionId)
  const within = (d: Date | null | undefined) => !!d && d >= period.from && d < period.to
  const region = REGIONS.find((r) => r.orgName.toLowerCase() === inst.name.trim().toLowerCase()) ?? null
  // The region's own county list when it has one (One Louisville's 12 counties in KY and IN), else the profile region.
  const areas = region
    ? region.states.map((st) => ({ state: st, counties: region.counties.filter((c) => c.state === st).map((c) => countyKey(c.name)) }))
    : regionFromProfileAreas(regionAreas(readProfile(inst.profile).region))
  const settings = moveSettingsFrom(inst.enabledFeatures, inst.orgType)
  const [people, campaigns, warn, rapidResponses, rapidReached, moves, jobs, companies, connected, hiring, membersTotal, joinedInYear, partnerKinds, partnersClaimed, suggested] = await Promise.all([
    loadPeople(institutionId, own, tracked, metros, inst.isDemo),
    campaignCounts(institutionId, period.from, period.to),
    areas.length
      ? prisma.warnNotice.findMany({
          where: { dismissedAt: null, state: { in: areas.map((a) => a.state) }, OR: [{ noticeDate: { gte: period.from, lt: period.to } }, { noticeDate: null, effectiveDate: { gte: period.from, lt: period.to } }] },
          select: { state: true, county: true, employees: true },
          take: 5000,
        })
      : Promise.resolve([]),
    prisma.rapidResponse.count({ where: { institutionId, createdAt: { gte: period.from, lt: period.to } } }),
    prisma.institutionMember.count({ where: { institutionId, rapidResponse: { createdAt: { gte: period.from, lt: period.to } } } }),
    loadMoveCounts(institutionId, settings, period).catch(() => null),
    region ? regionJobCounts(region).then((c) => c.total).catch(() => null) : Promise.resolve(null),
    prisma.memberCompany.count({ where: { institutionId } }),
    prisma.memberCompany.count({ where: { institutionId, employerProfileId: { not: null } } }),
    prisma.memberCompany.count({ where: { institutionId, hiring: true } }),
    prisma.institutionMember.count({ where: { institutionId, status: { not: 'OPTED_OUT' } } }),
    prisma.institutionMember.count({ where: { institutionId, status: { not: 'OPTED_OUT' }, claimedAt: { gte: period.from, lt: period.to } } }),
    prisma.ecosystemPartner.groupBy({ by: ['kind'], where: { institutionId }, _count: { _all: true } }),
    prisma.ecosystemPartner.count({ where: { institutionId, claimedAt: { not: null } } }),
    suggestedFor(inst, period.from, period.to).catch(() => null),
  ])
  const inRegion = warn.filter((r) => noticeInRegion(r, areas))
  const allLinks = readCampaignLinks(inst.enabledFeatures)
  const alumniKeys = new Set(allLinks.filter((l) => l.partnerId).map((l) => l.key))
  const paidCounts = [...campaigns.entries()].filter(([k]) => !alumniKeys.has(k)).map(([, c]) => c)
  const visits = paidCounts.reduce((n, c) => n + c.visits, 0)
  const signups = paidCounts.reduce((n, c) => n + c.signups, 0)
  const alumniSignups = [...alumniKeys].reduce((n, k) => n + (campaigns.get(k)?.signups ?? 0), 0)
  const joined = people.filter((p) => within(p.joinedAt))
  return {
    orgName: inst.name,
    regionName: region?.name ?? readProfile(inst.profile).region?.name ?? own?.name ?? null,
    period,
    builtAt: now,
    moves: moves?.available && (inst.isDemo || checkinsEnough(moves.counts.asked)) ? moveSection(moves.counts, settings.recruited) : null,
    people: {
      reached: people.filter((p) => within(p.listedAt)).length,
      signedUp: joined.length,
      resumes: people.filter((p) => within(p.firstResumeAt)).length,
      qualified: joined.filter((p) => p.market !== REGION && p.market !== UNKNOWN && p.openToMove && !!p.firstResumeAt).length,
      applications: people.reduce((n, p) => n + p.applications.filter((d) => within(d)).length, 0),
      hires: people.filter((p) => within(p.landedAt)).length,
    },
    campaigns: { links: allLinks.length - alumniKeys.size, visits, signups, trackingFrom: CAMPAIGN_TRACKING_FROM, alumni: { links: alumniKeys.size, signups: alumniSignups } },
    suggested,
    layoffs: { notices: inRegion.length, workers: inRegion.reduce((n, r) => n + (r.employees ?? 0), 0), states: areas.map((a) => a.state) },
    rapid: { responses: rapidResponses, reached: rapidReached },
    jobs: { live: jobs, board: region?.name ?? null, readAt: now },
    employers: { members: companies, connected, hiring },
    members: { total: membersTotal, joinedInYear },
    partners: { total: partnerKinds.reduce((n, k) => n + k._count._all, 0), byKind: partnerKinds.map((k) => ({ kind: k.kind, n: k._count._all })).sort((a, b) => b.n - a.n), claimed: partnersClaimed },
    ai: await loadAiWorkforce(inst).catch(() => null),
  }
}
