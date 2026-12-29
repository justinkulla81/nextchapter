import 'server-only'
import { after } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getOwnCounts } from '@/lib/market/own-counts'
import { lookupBlsTrend } from '@/lib/market/bls'
import { lookupSocCode } from '@/lib/market/soc-codes'
import type { MarketConditions, MarketConditionsInput } from '@/lib/market/types'

const CACHE_TTL_MS = 48 * 60 * 60 * 1000

// after() throws "called outside a request scope" when getMarketConditions
// runs from anywhere that isn't a real Next.js request (a standalone script,
// a backfill) — a real, pre-existing gap surfaced while spot-checking the
// Market Reality Assessment recalibration against real candidates from a script.
// The background refresh is a pure optimization (stale-while-revalidate);
// skipping it outside a request context just means the cache refreshes on
// the next real request instead, which is correct, not a silent bug.
function scheduleBackgroundRefresh(task: () => Promise<void>): void {
  try {
    after(task)
  } catch {
    // No request scope to attach to — nothing to do; the next real request
    // for this role/location/industry will trigger its own refresh.
  }
}

function normalize(value: string | null): string {
  return (value ?? '').trim().toLowerCase()
}

function buildCacheKey(input: MarketConditionsInput): { roleQuery: string; location: string; industry: string } {
  const occupation = lookupSocCode(input.primaryFunction)
  const roleQuery = normalize(input.roleType) || occupation?.title.toLowerCase() || 'general'
  const location =
    input.city && input.state
      ? `${normalize(input.city)}, ${normalize(input.state)}`
      : normalize(input.state) || 'us'
  const industry = normalize(input.targetIndustries?.[0] ?? null)
  return { roleQuery, location, industry }
}

async function refreshBlsTrend(input: MarketConditionsInput, key: { roleQuery: string; location: string; industry: string }): Promise<void> {
  const bls = await lookupBlsTrend(input.primaryFunction, input.city, input.state)
  const fields = { blsSocCode: bls.socCode, blsAreaCode: bls.areaCode, blsYoyChangePct: bls.yoyChangePct, blsError: bls.error }
  await prisma.marketConditionsSnapshot.upsert({
    where: { roleQuery_location_industry: key },
    create: { ...key, ...fields },
    update: { ...fields, fetchedAt: new Date() },
  })
}

/**
 * The market for a target: open roles counted on our own job board, read as they stand, plus the BLS employment trend.
 *
 * The BLS trend is an outside call, so it is cached (MarketConditionsSnapshot) and stale-while-revalidate: a stale row is served at once
 * while a fresh one is fetched after the response, and a first-ever lookup has no trend until the next request. The snapshot's adzuna*
 * columns hold counts from a provider we no longer use; nothing reads or writes them.
 */
export async function getMarketConditions(input: MarketConditionsInput): Promise<MarketConditions> {
  const key = buildCacheKey(input)
  const [counts, cached] = await Promise.all([
    getOwnCounts(input),
    prisma.marketConditionsSnapshot.findUnique({
      where: { roleQuery_location_industry: key },
      select: { blsSocCode: true, blsAreaCode: true, blsYoyChangePct: true, blsError: true, fetchedAt: true },
    }),
  ])
  if (!cached || Date.now() - cached.fetchedAt.getTime() >= CACHE_TTL_MS) scheduleBackgroundRefresh(() => refreshBlsTrend(input, key))
  return {
    dataAvailable: counts.openRoles !== null || (cached?.blsYoyChangePct ?? null) !== null,
    ...counts,
    blsSocCode: cached?.blsSocCode ?? null,
    blsAreaCode: cached?.blsAreaCode ?? null,
    blsYoyChangePct: cached?.blsYoyChangePct ?? null,
    blsError: cached?.blsError ?? null,
    fromCache: cached !== null,
  }
}
