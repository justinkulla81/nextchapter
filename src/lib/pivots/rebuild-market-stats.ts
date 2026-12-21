import 'server-only'
import { isInternshipJob } from '@/lib/jobs/work-type'
import { isGenericTitle, roleFromDescription, roleFromFunction } from './pivot-map'
import { inferFunctionFromTitle } from '@/lib/jobs/infer-job-function'
import { rolesForTitle } from './market-stats'
import { prisma } from '@/lib/prisma'
import { aggregateMarketRows, memo, type MarketInputRow } from './market-stats'
import { readManifest, readParts, snapshotsDisabled, writeSnapshot } from '@/lib/jobs/board-snapshot'
import { canCarryForward, changedJobIds, factsSince } from '@/lib/jobs/facts-changes'
import { carryPivotRows, decodePivotRows, encodePivotRows, expiryToRecheck, HISTORY_DAYS, type PivotRow } from './pivot-rows'
import type { Prisma } from '@prisma/client'

const PAGE_SIZE = 10_000
/** Ids per read of named rows (changed rows, expiry rechecks, descriptions). */
const ID_CHUNK = 5_000
const DESC_CHUNK = 1_000
const WRITE_CHUNK = 2_000
/** Rows per stored part: one part's JSON is built and compressed at a time. */
const SNAPSHOT_PART_ROWS = 100_000

const LIVE_SELECT = {
  id: true, title: true, companyName: true, location: true, level: true, sourceCategory: true, sourceCount: true,
  postedAt: true, createdAt: true, salaryMin: true, salaryMax: true, archivedAt: true, employmentType: true, expiresAt: true,
} as const
/** An archived row counts only through its age (aggregateMarketRows): the columns for that, the band, the place and the internship test. */
const ARCHIVED_SELECT = { id: true, title: true, location: true, level: true, postedAt: true, createdAt: true, archivedAt: true, employmentType: true } as const

const board = { status: 'approved', institutionScopeId: null, distribution: { not: 'EXCLUDED' } } as const

function liveWhere(now: Date): Prisma.BoardLightRowWhereInput {
  return { ...board, archivedAt: null, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] }
}
/** Archived in the window and opened within it (pivot-rows.ts pivotRowBelongs); the others are counted nowhere. */
function archivedWhere(now: Date): Prisma.BoardLightRowWhereInput {
  const since = new Date(now.getTime() - HISTORY_DAYS * 86_400_000)
  return { ...board, archivedAt: { gte: since }, OR: [{ postedAt: { gte: since } }, { postedAt: null, createdAt: { gte: since } }] }
}

type LiveRead = { [K in keyof typeof LIVE_SELECT]: PivotRow[K] }
type ArchivedRead = { [K in keyof typeof ARCHIVED_SELECT]: PivotRow[K] }
const fromArchived = (r: ArchivedRead): PivotRow => ({ ...r, companyName: null, sourceCategory: null, sourceCount: null, salaryMin: null, salaryMax: null, expiresAt: null })

/** Every row matching `where`, in id-ordered pages. */
async function readPages<T extends { id: string }>(where: Prisma.BoardLightRowWhereInput, select: Prisma.BoardLightRowSelect): Promise<T[]> {
  const out: T[] = []
  let after: string | null = null
  for (;;) {
    const page = (await prisma.boardLightRow.findMany({
      where: after === null ? where : { AND: [where, { id: { gt: after } }] },
      select,
      orderBy: { id: 'asc' },
      take: PAGE_SIZE,
    })) as unknown as T[]
    for (const r of page) out.push(r)
    if (page.length < PAGE_SIZE) break
    after = page[page.length - 1].id
  }
  return out
}

async function readAllPivotRows(now: Date): Promise<PivotRow[]> {
  const live = await readPages<LiveRead>(liveWhere(now), LIVE_SELECT)
  const archived = await readPages<ArchivedRead>(archivedWhere(now), ARCHIVED_SELECT)
  return [...live, ...archived.map(fromArchived)]
}

/** The rows among `ids` that belong now, as they are now. */
async function readPivotRowsById(ids: readonly string[], now: Date): Promise<PivotRow[]> {
  const out: PivotRow[] = []
  for (let i = 0; i < ids.length; i += ID_CHUNK) {
    const chunk = ids.slice(i, i + ID_CHUNK)
    const [live, archived] = await Promise.all([
      prisma.boardLightRow.findMany({ where: { AND: [liveWhere(now), { id: { in: chunk } }] }, select: LIVE_SELECT }),
      prisma.boardLightRow.findMany({ where: { AND: [archivedWhere(now), { id: { in: chunk } }] }, select: ARCHIVED_SELECT }),
    ])
    for (const r of live) out.push(r)
    for (const r of archived) out.push(fromArchived(r))
  }
  return out
}

/** Current expiry of each id (still live ones only; a row archived since is a changed row and read with those). */
async function readExpiries(ids: readonly string[]): Promise<Map<string, Date | null>> {
  const out = new Map<string, Date | null>()
  for (let i = 0; i < ids.length; i += ID_CHUNK) {
    const rows = await prisma.boardLightRow.findMany({ where: { id: { in: ids.slice(i, i + ID_CHUNK) } }, select: { id: true, expiresAt: true } })
    for (const r of rows) out.set(r.id, r.expiresAt)
  }
  return out
}

/**
 * Last night's rows carried to `now` (pivot-rows.ts). Null when there is no stored copy read whole within FACTS_FULL_READ_MS, too many
 * jobs changed, or a read fails: the pass reads the whole board.
 */
async function carryRows(now: Date): Promise<{ rows: PivotRow[]; fullAt: number; changed: number; rechecked: number } | null> {
  const manifest = await readManifest('pivot-rows')
  const fullAt = manifest ? manifest.fullAt ?? manifest.at : 0
  if (!manifest || !canCarryForward(fullAt, now.getTime())) return null
  const changed = await changedJobIds(factsSince(manifest.at))
  if (!changed) return null
  const parts = await readParts(manifest)
  if (!parts || parts.length === 0) return null
  const base: PivotRow[] = []
  const pool = new Map<string, string>()
  for (const part of parts) {
    const rows = decodePivotRows(part, pool)
    if (!rows) return null
    for (const r of rows) base.push(r)
  }
  const recheck = expiryToRecheck(base, now).filter((id) => !changed.has(id))
  const [fresh, expiry] = await Promise.all([readPivotRowsById([...changed], now), readExpiries(recheck)])
  return { rows: carryPivotRows(base, changed, fresh, expiry, now), fullAt, changed: changed.size, rechecked: recheck.length }
}

/** Each row's role hint: the title's function, else (a bare "Director") the start of the description, read only when not read before. */
async function resolveHints(rows: PivotRow[], titleRoles: (title: string) => string[]): Promise<number> {
  // One answer per distinct title for the whole run (~690k titles across ~2M rows), shared with the aggregation.
  const hintOf = memo((title: string) => roleFromFunction(inferFunctionFromTitle(title)))
  const genericTitle = memo(isGenericTitle)
  const unread: PivotRow[] = []
  for (const r of rows) {
    if (titleRoles(r.title).length > 0) {
      r.roleHint = undefined
      continue
    }
    r.roleHint = hintOf(r.title)
    if (r.roleHint || !genericTitle(r.title)) continue
    if (r.descHint !== undefined) r.roleHint = r.descHint
    else unread.push(r)
  }
  for (let i = 0; i < unread.length; i += DESC_CHUNK) {
    const chunk = unread.slice(i, i + DESC_CHUNK)
    const descs = await prisma.$queryRaw<{ id: string; d: string | null }[]>`select id, left(description, 2000) as d from public."ExclusiveJobPosting" where id = any(${chunk.map((r) => r.id)})`
    const byId = new Map(descs.map((x) => [x.id, x.d]))
    for (const r of chunk) r.roleHint = r.descHint = roleFromDescription(byId.get(r.id))
  }
  return unread.length
}

/**
 * Rebuilds PivotMarketStat from the board: last night's rows (board-snapshots storage) carried forward on the jobs changed since, or the
 * whole board when there is no usable copy or it was last read whole a week ago (pivot-rows.ts). Aggregates in memory, then swaps the
 * table's contents in one transaction so members never see a half-built set.
 */
export async function rebuildPivotMarketStats(now = new Date(), onStage: (stage: string) => unknown = () => undefined): Promise<{ rowsRead: number; carried: boolean; changed?: number; rechecked?: number; descriptionsRead: number; statsWritten: number; ms: number }> {
  const started = Date.now()
  const carried = snapshotsDisabled()
    ? null
    : await carryRows(now).catch((error) => {
        console.error("Pivot market: carrying last night's rows forward failed, reading the whole board", error)
        return null
      })
  const rows = carried?.rows ?? (await readAllPivotRows(now))
  await onStage(carried ? `rows carried (${carried.changed} changed)` : `board read whole (${rows.length} rows)`)
  const titleRoles = memo(rolesForTitle)
  const descriptionsRead = await resolveHints(rows, titleRoles)

  // Internships are Higher Ed portal only: never part of a member's pivot paths. Stored all the same, so a change to the test applies to carried rows.
  const internKey = memo((key: string) => {
    const cut = key.indexOf('|')
    return isInternshipJob({ employmentType: key.slice(0, cut) || null, title: key.slice(cut + 1) })
  })
  const stats = aggregateMarketRows(rows.filter((r) => !internKey(`${r.employmentType ?? ''}|${r.title}`)) as MarketInputRow[], now, titleRoles)
  await onStage(`aggregated (${stats.length} stats)`)
  const computedAt = new Date()
  await prisma.$transaction(
    async (tx) => {
      await tx.pivotMarketStat.deleteMany({})
      for (let i = 0; i < stats.length; i += WRITE_CHUNK) {
        await tx.pivotMarketStat.createMany({ data: stats.slice(i, i + WRITE_CHUNK).map((s) => ({ ...s, computedAt })) })
      }
    },
    { timeout: 120_000 }
  )
  await onStage('stats written')
  if (!snapshotsDisabled()) {
    const at = now.getTime()
    const parts: (() => unknown)[] = []
    for (let i = 0; i < rows.length; i += SNAPSHOT_PART_ROWS) parts.push(() => encodePivotRows(rows.slice(i, i + SNAPSHOT_PART_ROWS)))
    await writeSnapshot('pivot-rows', `pivot-${at}`, at, parts, rows.length, { fullAt: carried?.fullAt ?? at })
  }
  return {
    rowsRead: carried ? carried.changed : rows.length,
    carried: !!carried,
    ...(carried ? { changed: carried.changed, rechecked: carried.rechecked } : {}),
    descriptionsRead,
    statsWritten: stats.length,
    ms: Date.now() - started,
  }
}
