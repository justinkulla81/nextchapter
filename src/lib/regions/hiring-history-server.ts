import 'server-only'
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { memoTtl, retryOnPoolTimeout, sharedLoad } from '@/lib/db/heavy'
import { withStatementTimeout } from '@/lib/db/statement-timeout'
import { cleanCompanyText } from '@/lib/jobs/public-job-page'
import { PUBLIC_JOB_LIVE_SQL } from '@/lib/jobs/public-job-page-server'
import { isInternship, regionCountyOf } from './region-board'
import { REGION_JOB_RULES_SQL } from './region-board-server'
import { annualPay, buildHiringRows, monthOf, readHistory, type HiringHistory, type HiringJob, type HiringRow, type StoredHiringRow } from './hiring-history'
import { REGIONS, type RegionConfig } from './regions'

// Database side of the regional hiring history (Talent Hub › Hiring trends).
//
// Write (the region-hiring-snapshot cron, daily in bundle-data-light): per region, two narrow reads of the region's states (KY + IN for
// Greater Louisville) through the locationState index: the live public jobs (~7,800 rows, ~120 B each) and the jobs first posted this
// month (~8,000 rows by month end, ~100 B). About 2 MB a run, one run a day: ~0.002 GB a day. It writes ~110 aggregate rows; never a
// posting row. Rerun-safe: this month's rows are replaced in one transaction.
//
// Read (the Talent Hub tab): one region's last 24 months from "RegionHiringMonth" by its primary key (regionSlug, month): at most
// ~2,700 rows x ~70 B = ~190 KB, held an hour in the shared data cache and ten minutes per instance.

/** Rows read for one region per query at most: far above the region's states' ~8,000 live jobs. */
const TAKE = 20_000
/** Months the Talent Hub reads. */
export const HISTORY_MONTHS = 24

type Row = { company: string; st: string; city: string; soc: string | null; title: string; et: string | null; smin: number | null; smax: number | null; period: string | null }

/**
 * A job first posted this month that may have closed since: the board's public rules, but with real closures (removed, aged out,
 * expired) kept and the rows we threw out (duplicates, filtered) still left out.
 */
const NEW_JOB_RULES_SQL = Prisma.sql`
  status = 'approved'
  AND ("closeReason" IS NULL OR "closeReason" IN ('removed', 'aged_out', 'expired'))
  AND disclosure = 'OPEN'
  AND distribution = 'OPEN'
  AND "institutionScopeId" IS NULL
  AND "orgScopeId" IS NULL
  AND source IN ('ats_feed', 'admin', 'employer', 'recruiter')
  AND (octet_length(description) >= 800 OR length(description) >= 200)
  AND ("locationCountry" = 'US' OR ("locationCountry" IS NULL AND "locationState" IS NOT NULL))
  AND COALESCE("reopenCount", 0) < 2
  AND COALESCE("repostCount", 0) < 2`

const COLS = Prisma.sql`"companyName" AS company, "locationState" AS st, "locationCity" AS city, "socCode" AS soc, title, "employmentType" AS et,
  "salaryMin" AS smin, "salaryMax" AS smax, "payPeriod" AS period`

function toJobs(region: RegionConfig, rows: Row[]): HiringJob[] {
  const out: HiringJob[] = []
  for (const r of rows) {
    if (isInternship(r.title, r.et)) continue
    const county = regionCountyOf(region, r.st, r.city)
    if (!county) continue
    out.push({ company: cleanCompanyText(r.company) || r.company, county, soc: r.soc, pay: annualPay(r.smin, r.smax, r.period) })
  }
  return out
}

/** This month's rows for one region, computed from the live jobs (nothing written). */
export async function computeRegionMonth(region: RegionConfig, now = new Date()): Promise<{ month: string; rows: HiringRow[] }> {
  const month = monthOf(now)
  const start = new Date(`${month}T00:00:00Z`)
  const read = (q: Prisma.Sql) => retryOnPoolTimeout(() => withStatementTimeout(prisma.$queryRaw<Row[]>(q), 30_000))
  const [open, fresh] = await Promise.all([
    read(Prisma.sql`SELECT ${COLS} FROM "ExclusiveJobPosting"
      WHERE ${REGION_JOB_RULES_SQL} AND ${PUBLIC_JOB_LIVE_SQL} AND "locationState" = ANY(${region.states}) AND "locationCity" IS NOT NULL
      LIMIT ${TAKE}`),
    read(Prisma.sql`SELECT ${COLS} FROM "ExclusiveJobPosting"
      WHERE ${NEW_JOB_RULES_SQL} AND "locationState" = ANY(${region.states}) AND "locationCity" IS NOT NULL
        AND COALESCE("postedAt", "createdAt") >= ${start}
      LIMIT ${TAKE}`),
  ])
  const countyName = (fips: string) => region.counties.find((c) => c.fips === fips)?.name ?? fips
  return { month, rows: buildHiringRows(toJobs(region, open), toJobs(region, fresh), countyName) }
}

/** Replace one region's month in one transaction, so a rerun overwrites cleanly and a reader never sees half a month. */
export async function saveRegionMonth(regionSlug: string, month: string, rows: HiringRow[]): Promise<number> {
  const day = new Date(`${month}T00:00:00Z`)
  const values = rows.map((r) => Prisma.sql`(${regionSlug}, ${day}::date, ${r.dim}, ${r.key}, ${r.label.slice(0, 200)}, ${r.openJobs}, ${r.newJobs}, ${r.medianPay}, ${r.payJobs}, now())`)
  await prisma.$transaction([
    prisma.$executeRaw`DELETE FROM "RegionHiringMonth" WHERE "regionSlug" = ${regionSlug} AND "month" = ${day}::date`,
    ...(values.length
      ? [prisma.$executeRaw`INSERT INTO "RegionHiringMonth" ("regionSlug", "month", "dim", "key", "label", "openJobs", "newJobs", "medianPay", "payJobs", "updatedAt") VALUES ${Prisma.join(values)}`]
      : []),
  ])
  return values.length
}

/** The cron's work: every region's month, one at a time; a region that fails is reported and the rest still run. */
export async function snapshotAllRegions(now = new Date()) {
  const results: { region: string; month: string; rows?: number; whiteCollarOpen?: number; error?: string }[] = []
  for (const region of REGIONS) {
    try {
      const { month, rows } = await computeRegionMonth(region, now)
      const written = await saveRegionMonth(region.slug, month, rows)
      results.push({ region: region.slug, month, rows: written, whiteCollarOpen: rows.find((r) => r.dim === 'region' && r.key === 'white-collar')?.openJobs ?? 0 })
    } catch (e) {
      results.push({ region: region.slug, month: monthOf(now), error: e instanceof Error ? e.message : String(e) })
    }
  }
  return results
}

type DbRow = { month: Date; dim: string; key: string; label: string; openJobs: number; newJobs: number; medianPay: number | null; payJobs: number; updatedAt: Date }

async function readRegionHistory(regionSlug: string): Promise<{ rows: StoredHiringRow[]; updatedAt: string | null }> {
  const since = new Date()
  since.setUTCMonth(since.getUTCMonth() - (HISTORY_MONTHS - 1), 1)
  const rows = await retryOnPoolTimeout(() =>
    prisma.$queryRaw<DbRow[]>`
      SELECT "month", "dim", "key", "label", "openJobs", "newJobs", "medianPay", "payJobs", "updatedAt"
      FROM "RegionHiringMonth"
      WHERE "regionSlug" = ${regionSlug} AND "month" >= ${new Date(monthOf(since) + 'T00:00:00Z')}::date
      ORDER BY "month", "dim", "key"
      LIMIT 5000`,
  )
  let updated: Date | null = null
  for (const r of rows) if (!updated || r.updatedAt > updated) updated = r.updatedAt
  return {
    rows: rows.map((r) => ({ month: new Date(r.month).toISOString().slice(0, 10), dim: r.dim as StoredHiringRow['dim'], key: r.key, label: r.label, openJobs: r.openJobs, newJobs: r.newJobs, medianPay: r.medianPay, payJobs: r.payJobs })),
    updatedAt: updated ? new Date(updated).toISOString() : null,
  }
}

/** One region's history for the Talent Hub: shared across instances for an hour, held on each for ten minutes. Fail-soft: the table may not exist yet. */
export const loadRegionHistory = memoTtl(10 * 60_000, (slug: string) => slug, async (slug: string): Promise<{ history: HiringHistory; updatedAt: string | null } | null> => {
  try {
    const { rows, updatedAt } = await sharedLoad(`region-hiring:${slug}:v1`, 3600, () => readRegionHistory(slug), { reviveDates: false })
    return { history: readHistory(rows), updatedAt }
  } catch (e) {
    console.error('region hiring history failed:', slug, e instanceof Error ? e.message : e)
    return null
  }
})
