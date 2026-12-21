import 'server-only'
import { prisma } from '@/lib/prisma'
import { regionTownsWhere } from '@/lib/jobs/employer-coverage'
import { REGION_TOWN_NAMES } from '@/lib/jobs/regional-employer-boards'

// The region coverage meter (2026-12-21), for the weekly coverage report and the One Louisville reports. Two figures, each with its method:
//
// 1. Employer sites: for every board the regional employer feed read to the end this week, the jobs the employer's own site lists in
//    the region against our open rows from that site located there (EmployerCoverage, region columns, recordRegionCoverage).
// 2. The region: all our open rows located in the region's towns (every source) against the estimated degree-level openings. The
//    estimate is the larger of the working estimate below and a measured floor: the sites' own regional counts plus our rows from
//    employers the feed does not read. A floor can only rise as more employers are read.
//
// Database reads: the region's EmployerCoverage rows (~150 rows x ~120 B) and one count of the region's open rows, once a call.

export const LOUISVILLE_REGION = '31140'

/** The working estimate of the Louisville region's open degree-level jobs (12 counties), set when the 90% coverage goal was set (2026-12-21). */
export const LOUISVILLE_ESTIMATED_OPENINGS = 5800

/** The board shows jobs confirmed open in the last this many days (PUBLIC_JOB_VERIFIED_DAYS in public-job-page.ts). */
const SHOWN_DAYS = 14

export interface RegionCoverageRow { employer: string; regionSiteJobs: number | null; regionHeld: number | null; measuredAt: Date }

export interface RegionCoverage {
  region: string
  /** Our open rows located in the region's towns, every source. */
  heldJobs: number
  /** Of those, rows from the employer sites the regional feed reads. */
  heldFromReadSites: number
  estimatedOpenings: number
  /** heldJobs / estimatedOpenings, 0 to 1. */
  share: number
  sites: { boards: number; siteJobs: number; held: number; share: number }
  /** Employer sites under half shown, largest gap first. */
  under: { employer: string; siteJobs: number; held: number }[]
  method: string
  measuredAt: Date | null
}

/** Pure: the meter's figures from the region's tracker rows and the two counts. */
export function summarizeRegionCoverage(
  rows: readonly RegionCoverageRow[],
  heldJobs: number,
  workingEstimate: number,
  region = LOUISVILLE_REGION,
): RegionCoverage {
  const by = new Map<string, { employer: string; siteJobs: number; held: number }>()
  for (const r of rows) {
    const e = by.get(r.employer) ?? { employer: r.employer, siteJobs: 0, held: 0 }
    const site = r.regionSiteJobs ?? 0
    e.siteJobs += site
    e.held += Math.min(r.regionHeld ?? 0, site)
    by.set(r.employer, e)
  }
  const all = [...by.values()]
  const heldFromReadSites = Math.min(heldJobs, rows.reduce((s, r) => s + (r.regionHeld ?? 0), 0))
  const counts = { heldJobs, heldFromReadSites }
  const siteJobs = all.reduce((s, e) => s + e.siteJobs, 0)
  const held = all.reduce((s, e) => s + e.held, 0)
  // Measured floor: every read site's own regional count, plus what we hold from everyone else.
  const floor = siteJobs + Math.max(0, counts.heldJobs - counts.heldFromReadSites)
  const estimatedOpenings = Math.max(workingEstimate, floor)
  const measuredAt = rows.reduce<Date | null>((m, r) => (!m || r.measuredAt > m ? r.measuredAt : m), null)
  return {
    region,
    heldJobs: counts.heldJobs,
    heldFromReadSites: counts.heldFromReadSites,
    estimatedOpenings,
    share: estimatedOpenings ? Math.min(1, counts.heldJobs / estimatedOpenings) : 0,
    sites: { boards: rows.length, siteJobs, held, share: siteJobs ? held / siteJobs : 0 },
    under: all.filter((e) => e.siteJobs >= 5 && e.held < e.siteJobs * 0.5).sort((a, b) => (b.siteJobs - b.held) - (a.siteJobs - a.held)),
    method:
      `Held: our open job rows confirmed in the last ${SHOWN_DAYS} days located in the region's towns, every source. ` +
      `Estimated openings: the larger of the working estimate (${workingEstimate.toLocaleString('en-US')}, set 2026-12-21) and a measured floor ` +
      `(${floor.toLocaleString('en-US')}: the jobs ${rows.length} employer sites list in the region this week, plus our rows from employers the regional feed does not read). ` +
      'Employer sites: the jobs each site lists in the region against our open rows from it located there.',
    measuredAt,
  }
}

/** The Louisville region's coverage meter, for the weekly coverage report and the One Louisville reports. */
export async function getLouisvilleCoverage(): Promise<RegionCoverage> {
  const since = new Date(Date.now() - SHOWN_DAYS * 86_400_000)
  const rows = await prisma.employerCoverage.findMany({
    where: { region: LOUISVILLE_REGION, measuredAt: { gte: since } },
    select: { employer: true, regionSiteJobs: true, regionHeld: true, measuredAt: true },
  })
  const heldJobs = await prisma.exclusiveJobPosting.count({ where: { status: 'approved', archivedAt: null, lastVerifiedAt: { gte: since }, ...regionTownsWhere(REGION_TOWN_NAMES) } })
  return summarizeRegionCoverage(rows, heldJobs, LOUISVILLE_ESTIMATED_OPENINGS)
}
