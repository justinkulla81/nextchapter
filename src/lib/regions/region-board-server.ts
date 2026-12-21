import 'server-only'
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { memoTtl, retryOnPoolTimeout, sharedLoad } from '@/lib/db/heavy'
import { withStatementTimeout } from '@/lib/db/statement-timeout'
import { getConfirmedGhostIds } from '@/lib/jobs/job-dismiss-server'
import { isPublicJob, cleanCompanyText } from '@/lib/jobs/public-job-page'
import { PUBLIC_JOB_LIST_SELECT, PUBLIC_JOB_LIVE_SQL, withDescriptionStubs } from '@/lib/jobs/public-job-page-server'
import { boardFacets, boardPage, filterRegionJobs, isInternship, payLabel, regionCountyOf, regionIndustryOf, type BoardFilter, type RegionJob } from './region-board'
import type { RegionConfig } from './regions'
import { applyCuration } from './board-owner'
import { loadOwnerCuration } from './board-owner-server'

// Database side of the region board (/jobs/region/<slug> and its embed).
//
// Data use: one narrow read of the region's states' live public jobs (KY + IN: ~7,800 rows on 2026-12-21, ~180 B each, ~1.4 MB),
// kept an hour in the shared data cache, so ~24 reads a day (~34 MB) whatever the traffic; the in-memory filter then keeps the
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

type SnapRow = { id: string; title: string; company: string; st: string; city: string; industry: string | null; et: string | null; ai: boolean; at: Date; smin: number | null; smax: number | null; period: string | null }

async function readSnapshot(region: RegionConfig): Promise<RegionJob[]> {
  const rows = await retryOnPoolTimeout(() =>
    withStatementTimeout(
      prisma.$queryRaw<SnapRow[]>`
        SELECT id, title, "companyName" AS company, "locationState" AS st, "locationCity" AS city, industry, "employmentType" AS et,
               cardinality("aiSkillGroups") > 0 AS ai, COALESCE("postedAt", "createdAt") AS at,
               "salaryMin" AS smin, "salaryMax" AS smax, "payPeriod" AS period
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
      industry: regionIndustryOf(region, r.industry),
      intern: isInternship(r.title, r.et),
      ai: r.ai,
      at: new Date(r.at).toISOString(),
      pay: payLabel(r.smin, r.smax, r.period),
    })
  }
  return out
}

/** The region's live jobs, newest first: shared across instances for an hour, and held on each instance for ten minutes. */
export const loadRegionJobs = memoTtl(10 * 60_000, (r: RegionConfig) => r.slug, (region: RegionConfig) =>
  sharedLoad(`region-board:${region.slug}:v1`, 3600, () => readSnapshot(region), { reviveDates: false }),
)

export interface RegionBoardJob extends RegionJob {
  /** Our public page for the job, else the employer's posting. */
  href: string
  external: boolean
  /** The region's organization pinned it (board-owner.ts): shown first, marked "Featured". */
  pinned?: boolean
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
  const [snapshot, curation] = await Promise.all([loadRegionJobs(region), loadOwnerCuration(region)])
  const all = applyCuration(snapshot, curation)
  const kept = filterRegionJobs(all, filter)
  const { rows, pages } = boardPage(kept, filter.page, size)
  return { jobs: await finishRegionPage(rows), facets: boardFacets(all, filter), total: kept.length, regionTotal: all.filter((j) => !j.intern).length, pages }
}
