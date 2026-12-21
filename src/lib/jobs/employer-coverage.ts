import 'server-only'
import { prisma } from '@/lib/prisma'

// The large-employer coverage tracker (2026-12-19). Every large-employer feed records, for each job site it read, the site's own count of
// its jobs and how many of the site's jobs show on our board (open, confirmed in the last 14 days, the board's own rule); the weekly report
// (employer-coverage-report.ts) lists the employers we show less than half of. One count per site per read (no rows leave the database).
// Fail-soft: a failed write never stops a feed.

/** The board shows jobs confirmed open in the last this many days (PUBLIC_JOB_VERIFIED_DAYS in public-job-page.ts). */
const SHOWN_DAYS = 14

export interface CoverageMeasure {
  system: string
  host: string
  site?: string
  employer: string
  /** The site's own count of its (US, where the site can say) jobs. */
  siteJobs: number
  /** Every stored link of the site starts with this. */
  prefix: string
}

export const coverageKey = (m: Pick<CoverageMeasure, 'system' | 'host' | 'site'>) => `${m.system}:${m.host}${m.site ? `/${m.site}` : ''}`

export async function recordCoverage(m: CoverageMeasure): Promise<void> {
  try {
    const at = new Date()
    const heldOpen = await prisma.exclusiveJobPosting.count({
      where: { url: { gte: m.prefix, lt: m.prefix + '\uffff' }, archivedAt: null, lastVerifiedAt: { gte: new Date(at.getTime() - SHOWN_DAYS * 86_400_000) } },
    })
    const key = coverageKey(m)
    const data = { employer: m.employer, system: m.system, siteJobs: m.siteJobs, heldOpen, measuredAt: at }
    await prisma.employerCoverage.upsert({ where: { key }, create: { key, ...data }, update: data })
  } catch (err) {
    console.error('recordCoverage failed:', err)
  }
}

/** A region's towns by state, as rows store them (locationState, locationCity). */
export type RegionTowns = Record<string, string[]>

export interface RegionCoverageMeasure extends CoverageMeasure {
  /** The region's CBSA code ("31140" Louisville). */
  region: string
  towns: RegionTowns
  /** The jobs the site lists in the region (a read that went to the end). */
  regionSiteJobs: number
}

export const regionTownsWhere = (towns: RegionTowns) => ({ OR: Object.entries(towns).map(([state, cities]) => ({ locationState: state, locationCity: { in: cities } })) })

/**
 * A regional feed's measure of one board: the site's jobs in the region against our open rows from the site located there. Kept
 * under its own key ("regional:<system>:<host>/<site>"), so a national feed's measure of the same site is not overwritten.
 * Two counts per board (no rows leave the database), once a week. Fail-soft.
 */
export async function recordRegionCoverage(m: RegionCoverageMeasure): Promise<void> {
  try {
    const at = new Date()
    const open = { url: { gte: m.prefix, lt: m.prefix + '\uffff' }, archivedAt: null, lastVerifiedAt: { gte: new Date(at.getTime() - SHOWN_DAYS * 86_400_000) } }
    const [heldOpen, regionHeld] = await Promise.all([
      prisma.exclusiveJobPosting.count({ where: open }),
      prisma.exclusiveJobPosting.count({ where: { ...open, ...regionTownsWhere(m.towns) } }),
    ])
    const key = `regional:${coverageKey(m)}`
    const data = { employer: m.employer, system: m.system, siteJobs: m.siteJobs, heldOpen, measuredAt: at, region: m.region, regionSiteJobs: m.regionSiteJobs, regionHeld }
    await prisma.employerCoverage.upsert({ where: { key }, create: { key, ...data }, update: data })
  } catch (err) {
    console.error('recordRegionCoverage failed:', err)
  }
}
