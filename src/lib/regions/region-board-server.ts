import 'server-only'
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { memoTtl, retryOnPoolTimeout, sharedLoad } from '@/lib/db/heavy'
import { withStatementTimeout } from '@/lib/db/statement-timeout'
import { getConfirmedGhostIds } from '@/lib/jobs/job-dismiss-server'
import { isPublicJob, cleanCompanyText } from '@/lib/jobs/public-job-page'
import { PUBLIC_JOB_LIST_SELECT, PUBLIC_JOB_LIVE_SQL, withDescriptionStubs } from '@/lib/jobs/public-job-page-server'
import { classifyTitleRung } from '@/lib/jobs/job-seniority'
import { rolesOfTitle } from './board-roles'
import { openToRelocatorIds } from '@/lib/workforce/relocation-network-server'
import { costsFor, metroOptions, shortName, valueInHomeDollars } from '@/lib/market/area-costs'
import { annualPay, boardChoices, boardFacets, boardLevelOf, boardPage, boardWorkOf, filterRegionJobs, isInternship, metroTownName, payCompareLabel, payLabel, regionCountyOf, regionIndustryOf, type BoardFilter, type RegionJob } from './region-board'
import type { RegionConfig } from './regions'
import { applyCuration, employerKey } from './board-owner'
import { coverageHowWeCount, coverageLine, regionCoverage } from './region-coverage'
import { loadOwnerCuration, loadOwnerMemberKeys } from './board-owner-server'

// Database side of the region board (/jobs/region/<slug> and its embed).
//
// Data use: one narrow read of the region's states' live public jobs (KY + IN: ~10,800 rows on 2026-12-21, ~270 B each with the
// filter columns, the occupation code and, for a job with no industry, its employer's industry by primary key, ~2.9 MB), kept an hour in the shared data cache, so ~24 reads a day (~70 MB) whatever the traffic; every filter, count
// and sort is then worked out in memory from that one snapshot, with no read of its own; the in-memory filter then keeps the
// region's counties. Each rendered page then reads its own 25 rows with PUBLIC_JOB_LIST_SELECT (~1 KB each, no posting text) and the
// description-length ids; the CDN keeps each page address an hour (next.config.ts).

/**
 * The public allowlist (PUBLIC_JOB_ROW_RULES_SQL) without its two internship lines: the region board has an Internships choice.
 * src/test/region-board.test.ts keeps the two in step. Internships get no job page of their own (isPublicJob), so they link to the
 * employer's posting.
 */
export const REGION_JOB_RULES_SQL = Prisma.sql`
  status = 'approved'
  AND "archivedAt" IS NULL
  AND "closeReason" IS NULL
  AND disclosure = 'OPEN'
  AND distribution = 'OPEN'
  AND "institutionScopeId" IS NULL
  AND "orgScopeId" IS NULL
  AND source IN ('ats_feed', 'admin', 'employer', 'recruiter')
  AND (octet_length(description) >= 800 OR length(description) >= 200)
  AND ("locationCountry" = 'US' OR ("locationCountry" IS NULL AND "locationState" IS NOT NULL))
  AND COALESCE("reopenCount", 0) < 2
  AND COALESCE("repostCount", 0) < 2`

/** Rows read for one snapshot at most: a bound, far above the region's states' ~8,000 live jobs. */
const SNAPSHOT_TAKE = 20_000

type SnapRow = {
  id: string; title: string; company: string; st: string; city: string; industry: string | null; et: string | null; ai: boolean; at: Date
  smin: number | null; smax: number | null; period: string | null
  level: string | null; wa: string | null; loc: string | null; tf: string | null; tl: string | null; trp: string | null; tloc: string | null
  soc: string | null
  /** The employer's Company industry, only when the posting has none (a fallback for the industry filter). */
  cind: string | null
}

/** The fit fields with the empty ones left out (most are empty), so the shared snapshot stays narrow. */
function lean<T extends Record<string, string | null>>(o: T): T {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v)) as T
}

function withRoles(title: string, picks: string[]): { roles?: RegionJob['roles'] } {
  const roles = rolesOfTitle(title).filter((r) => picks.includes(r))
  return roles.length ? { roles } : {}
}

async function readSnapshot(region: RegionConfig): Promise<RegionJob[]> {
  const rows = await retryOnPoolTimeout(() =>
    withStatementTimeout(
      prisma.$queryRaw<SnapRow[]>`
        SELECT id, title, "companyName" AS company, "locationState" AS st, "locationCity" AS city, industry, "employmentType" AS et,
               cardinality("aiSkillGroups") > 0 AS ai, COALESCE("postedAt", "createdAt") AS at,
               "salaryMin" AS smin, "salaryMax" AS smax, "payPeriod" AS period,
               level, "workArrangement" AS wa, location AS loc, "targetFunction" AS tf, "targetLevel" AS tl,
               "targetRemotePolicy" AS trp, "targetLocation" AS tloc, left("socCode", 7) AS soc,
               CASE WHEN industry IS NULL THEN (SELECT c.industry FROM "Company" c WHERE c.id = "ExclusiveJobPosting"."companyId") END AS cind
        FROM "ExclusiveJobPosting"
        WHERE ${REGION_JOB_RULES_SQL} AND ${PUBLIC_JOB_LIVE_SQL}
          AND "locationState" = ANY(${region.states}) AND "locationCity" IS NOT NULL
        ORDER BY COALESCE("postedAt", "createdAt") DESC, id
        LIMIT ${SNAPSHOT_TAKE}`,
      20_000,
    ),
  )
  const out: RegionJob[] = []
  for (const r of rows) {
    const county = regionCountyOf(region, r.st, r.city)
    if (!county) continue
    out.push({
      id: r.id,
      title: r.title,
      company: cleanCompanyText(r.company) || r.company,
      city: r.city,
      state: r.st,
      county,
      industry: regionIndustryOf(region, r.industry, { company: r.cind, soc: r.soc }),
      intern: isInternship(r.title, r.et),
      ai: r.ai,
      at: new Date(r.at).toISOString(),
      pay: payLabel(r.smin, r.smax, r.period),
      payTop: annualPay(r.smax ?? r.smin, r.period),
      payLow: annualPay(r.smin ?? r.smax, r.period),
      level: boardLevelOf(r.level) ?? boardLevelOf(classifyTitleRung(r.title).rung),
      work: boardWorkOf(r.wa, r.title, r.loc),
      ...(r.soc && /^\d{2}-\d{4}$/.test(r.soc) ? { soc: r.soc } : {}),
      // The fit score's posting side, only when it says more than the title and place already do.
      fit: lean({ loc: r.loc, tf: r.tf, tl: r.tl, trp: r.trp, tloc: r.tloc, lv: r.level }),
      // The role quick picks the title matches, only on a region that offers them (most titles match none).
      ...(region.rolePicks?.length ? withRoles(r.title, region.rolePicks) : {}),
    })
  }
  return out
}

/** The region's live jobs, newest first: shared across instances for an hour, and held on each instance for ten minutes. */
export const loadRegionJobs = memoTtl(10 * 60_000, (r: RegionConfig) => r.slug, (region: RegionConfig) =>
  sharedLoad(`region-board:${region.slug}:v6`, 3600, () => readSnapshot(region), { reviveDates: false }),
)

export interface RegionBoardJob extends RegionJob {
  /** Our public page for the job, else the employer's posting. */
  href: string
  external: boolean
  /** The region's organization pinned it (board-owner.ts): shown first, marked "Featured". */
  pinned?: boolean
  /** "Like $72k–$88k in Chicago": the pay in the visitor's own metro's prices, when they chose one (withPayCompare). */
  payThere?: string | null
  /** "Strong fit": the member's fit, on "Best fit for me" (the fit route). */
  fitLabel?: string | null
}

/** The page's rows checked against the live posting (still open, not a confirmed ghost) and given their link. */
export async function finishRegionPage(rows: (RegionJob & { pinned?: boolean })[]): Promise<RegionBoardJob[]> {
  if (!rows.length) return []
  const [wide, ghosts] = await Promise.all([
    retryOnPoolTimeout(() => prisma.exclusiveJobPosting.findMany({ where: { id: { in: rows.map((r) => r.id) } }, select: PUBLIC_JOB_LIST_SELECT })).then(withDescriptionStubs),
    retryOnPoolTimeout(() => getConfirmedGhostIds()),
  ])
  const now = Date.now()
  const byId = new Map(wide.map((w) => [w.id, w]))
  const out: RegionBoardJob[] = []
  for (const r of rows) {
    const w = byId.get(r.id)
    if (!w || w.status !== 'approved' || w.archivedAt || w.closeReason || ghosts.has(r.id)) continue
    const page = isPublicJob(w, now, ghosts.has(w.id))
    if (!page && !w.url) continue
    out.push({ ...r, href: page ? `/jobs/${r.id}` : w.url!, external: !page })
  }
  return out
}

/**
 * One board view: the filtered page (checked live), the counts beside each choice, and how many jobs and pages there are. The
 * region's organization's choices come first (board-owner.ts): the employers it hides are left out and its pinned jobs lead.
 */
export async function loadRegionBoard(region: RegionConfig, filter: BoardFilter, size: number) {
  const all = await loadRegionView(region)
  const now = Date.now()
  const kept = filterRegionJobs(all, filter, now)
  const { rows, pages } = boardPage(kept, filter.page, size)
  const { jobs, fromName } = withPayCompare(await finishRegionPage(rows), region, filter.from)
  return { jobs, fromName, facets: boardFacets(all, filter, now), choices: boardChoices(all, region, filter), total: kept.length, regionTotal: all.filter((j) => !j.intern).length, pages }
}

/**
 * The region's jobs as the public sees them: the organization's curation applied (hidden employers out, pinned jobs first) and each
 * job marked open to relocators and member employer. All three are small held reads (board-owner-server.ts,
 * relocation-network-server.ts); a failed one leaves its mark off, never the board.
 */
export async function loadRegionView(region: RegionConfig): Promise<RegionJob[]> {
  const [snapshot, curation, members, reloc] = await Promise.all([
    loadRegionJobs(region),
    loadOwnerCuration(region),
    loadOwnerMemberKeys(region),
    openToRelocatorIds().then((ids) => new Set(ids)).catch(() => new Set<string>()),
  ])
  // applyCuration hands back fresh objects, so marking them leaves the shared snapshot as it was.
  const all: RegionJob[] = applyCuration(snapshot, curation)
  for (const j of all) {
    if (reloc.has(j.id)) j.reloc = true
    if (members.size && members.has(employerKey(j.company))) j.member = true
  }
  return all
}

/**
 * The region's open-job count as every screen shows it: the public board's total (the organization's curation applied,
 * internships left out), and the same jobs by county FIPS. The feed, Admin and the reports read this so they agree with the
 * board; it reads nothing of its own (the shared snapshot above).
 */
export async function regionJobCounts(region: RegionConfig): Promise<{ total: number; byFips: Map<string, { open: number; entry: number }> }> {
  const jobs = (await loadRegionView(region)).filter((j) => !j.intern)
  const byFips = new Map<string, { open: number; entry: number }>()
  for (const j of jobs) {
    if (!j.county) continue
    const cur = byFips.get(j.county) ?? { open: 0, entry: 0 }
    byFips.set(j.county, { open: cur.open + 1, entry: cur.entry + (j.level === 'entry' ? 1 : 0) })
  }
  return { total: jobs.length, byFips }
}

/**
 * The board's always-full figures for a new organization's reports (src/lib/regions/portal-thresholds.ts): open jobs as the public
 * board counts them, and how many employers they come from. The same shared snapshot as the board: no read of its own.
 */
export async function regionBoardGlance(region: RegionConfig): Promise<{ jobs: number; employers: number }> {
  const jobs = (await loadRegionView(region)).filter((j) => !j.intern)
  return { jobs: jobs.length, employers: new Set(jobs.map((j) => employerKey(j.company))).size }
}

/** Open jobs on the board for each employer, keyed by employerKey (the member directory's open-jobs count). Same snapshot, no read. */
export async function regionJobsByEmployer(region: RegionConfig): Promise<Map<string, number>> {
  const out = new Map<string, number>()
  for (const j of await loadRegionView(region)) if (!j.intern) out.set(employerKey(j.company), (out.get(employerKey(j.company)) ?? 0) + 1)
  return out
}

/** The metros a visitor can compare pay from (those with a price parity), short names. Bundled data, no read. */
let metros: { code: string; name: string }[] | null = null
export const payCompareMetros = () => (metros ??= metroOptions().map((m) => ({ code: m.code, name: m.name })))

/**
 * Each job's pay as the same buying power in the visitor's metro (`from`, a CBSA), or the jobs as they were when `from` is not a
 * metro we have a price level for. Bundled figures (area-costs.json), no read.
 */
export function withPayCompare<T extends RegionJob>(jobs: T[], region: RegionConfig, from: string | null): { jobs: (T & { payThere?: string | null })[]; fromName: string | null } {
  if (!from || from === region.homeCbsa) return { jobs, fromName: null }
  const home = payCompareMetros().some((m) => m.code === from) ? costsFor({ metroCode: from }) : null
  const here = region.homeCbsa ? costsFor({ metroCode: region.homeCbsa }) : null
  if (!home?.rpp || !here?.rpp) return { jobs, fromName: null }
  const name = metroTownName(shortName(home.name))
  return { jobs: jobs.map((j) => ({ ...j, payThere: payCompareLabel(j.payLow, j.payTop, (n) => valueInHomeDollars(n, home, here), name) })), fromName: name }
}

/**
 * The region's coverage as jobs and named employers ("2,800 open jobs today from …"), from the board's own shared snapshot before
 * the organization's curation (the region's hiring, not the board's choices). No read of its own.
 */
export async function loadRegionCoverage(region: RegionConfig): Promise<{ line: string; how: string } | null> {
  const line = coverageLine(regionCoverage(await loadRegionJobs(region)))
  return line ? { line, how: coverageHowWeCount(region.name) } : null
}
