import 'server-only'
import { prisma } from '@/lib/prisma'
import { readBoardFigure, writeBoardFigure } from '@/lib/jobs/stored-board-figures'
import { getPublicNotices } from '@/lib/warn/layoff-pages'
import { sectorLabel } from '@/lib/warn/industry-sector'
import { loadMetros } from '@/lib/workforce/metro-compare-data'
import { loadIndustryLayoffs, regionRecruit, regionRecruitStored } from '@/lib/workforce/industries-data'
import { industryOccupations, INDUSTRY_SECTORS, roleName } from '@/lib/workforce/industries'
import { DEFAULT_TRACKED_MARKETS, readTrackedMarkets } from '@/lib/workforce/org-markets-rules'
import { MAX_TRACKED_MARKETS } from '@/lib/workforce/setup-sequence'
import { placeKey, placeKeys } from '@/lib/workforce/places'
import placeCountyJson from '@/lib/workforce/data/place-county.json'
import countyNamesJson from '@/lib/notifications/data/county-names.json'
import { cityFacts, metroByCbsa, metrosStatsBuiltAt } from '@/lib/places/compare-cities-data'
import { metroCity } from '@/lib/places/compare-cities'
import { loadRegionView } from './region-board-server'
import { loadRegionHistory } from './hiring-history-server'
import { regionForOrg } from './region-org'
import type { RegionConfig } from './regions'
import type { RegionJob } from './region-board'
import {
  partnerBenefitsOn, partnerBoxFor, recruitLayoffsOn, partnerForPair, partnerPairs, sectorRoles, topRoles,
  type PartnerBenefitsFigure, type PartnerBox, type PartnerEntry, type PartnerMarket, type PartnerPage,
} from './partner-benefits'
import { buildPartnerReport, editionMonth, type PartnerReport, type ReportNotice } from './partner-report'

// Database side of the partner benefits (./partner-benefits.ts).
//
// The daily build (cron partner-benefits, in bundle-market-data) writes one BoardFigure, 'partner-benefits' (~5 KB per partner plus
// ~40 B per employer in a recruiting market): one Institution read (partners only, a handful of rows), each partner's region board
// snapshot (the board's own shared one-hour cache, ~2.9 MB when it is cold, usually already warm), its metro's stored
// 'industry-recruit:<cbsa>' figure for the O*NET-similar occupations (~90 KB), the 'industry-layoffs' figure (~60 KB), the public
// WARN notices (the layoff pages' own six-hour shared cache) and the sector of the notices in the recruiting markets' states (one
// narrow read by id, ~2,000 rows x ~40 B = 80 KB). About 0.1 MB of fresh reads a day for one partner, ~3 MB on a cold cache.
//
// Public pages read only the stored figure (a primary-key read held 5 minutes per instance, board-figures' shared cache): no partner
// read, no job read. The pages keep their own CDN caching.
//
// Once a month (the first run after the 1st) it builds each partner's report for the month just ended and stores it as
// 'partner-report:<orgId>:<YYYY-MM>' (~8 KB), and posts one feed item (notifyOrg, deduped): the region board snapshot and notices are
// the caches above, the hiring history one stored-row read (~190 KB), the comparison figures bundled files plus ~30 county rows a
// market. Rerun-safe: an edition already stored is never rebuilt, and the feed item is keyed by organization and month.

const FIG_KEY = 'partner-benefits' as const
const reportKey = (orgId: string, month: string) => `partner-report:${orgId}:${month}` as const
const DAY = 86_400_000

const PLACES = placeCountyJson as Record<string, string>
const COUNTY_BY_NAME = new Map(Object.entries(countyNamesJson as Record<string, string>).map(([fips, key]) => [key, fips]))

/** The county (FIPS) a public notice is in: its "X County" place, else its site's city. */
function noticeCounty(n: { state: string; place: string | null; city: string | null }): string | null {
  const st = n.state.toUpperCase()
  if (n.place && /\bCounty$/i.test(n.place)) {
    const f = COUNTY_BY_NAME.get(`${st}|${placeKey(n.place.replace(/\s+County$/i, ''))}`)
    if (f) return f
  }
  for (const c of [n.city, n.place]) {
    if (!c) continue
    for (const k of placeKeys(c)) if (PLACES[`${st}|${k}`]) return PLACES[`${st}|${k}`]
  }
  return null
}

/** "Dallas-Fort Worth-Arlington, TX" → ["TX"]; "Chicago-Naperville-Elgin, IL-IN" → ["IL", "IN"]. */
const metroStatesOf = (name: string) => (name.split(', ').pop() ?? '').replace(/ (Metro|Micro) Area$/, '').split('-').filter((x) => /^[A-Z]{2}$/.test(x))

/** The figure, or null before the first build (pages then show nothing). */
export const loadPartnerBenefits = () => readBoardFigure<PartnerBenefitsFigure>(FIG_KEY).catch(() => null)

/** The box for a public layoff page, or null. Fail-soft: a missing figure is no box. */
export async function partnerBoxForPage(page: PartnerPage): Promise<PartnerBox | null> {
  return partnerBoxFor(await loadPartnerBenefits(), page, sectorLabel)
}

/** The partner a comparison page credits, or null. */
export async function partnerForComparePage(a: string, b: string, path: string): Promise<PartnerEntry | null> {
  return partnerForPair(await loadPartnerBenefits(), a, b, path)
}

/** The partner pairs to publish (sitemap, index), CBSA codes. */
export async function publishedPartnerPairs(): Promise<[string, string][]> {
  return (await loadPartnerBenefits())?.pairs ?? []
}

// ── Building one partner's entry ─────────────────────────────────────

export interface PartnerOrg { id: string; slug: string; name: string; plan: string; isDemo: boolean; orgType: string; logoUrl: string | null; enabledFeatures: unknown }

/** Its markets: the ones it tracks (or the default three), its own metro left out, MAX_TRACKED_MARKETS at most. */
export function partnerMarkets(org: Pick<PartnerOrg, 'enabledFeatures'>, region: RegionConfig): string[] {
  return (readTrackedMarkets(org.enabledFeatures) ?? DEFAULT_TRACKED_MARKETS).filter((c) => c !== region.homeCbsa).slice(0, MAX_TRACKED_MARKETS)
}

/** Open jobs on the board by six-digit occupation, internships left out (the board's "All jobs"). */
export function socCounts(jobs: RegionJob[]): Record<string, number> {
  const out: Record<string, number> = {}
  for (const j of jobs) if (!j.intern && j.soc) out[j.soc] = (out[j.soc] ?? 0) + 1
  return out
}

/**
 * One partner's entry from its region board's jobs and, for the O*NET-similar occupations, its metro's recruit figure: built when
 * none is stored yet in the daily job; only the stored one for a portal preview, so a page view never starts a build.
 */
export async function buildPartnerEntry(org: PartnerOrg, region: RegionConfig, opts: { buildRecruit?: boolean } = {}): Promise<PartnerEntry> {
  const complete = partnerBenefitsOn(org)
  const recruitOf = opts.buildRecruit ? regionRecruit : regionRecruitStored
  const [jobs, recruit] = await Promise.all([loadRegionView(region), region.homeCbsa ? recruitOf(region.homeCbsa).catch(() => null) : Promise.resolve(null)])
  const counts = socCounts(jobs)
  const similar = recruit?.similar ?? {}
  const bySector: Record<string, PartnerEntry['top']> = {}
  for (const s of INDUSTRY_SECTORS) {
    const roles = sectorRoles(industryOccupations(s.code, 25), similar, counts, roleName)
    if (roles.length) bySector[s.code] = roles
  }
  return {
    orgId: org.id, orgName: org.name, regionSlug: region.slug, regionName: region.name, homeCbsa: region.homeCbsa ?? null,
    total: jobs.filter((j) => !j.intern).length, top: topRoles(counts, roleName), bySector, markets: partnerMarkets(org, region), complete,
  }
}

async function marketInfo(codes: string[]): Promise<Record<string, PartnerMarket>> {
  const metros = await loadMetros()
  const out: Record<string, PartnerMarket> = {}
  for (const c of codes) {
    const m = metros.find((x) => x.cbsa === c)
    if (m) out[c] = { name: m.name, short: metroCity(m.name).city, states: metroStatesOf(m.name) }
  }
  return out
}

/** The sector with the most laid-off workers in each state, last 90 days. */
async function stateSectors(): Promise<Record<string, string>> {
  const fig = await loadIndustryLayoffs()
  const best: Record<string, { code: string; workers: number }> = {}
  for (const s of Object.values(fig?.sectors ?? {})) {
    if (!s) continue
    for (const p of s.byState) if (p.state && p.workers > (best[p.state]?.workers ?? 0)) best[p.state] = { code: s.code, workers: p.workers }
  }
  return Object.fromEntries(Object.entries(best).map(([st, b]) => [st, b.code]))
}

/** Employers with a notice in a recruiting market in the last 24 months: the market, and the newest such notice's sector. */
async function marketCompanies(markets: Record<string, PartnerMarket>, now: Date): Promise<PartnerBenefitsFigure['companies']> {
  const metros = await loadMetros()
  const marketOf = new Map<string, string>()
  for (const c of Object.keys(markets)) for (const f of metros.find((m) => m.cbsa === c)?.counties ?? []) marketOf.set(f, c)
  const states = new Set(Object.values(markets).flatMap((m) => m.states))
  if (!states.size) return {}
  const since = now.getTime() - 730 * DAY
  const hits = new Map<string, { id: string; cbsa: string }>()
  for (const n of await getPublicNotices()) {
    if (!n.slug || hits.has(n.slug) || n.noticeDate.getTime() < since || !states.has(n.state)) continue
    const fips = noticeCounty(n)
    const cbsa = fips ? marketOf.get(fips) : undefined
    if (cbsa) hits.set(n.slug, { id: n.id, cbsa })
  }
  const ids = [...hits.values()].map((h) => h.id)
  const sectors = new Map<string, string>()
  for (let i = 0; i < ids.length; i += 2000) {
    const rows = await prisma.warnNotice.findMany({ where: { id: { in: ids.slice(i, i + 2000) }, naicsSector: { not: null } }, select: { id: true, naicsSector: true } })
    for (const r of rows) if (r.naicsSector) sectors.set(r.id, r.naicsSector)
  }
  return Object.fromEntries([...hits.entries()].map(([slug, h]) => [slug, { cbsa: h.cbsa, sector: sectors.get(h.id) ?? null }]))
}

/**
 * What a public layoff page in the partner's first market would show, for the portal (a live partner's stored entry, or a demo's
 * preview built from its board's jobs today). Never written anywhere public.
 */
export async function previewPartnerBox(org: PartnerOrg, region: RegionConfig, stored: PartnerEntry | null): Promise<{ entry: PartnerEntry; box: PartnerBox | null; markets: Record<string, PartnerMarket>; builtAt: string }> {
  const entry = stored ?? (await buildPartnerEntry(org, region))
  const markets = await marketInfo(entry.markets)
  const fig: PartnerBenefitsFigure = { builtAt: new Date().toISOString(), partners: [entry], markets, stateSector: await stateSectors().catch(() => ({})), companies: {}, pairs: [] }
  const first = entry.markets.find((c) => markets[c]?.states.length)
  const box = first ? partnerBoxFor(fig, { kind: 'state', state: markets[first].states[0], path: '/preview' }, sectorLabel) : null
  return { entry, box, markets, builtAt: fig.builtAt }
}

// ── The monthly report ───────────────────────────────────────────────

/** WARN notices filed in the region's counties, the last 12 months, newest first. */
async function regionNotices(region: RegionConfig, now: Date): Promise<ReportNotice[]> {
  const fips = new Set(region.counties.map((c) => c.fips))
  const name = new Map(region.counties.map((c) => [c.fips, c.name]))
  const since = now.getTime() - 365 * DAY
  const out: ReportNotice[] = []
  for (const n of await getPublicNotices()) {
    if (n.noticeDate.getTime() < since || n.noticeDate.getTime() > now.getTime() || !region.states.includes(n.state)) continue
    const f = noticeCounty(n)
    if (!f || !fips.has(f)) continue
    out.push({ employer: n.employer, workers: n.workers, date: n.noticeDate.toISOString().slice(0, 10), place: n.city ? `${n.city}, ${n.state}` : `${name.get(f)}, ${n.state}` })
  }
  return out
}

/** One edition built from today's figures (stored by the cron; built live for a demo's preview). */
export async function buildReportFor(org: PartnerOrg, region: RegionConfig, month: string, now = new Date()): Promise<PartnerReport> {
  const markets = partnerMarkets(org, region)
  const [jobs, history, notices, home, statsBuiltAt] = await Promise.all([
    loadRegionView(region),
    loadRegionHistory(region.slug),
    regionNotices(region, now),
    region.homeCbsa ? metroByCbsa(region.homeCbsa) : Promise.resolve(null),
    metrosStatsBuiltAt().catch(() => null),
  ])
  const [regionFacts, marketFacts] = await Promise.all([
    home ? cityFacts(home).catch(() => null) : Promise.resolve(null),
    Promise.all(markets.map(async (c) => {
      const m = await metroByCbsa(c)
      return m ? cityFacts(m).catch(() => null) : null
    })),
  ])
  // The white-collar count saved for the month before the edition's (the hiring history keeps each month's last day).
  const before = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 2, 1)).toISOString().slice(0, 10)
  const h = history?.history
  const at = h ? h.months.indexOf(before) : -1
  const prev = at >= 0 && h?.region ? h.region.open[at] ?? null : null
  return buildPartnerReport({
    orgName: org.name, logoUrl: org.logoUrl, regionName: region.name, regionSlug: region.slug, counties: region.counties.map((c) => `${c.name}, ${c.state}`),
    month, builtAt: now, jobs, prevWhiteCollar: prev, notices, region: regionFacts,
    markets: marketFacts.filter((m): m is NonNullable<typeof m> => !!m).slice(0, 5), statsBuiltAt, title: roleName,
  })
}

export const loadPartnerReport = (orgId: string, month: string) => readBoardFigure<PartnerReport>(reportKey(orgId, month)).catch(() => null)

/** The editions stored for an organization, newest first (keys only). */
export async function partnerReportMonths(orgId: string): Promise<string[]> {
  const rows = await prisma.boardFigure.findMany({ where: { key: { startsWith: `partner-report:${orgId}:` } }, select: { key: true }, orderBy: { key: 'desc' }, take: 24 }).catch(() => [])
  return rows.map((r) => r.key.split(':').pop()!).filter(Boolean)
}

// ── Clicks (Reports › Recruiting where the layoffs are) ──────────────────────────────

/** Clicks on the hiring box and the comparison link, by month and market, the last 12 months. One grouped read on the event index. */
export async function partnerClicks(orgId: string, now = new Date()): Promise<{ month: string; market: string; event: string; n: number }[]> {
  const since = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 11, 1))
  const rows = await prisma.$queryRaw<{ month: string; market: string; event: string; n: number }[]>`
    SELECT to_char(date_trunc('month', "createdAt"), 'YYYY-MM') AS month, COALESCE(properties->>'market', '') AS market, event, count(*)::int AS n
    FROM "AnalyticsEvent"
    WHERE event IN ('partner_hiring_box_clicked', 'comparison_partner_link_clicked') AND "createdAt" >= ${since}
      AND properties->>'partnerOrgId' = ${orgId}
    GROUP BY 1, 2, 3`.catch(() => [])
  return rows
}

// ── The daily job ────────────────────────────────────────────────────

/** Real, paying chambers and economic development organizations (never a demo): the box is Essentials; Complete adds the rest. */
async function loadPartners(): Promise<PartnerOrg[]> {
  const rows = await prisma.$queryRaw<PartnerOrg[]>`
    SELECT id, slug, name, plan::text AS plan, "isDemo", "orgType"::text AS "orgType", "logoUrl", "enabledFeatures" FROM "Institution"
    WHERE "orgType"::text IN ('ECONOMIC_DEVELOPMENT', 'CHAMBER') AND "isDemo" = false AND plan::text = 'PAID'
    LIMIT 100`
  return rows.filter((o) => recruitLayoffsOn(o))
}

export async function runPartnerBenefits(now = new Date()): Promise<Record<string, number>> {
  const out = { partners: 0, markets: 0, companies: 0, pairs: 0, reports: 0, notified: 0, failed: 0 }
  const orgs = await loadPartners()
  const entries: PartnerEntry[] = []
  const regionOf = new Map<string, RegionConfig>()
  for (const org of orgs) {
    const region = regionForOrg(org.enabledFeatures)
    if (!region) continue
    try {
      entries.push(await buildPartnerEntry(org, region, { buildRecruit: true }))
      regionOf.set(org.id, region)
    } catch (e) {
      out.failed++
      console.error('[partner-benefits] entry', org.slug, e instanceof Error ? e.message : e)
    }
  }
  const markets = await marketInfo([...new Set(entries.flatMap((p) => p.markets))])
  const kept = (await loadPartnerBenefits())?.pairs ?? []
  const fig: PartnerBenefitsFigure = {
    builtAt: now.toISOString(),
    partners: entries,
    markets,
    stateSector: await stateSectors().catch(() => ({})),
    companies: entries.length ? await marketCompanies(markets, now) : {},
    pairs: partnerPairs(kept, entries),
  }
  await writeBoardFigure(FIG_KEY, fig)
  Object.assign(out, { partners: entries.length, markets: Object.keys(markets).length, companies: Object.keys(fig.companies).length, pairs: fig.pairs.length })

  // The month just ended, once: built, stored, and announced in the organization's feed. Complete only.
  const month = editionMonth(now)
  for (const org of orgs) {
    if (!partnerBenefitsOn(org)) continue
    const region = regionOf.get(org.id)
    if (!region) continue
    const key = reportKey(org.id, month)
    if (await prisma.boardFigure.findUnique({ where: { key }, select: { key: true } })) continue
    try {
      const report = await buildReportFor(org, region, month, now)
      await writeBoardFigure(key, report)
      out.reports++
      const { notifyOrg } = await import('@/lib/notifications/org-notifications')
      const wc = report.headline[0]?.value ?? ''
      if (await notifyOrg(org.id, {
        kind: 'partner_report',
        title: `Your ${report.edition} ${region.name} jobs report is ready`,
        body: `${wc} white-collar jobs open on your board, layoffs in the region and your recruiting markets, under your name. Download the PDF.`,
        href: '/board?r=partner',
        dedupeKey: `partner_report:${month}`,
      })) out.notified++
    } catch (e) {
      out.failed++
      console.error('[partner-benefits] report', org.slug, e instanceof Error ? e.message : e)
    }
  }
  return out
}
