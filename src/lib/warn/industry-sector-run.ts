import 'server-only'
import { prisma } from '@/lib/prisma'
import { COMPANY_INDUSTRY_SECTOR, noticeSector } from './industry-sector'

// Stores each layoff notice's NAICS sector once (./industry-sector.ts says how it is worked out), so the industry tracker reads a
// column instead of parsing text on every read. Runs in the daily industry-layoffs job (src/lib/workforce/industries-data.ts) and in
// scripts/warn/backfill-notice-sectors.ts, and a new filing gets it as it is filed (sync.ts placeNewNotice). Each pass reads notices not
// yet checked, and unplaced ones whose employer now has an industry we place, newest first: id, industry and the Company's
// industry, ~120 B a row, at most `limit` rows (1,000 by default: ~0.12 MB), then writes them back in one UPDATE per sector.
// Fail-soft: before prisma/manual/2026-12-21_warn-notice-sector.sql is applied the columns do not exist, and it returns zero.

export interface SectorPass { read: number; mapped: number; unmapped: number; done: boolean }

export async function mapNoticeSectors(opts: { limit?: number; since?: Date } = {}): Promise<SectorPass> {
  const limit = Math.min(Math.max(opts.limit ?? 1000, 1), 2000)
  const since = opts.since ?? new Date(Date.now() - 200 * 86_400_000)
  let rows: { id: string; industry: string | null; companyIndustry: string | null }[]
  try {
    rows = await prisma.$queryRaw<typeof rows>`
      SELECT w.id, w.industry, c.industry AS "companyIndustry"
      FROM "WarnNotice" w LEFT JOIN "Company" c ON c.id = w."companyId"
      WHERE (w."sectorCheckedAt" IS NULL
             -- Checked before its employer had an industry we place: look again once it has one (2026-12-21).
             OR (w."naicsSector" IS NULL AND c.industry = ANY(${Object.keys(COMPANY_INDUSTRY_SECTOR)})))
        AND COALESCE(w."noticeDate", w."effectiveDate", w."fetchedAt") >= ${since}
      ORDER BY COALESCE(w."noticeDate", w."effectiveDate", w."fetchedAt") DESC
      LIMIT ${limit}`
  } catch (e) {
    console.error('[industry-sector] read failed (is the SQL applied?)', e instanceof Error ? e.message : e)
    return { read: 0, mapped: 0, unmapped: 0, done: true }
  }
  if (!rows.length) return { read: 0, mapped: 0, unmapped: 0, done: true }

  const groups = new Map<string, string[]>()
  for (const r of rows) {
    const s = noticeSector({ industry: r.industry, companyIndustry: r.companyIndustry })
    const k = s ? `${s.sector}|${s.source}` : '|'
    groups.set(k, [...(groups.get(k) ?? []), r.id])
  }
  const now = new Date()
  let mapped = 0
  for (const [k, ids] of groups) {
    const [sector, source] = k.split('|')
    await prisma.warnNotice.updateMany({
      where: { id: { in: ids } },
      data: { naicsSector: sector || null, sectorSource: source || null, sectorCheckedAt: now },
    })
    if (sector) mapped += ids.length
  }
  return { read: rows.length, mapped, unmapped: rows.length - mapped, done: rows.length < limit }
}

