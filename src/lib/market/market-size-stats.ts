import 'server-only'
import { prisma } from '@/lib/prisma'
import { heapBlockCount, heapRangeSql, heapRanges } from '@/lib/db/heap-ranges'
import { inferFunctionFromTitle } from '@/lib/jobs/infer-job-function'
import { isInternshipJob } from '@/lib/jobs/work-type'
import { jobIndustryBucket } from '@/lib/profile/industry-reading'
import { subFunctionFor } from '@/lib/jobs/sub-functions'
import { aggregateStats, PRIOR_DAYS, RECENT_DAYS, type StatInput } from '@/lib/market/market-size'
import { Prisma } from '@prisma/client'
import { eachPart, readManifest, snapshotsDisabled, writeSnapshot } from '@/lib/jobs/board-snapshot'
import { canCarryForward, changedJobIds, factsChangedSince, factsSince, idsToReplace } from '@/lib/jobs/facts-changes'
import { aggregateCityStats, cityOf, type CityStatInput } from '@/lib/market/city-stats'

const WRITE_CHUNK = 2_000
/** Rows per stored part of the pass's rows: one part's JSON is built and compressed at a time. */
const SNAPSHOT_PART_ROWS = 100_000

/** One job as the pass reads it: the columns every count is derived from. */
export interface MarketRow {
  id: string
  title: string
  targetFunction: string | null
  subFunction: string | null
  level: string | null
  industry: string | null
  location: string | null
  locationCity: string | null
  locationState: string | null
  workArrangement: string | null
  employmentType: string | null
  postedAt: Date | null
  createdAt: Date
  archivedAt: Date | null
  closeReason: string | null
}

/** Close reasons that are counted as a real close (market-size.ts REAL_CLOSE); an archived job with another reason counts only when it opened in the windows. */
const COUNTED_CLOSE = ['removed', 'aged_out', 'expired']

/**
 * Whether a row can count toward any figure at `now` (market-size.ts aggregateStats): live, or archived within the windows and either
 * opened within them or closed for a real reason. The same test as the SQL below, so a carried row leaves when time moves it out. Pure.
 */
export function marketRowCounts(r: Pick<MarketRow, 'archivedAt' | 'closeReason' | 'postedAt' | 'createdAt'>, now: Date): boolean {
  if (!r.archivedAt) return true
  const since = now.getTime() - (RECENT_DAYS + PRIOR_DAYS) * 86_400_000
  if (r.archivedAt.getTime() < since) return false
  return (r.postedAt ?? r.createdAt).getTime() >= since || COUNTED_CLOSE.includes(r.closeReason ?? '')
}

/** The rows matching `where` that can count at `now` (the SQL form of marketRowCounts). */
function readMarketRows(where: Prisma.Sql, now: Date): Promise<MarketRow[]> {
  const since = new Date(now.getTime() - (RECENT_DAYS + PRIOR_DAYS) * 86_400_000)
  return prisma.$queryRaw<MarketRow[]>`
    SELECT "id", "title", "targetFunction", "subFunction", "level", "industry", "location", "locationCity", "locationState",
           "workArrangement", "employmentType", "postedAt", "createdAt", "archivedAt", "closeReason"
    FROM "ExclusiveJobPosting"
    WHERE ${where} AND "status" = 'approved' AND "institutionScopeId" IS NULL
      AND ("archivedAt" IS NULL
        OR ("archivedAt" >= ${since} AND (COALESCE("postedAt", "createdAt") >= ${since} OR "closeReason" IN (${Prisma.join(COUNTED_CLOSE)}))))`
}

/** The row with one shared copy of each repeated text (titles, places, levels): ~1M+ rows are held at once, and the
 * weekly whole-table read, with its own copy of every text per row, ran the 4 GB function out of memory (2027-01-01). Changes the row in place. */
function poolStrings(r: MarketRow, pool: Map<string, string>): MarketRow {
  for (const c of MARKET_STRING_COLUMNS) {
    const v = r[c]
    if (v === null || v === undefined) continue
    const hit = pool.get(v)
    if (hit === undefined) pool.set(v, v)
    else r[c] = hit
  }
  return r
}

/** Every row, a block range of the table at a time (heap-ranges.ts). A job updated mid-pass can come back twice; only its first copy is kept. */
async function readAllMarketRows(now: Date): Promise<MarketRow[]> {
  const out: MarketRow[] = []
  const seen = new Set<string>()
  const pool = new Map<string, string>()
  for (const range of heapRanges(await heapBlockCount('ExclusiveJobPosting'))) {
    for (const r of await readMarketRows(heapRangeSql(range), now)) {
      if (seen.has(r.id)) continue
      seen.add(r.id)
      out.push(poolStrings(r, pool))
    }
  }
  return out
}

/**
 * Last night's rows carried forward to `now` (facts-changes.ts): less every job changed since they were read and every row that time moved
 * out of the windows, plus the changed jobs read again. Null when there is no stored copy read whole within FACTS_FULL_READ_MS, or the
 * changed rows can't be read: the pass reads the whole table.
 */
async function carryMarketRows(now: Date): Promise<{ rows: MarketRow[]; fullAt: number; changed: number } | null> {
  const manifest = await readManifest('market-rows')
  const fullAt = manifest ? manifest.fullAt ?? manifest.at : 0
  if (!manifest || !canCarryForward(fullAt, now.getTime())) return null
  const since = factsSince(manifest.at)
  const changed = await changedJobIds(since)
  if (!changed) return null
  if (manifest.parts.length === 0) return null
  const fresh = await readMarketRows(factsChangedSince(since), now)
  // The same result as carryForward, built one stored part at a time, so every part's JSON is never held at once.
  const replace = idsToReplace(changed, fresh)
  const rows: MarketRow[] = []
  const pool = new Map<string, string>()
  const read = await eachPart(manifest, (part) => {
    const decoded = decodeMarketRows(part, pool)
    if (!decoded) return false
    for (const r of decoded) if (!replace.has(r.id) && marketRowCounts(r, now)) rows.push(r)
    return true
  })
  if (!read) return null
  for (const r of fresh) rows.push(poolStrings(r, pool))
  return { rows, fullAt, changed: changed.size }
}

/**
 * Rebuilds MarketTargetStat (market-size.ts) from the board: live jobs plus jobs archived in the trend windows, aggregated in memory, then
 * swapped in one transaction. Deterministic; no API call. Nightly (cron market-size).
 *
 * The rows are last night's, stored compactly in the board-snapshots storage, carried forward on the jobs changed since (facts-changes.ts):
 * a few tens of thousands of rows a night where the whole pass is ~1.2M (~0.29 GB a day on 2026-12-19). The whole table is read, a block
 * range at a time in narrow columns (heap-ranges.ts), when there is no copy or it was last read whole a week ago. Every count is derived
 * from the rows again each night, so a change to how titles, industries or places are read applies to carried rows too.
 */
export async function rebuildMarketTargetStats(now = new Date()): Promise<{ rowsRead: number; carried: boolean; changed?: number; statsWritten: number; cityStatsWritten: number; ms: number }> {
  const started = Date.now()
  const carried = snapshotsDisabled()
    ? null
    : await carryMarketRows(now).catch((error) => {
        console.error('Market size: carrying last night\'s rows forward failed, reading the whole table', error)
        return null
      })
  const rows = carried?.rows ?? (await readAllMarketRows(now))
  const read = carried ? carried.changed : rows.length
  const cityInputs: CityStatInput[] = []
  const stats = aggregateStats(eachMarketInput(rows, cityInputs), now)
  const computedAt = new Date()
  await prisma.$transaction(
    async (tx) => {
      await tx.marketTargetStat.deleteMany({})
      for (let i = 0; i < stats.length; i += WRITE_CHUNK) {
        await tx.marketTargetStat.createMany({ data: stats.slice(i, i + WRITE_CHUNK).map((s) => ({ ...s, computedAt })) })
      }
    },
    { timeout: 120_000 }
  )
  // Cities are written on their own, after: a failure here (say, before the table exists) never costs the counts above.
  let cityStatsWritten = 0
  try {
    const cities = aggregateCityStats(cityInputs)
    await prisma.$transaction(
      async (tx) => {
        await tx.marketCityStat.deleteMany({})
        for (let i = 0; i < cities.length; i += WRITE_CHUNK) {
          await tx.marketCityStat.createMany({ data: cities.slice(i, i + WRITE_CHUNK).map((c) => ({ ...c, computedAt })) })
        }
      },
      { timeout: 120_000 }
    )
    cityStatsWritten = cities.length
  } catch (error) {
    console.error('Market city stats not written:', error)
  }
  if (!snapshotsDisabled()) {
    const at = now.getTime()
    const parts: (() => unknown)[] = []
    for (let i = 0; i < rows.length; i += SNAPSHOT_PART_ROWS) parts.push(() => encodeMarketRows(rows.slice(i, i + SNAPSHOT_PART_ROWS)))
    await writeSnapshot('market-rows', `market-${at}`, at, parts, rows.length, { fullAt: carried?.fullAt ?? at })
  }
  return { rowsRead: read, carried: !!carried, ...(carried ? { changed: carried.changed } : {}), statsWritten: stats.length, cityStatsWritten, ms: Date.now() - started }
}

/** The aggregation inputs for the rows (internships left out), and the live ones' city inputs. Exported for tests. */
export function marketInputs(rows: readonly MarketRow[]): { inputs: StatInput[]; cityInputs: CityStatInput[] } {
  const cityInputs: CityStatInput[] = []
  const inputs = [...eachMarketInput(rows, cityInputs)]
  return { inputs, cityInputs }
}

/** The same inputs one at a time, so the pass never holds a second copy of every row; the live ones' city inputs are added to `cityInputs`. */
function* eachMarketInput(rows: readonly MarketRow[], cityInputs: CityStatInput[]): Generator<StatInput> {
  const buckets = new Map<string, string | null>()
  for (const r of rows) {
    if (isInternshipJob(r)) continue
    const fn = r.targetFunction ?? inferFunctionFromTitle(r.title)
    let bucket = r.industry ? buckets.get(r.industry) : null
    if (r.industry && bucket === undefined) buckets.set(r.industry, (bucket = jobIndustryBucket(r.industry)))
    yield {
      title: r.title,
      fn,
      subFunction: r.subFunction ?? subFunctionFor({ title: r.title, fn }),
      level: r.level,
      industryBucket: bucket && bucket !== 'Other' ? bucket : null,
      location: r.location,
      locationState: r.locationState,
      workArrangement: r.workArrangement,
      postedAt: r.postedAt,
      createdAt: r.createdAt,
      archivedAt: r.archivedAt,
      closeReason: r.closeReason,
    }
    if (!r.archivedAt) cityInputs.push({ fn, level: r.level, industryBucket: bucket && bucket !== 'Other' ? bucket : null, city: cityOf(r) })
  }
}

// The stored rows, column by column, every string written once per part in a table (-1 = null), dates as epoch ms. Pure.
const MARKET_STRING_COLUMNS = ['title', 'targetFunction', 'subFunction', 'level', 'industry', 'location', 'locationCity', 'locationState', 'workArrangement', 'employmentType', 'closeReason'] as const
const MARKET_DATE_COLUMNS = ['postedAt', 'createdAt', 'archivedAt'] as const

interface EncodedMarketRows {
  v: 1
  strings: string[]
  ids: string[]
  cols: Record<string, (number | null)[]>
}

export function encodeMarketRows(rows: readonly MarketRow[]): EncodedMarketRows {
  const strings: string[] = []
  const index = new Map<string, number>()
  const ref = (v: string | null): number => {
    if (v === null) return -1
    let i = index.get(v)
    if (i === undefined) {
      i = strings.length
      strings.push(v)
      index.set(v, i)
    }
    return i
  }
  const cols: Record<string, (number | null)[]> = {}
  for (const c of MARKET_STRING_COLUMNS) cols[c] = rows.map((r) => ref(r[c]))
  for (const c of MARKET_DATE_COLUMNS) cols[c] = rows.map((r) => (r[c] ? r[c]!.getTime() : null))
  return { v: 1, strings, ids: rows.map((r) => r.id), cols }
}

/** A part's rows; null when it was not written in this format. `pool` makes one string of a value repeated across parts. */
export function decodeMarketRows(encoded: unknown, pool: Map<string, string> = new Map()): MarketRow[] | null {
  const e = encoded as EncodedMarketRows | null
  if (!e || e.v !== 1 || !Array.isArray(e.ids) || !Array.isArray(e.strings) || !e.cols) return null
  if (![...MARKET_STRING_COLUMNS, ...MARKET_DATE_COLUMNS].every((c) => Array.isArray(e.cols[c]) && e.cols[c].length === e.ids.length)) return null
  const s = e.strings.map((v) => {
    const hit = pool.get(v)
    if (hit !== undefined) return hit
    pool.set(v, v)
    return v
  })
  const str = (c: (typeof MARKET_STRING_COLUMNS)[number], i: number): string | null => {
    const k = e.cols[c][i] as number
    return k < 0 ? null : s[k]
  }
  const date = (c: (typeof MARKET_DATE_COLUMNS)[number], i: number): Date | null => {
    const v = e.cols[c][i]
    return v === null ? null : new Date(v)
  }
  const out: MarketRow[] = new Array(e.ids.length)
  for (let i = 0; i < e.ids.length; i++) {
    out[i] = {
      id: e.ids[i],
      title: str('title', i) ?? '',
      targetFunction: str('targetFunction', i),
      subFunction: str('subFunction', i),
      level: str('level', i),
      industry: str('industry', i),
      location: str('location', i),
      locationCity: str('locationCity', i),
      locationState: str('locationState', i),
      workArrangement: str('workArrangement', i),
      employmentType: str('employmentType', i),
      postedAt: date('postedAt', i),
      createdAt: date('createdAt', i)!,
      archivedAt: date('archivedAt', i),
      closeReason: str('closeReason', i),
    }
  }
  return out
}
