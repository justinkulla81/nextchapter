import 'server-only'
import { prisma } from '@/lib/prisma'
import { memoTtl } from '@/lib/db/heavy'
import { ownCountTarget, type OwnCountInput } from '@/lib/market/own-counts-core'

// Open roles for a member's target, counted on our own job board. MarketTargetStat is rebuilt every night, so these are read as they
// stand (one summed row back per count, ~50 bytes) and never stored.

/** Below this many openings nationally we don't know an industry well enough to count it (retail had 79 of 668k in December 2026). */
const MIN_INDUSTRY_OPENINGS = 1000

const industryOpenings = memoTtl(
  60 * 60_000,
  (buckets: string[]) => [...buckets].sort().join('|'),
  async (buckets: string[]): Promise<number> => (await prisma.marketTargetStat.aggregate({ where: { industry: { in: buckets } }, _sum: { openNow: true } }))._sum.openNow ?? 0
)

export interface OwnCounts {
  /** Open roles in the target's kind of work, level and state. Null when the target can't be counted. */
  openRoles: number | null
  /** The same, at employers in the member's target industries. A minimum: about a third of our jobs name no industry. */
  openRolesInIndustry: number | null
  /** What was counted, to print after the number. */
  openRolesLabel: string | null
}

const NONE: OwnCounts = { openRoles: null, openRolesInIndustry: null, openRolesLabel: null }

export async function getOwnCounts(input: OwnCountInput): Promise<OwnCounts> {
  const t = ownCountTarget(input)
  if (!t) return NONE
  const where = {
    fn: t.fn,
    ...(t.subFunction ? { subFunction: t.subFunction } : {}),
    ...(t.stages.length > 0 ? { band: { in: t.stages } } : {}),
    ...(t.geo ? { geo: t.geo } : {}),
  }
  try {
    const known = t.industries ? (await industryOpenings(t.industries)) >= MIN_INDUSTRY_OPENINGS : false
    const [all, inIndustry] = await Promise.all([
      prisma.marketTargetStat.aggregate({ where, _sum: { openNow: true }, _count: true }),
      known ? prisma.marketTargetStat.aggregate({ where: { ...where, industry: { in: t.industries! } }, _sum: { openNow: true } }) : null,
    ])
    // No rows for the function anywhere means the board doesn't use that name (or the table is empty), not a market with zero jobs.
    if (all._count === 0 && !(await prisma.marketTargetStat.findFirst({ where: { fn: t.fn }, select: { fn: true } }))) return NONE
    return { openRoles: all._sum.openNow ?? 0, openRolesInIndustry: inIndustry ? inIndustry._sum.openNow ?? 0 : null, openRolesLabel: t.label }
  } catch (error) {
    console.error('Own job counts unavailable:', error)
    return NONE
  }
}
