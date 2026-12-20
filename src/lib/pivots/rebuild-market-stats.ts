import 'server-only'
import { isInternshipJob } from '@/lib/jobs/work-type'
import { isGenericTitle, roleFromDescription, roleFromFunction } from './pivot-map'
import { inferFunctionFromTitle } from '@/lib/jobs/infer-job-function'
import { rolesForTitle } from './market-stats'
import { prisma } from '@/lib/prisma'
import type { Prisma } from '@prisma/client'
import { aggregateMarketRows, memo, type MarketInputRow } from './market-stats'

const PAGE_SIZE = 5_000
const WRITE_CHUNK = 2_000
/** Archived jobs older than this can't fall in any trend window. */
const HISTORY_DAYS = 180

/**
 * Rebuilds PivotMarketStat from the board. Reads in id-ordered pages (narrow
 * columns only, from BoardLightRow), aggregates in memory, then swaps the
 * table's contents in one transaction so members never see a half-built set.
 */
const LIVE_SELECT = {
  id: true, title: true, companyName: true, location: true, level: true, sourceCategory: true, sourceCount: true,
  postedAt: true, createdAt: true, salaryMin: true, salaryMax: true, archivedAt: true, employmentType: true,
} as const
// Archived jobs only feed the trend windows (by posted date): no employer, source or pay. They are ~1.4M of the ~2M rows read.
const ARCHIVED_SELECT = { id: true, title: true, location: true, level: true, postedAt: true, createdAt: true, archivedAt: true, employmentType: true } as const

type LightRow = Partial<MarketInputRow> & Pick<MarketInputRow, 'id' | 'title' | 'location' | 'level' | 'postedAt' | 'createdAt' | 'archivedAt'> & { employmentType: string | null }

/** One filtered set of BoardLightRow in id-ordered pages, internships dropped (they are Higher Ed portal only). */
async function readPages(where: Prisma.BoardLightRowWhereInput, select: typeof LIVE_SELECT | typeof ARCHIVED_SELECT, isIntern: (r: LightRow) => boolean) {
  const out: MarketInputRow[] = []
  let cursor: string | undefined
  for (;;) {
    const page = (await prisma.boardLightRow.findMany({
      where, select, orderBy: { id: 'asc' }, take: PAGE_SIZE, ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
    })) as LightRow[]
    for (const r of page) {
      if (isIntern(r)) continue
      out.push({
        id: r.id, title: r.title, companyName: r.companyName ?? null, location: r.location, level: r.level,
        sourceCategory: r.sourceCategory ?? null, sourceCount: r.sourceCount ?? null, postedAt: r.postedAt, createdAt: r.createdAt,
        salaryMin: r.salaryMin ?? null, salaryMax: r.salaryMax ?? null, archivedAt: r.archivedAt,
      })
    }
    if (page.length < PAGE_SIZE) break
    cursor = page[page.length - 1].id
  }
  return out
}

/**
 * Rebuilds PivotMarketStat from the board. Reads in id-ordered pages (narrow
 * columns only, from BoardLightRow), aggregates in memory, then swaps the
 * table's contents in one transaction so members never see a half-built set.
 */
export async function rebuildPivotMarketStats(now = new Date()): Promise<{ rowsRead: number; statsWritten: number; ms: number }> {
  const started = Date.now()
  const since = new Date(now.getTime() - HISTORY_DAYS * 86_400_000)
  const internKey = memo((key: string) => {
    const cut = key.indexOf('|')
    return isInternshipJob({ employmentType: key.slice(0, cut) || null, title: key.slice(cut + 1) })
  })
  const isIntern = (r: LightRow) => internKey(`${r.employmentType ?? ''}|${r.title}`)
  const base = { status: 'approved', institutionScopeId: null, distribution: { not: 'EXCLUDED' } } as const
  const [live, archived] = await Promise.all([
    readPages({ ...base, archivedAt: null, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] }, LIVE_SELECT, isIntern),
    readPages({ ...base, archivedAt: { gte: since } }, ARCHIVED_SELECT, isIntern),
  ])
  const rows = live.concat(archived)

  // Generic titles ("Director", "Manager"): read the start of the description
  // to place them (about a quarter of the board).
  // Titles no role pattern matches: the board's function classifier first, then
  // (bare "Director"/"Manager") the description.
  // One answer per distinct title for the whole run, shared with the aggregation below.
  const titleRoles = memo(rolesForTitle)
  const hintOf = memo((title: string) => roleFromFunction(inferFunctionFromTitle(title)))
  const genericTitle = memo(isGenericTitle)
  for (const r of rows) if (titleRoles(r.title).length === 0) r.roleHint = hintOf(r.title)
  const generic = rows.filter((r) => !r.roleHint && genericTitle(r.title) && titleRoles(r.title).length === 0)
  for (let i = 0; i < generic.length; i += 1000) {
    const ids = generic.slice(i, i + 1000).map((r) => r.id)
    const descs = await prisma.$queryRaw<{ id: string; d: string | null }[]>`select id, left(description, 2000) as d from public."ExclusiveJobPosting" where id = any(${ids})`
    const byId = new Map(descs.map((x) => [x.id, x.d]))
    for (const r of generic.slice(i, i + 1000)) r.roleHint = roleFromDescription(byId.get(r.id))
  }

  const stats = aggregateMarketRows(rows, now, titleRoles)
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
  return { rowsRead: rows.length, statsWritten: stats.length, ms: Date.now() - started }
}
