import 'server-only'
import { prisma } from '@/lib/prisma'
import { SITE_URL } from '@/lib/seo/facts'
import { readProfile, regionAreas } from '@/lib/higher-ed/profile'
import { employerSlug } from './layoff-pages'
import { captureServerEvent } from '@/lib/posthog/server'
import { EXPORT_MAX_ROWS, exportCsv, layoffPageListed, noticeInRegion, parseDateRange, parseRegionInput, regionFromProfileAreas, toExportRow, type DateRange, type RegionArea, type WarnExportRow } from './region-export-rules'

// Regional WARN export (admin › Layoff notices and an organization's Layoff data page) and the rows the WARN webhooks send.
// Every read is bounded: the region's states, a date window, dismissed rows left out, narrow columns, at most 5,000 rows.
// A row here is ~400 bytes, so the largest export reads ~2 MB.

export const NOTICE_EXPORT_SELECT = {
  id: true, employer: true, state: true, county: true, address: true, noticeDate: true, effectiveDate: true, employees: true,
  layoffType: true, workCollar: true, industry: true, sourceUrl: true, source: true, companyMatchStatus: true, company: { select: { name: true } },
} as const

type SelectedNotice = {
  id: string; employer: string; state: string | null; county: string | null; address: string | null; noticeDate: Date | null; effectiveDate: Date | null
  employees: number | null; layoffType: string | null; workCollar: string | null; industry: string | null; sourceUrl: string | null; source: string
  companyMatchStatus: string; company: { name: string } | null
}

export function exportRowOf(n: SelectedNotice): WarnExportRow {
  const companyName = n.companyMatchStatus === 'MATCHED' ? n.company?.name ?? null : null
  const pageUrl = layoffPageListed(n) ? `${SITE_URL}/layoffs/company/${employerSlug(n.employer, companyName)}` : null
  return toExportRow({ ...n, companyName, pageUrl })
}

/** The organization's region from its profile (Admin › region, the same one Rapid response uses). Empty when none is set. */
export async function orgRegion(institutionId: string): Promise<RegionArea[]> {
  const inst = await prisma.institution.findUnique({ where: { id: institutionId }, select: { profile: true } })
  return regionFromProfileAreas(regionAreas(readProfile(inst?.profile).region))
}

/**
 * Notices filed in the region in the window (by notice date, or effective date when a filing has no notice date), newest
 * first. `truncated` is true when the cap cut the list.
 */
export async function regionNoticesForExport(areas: RegionArea[], range: DateRange): Promise<{ rows: WarnExportRow[]; truncated: boolean }> {
  if (!areas.length) return { rows: [], truncated: false }
  const found = await prisma.warnNotice.findMany({
    where: {
      state: { in: areas.map((a) => a.state) },
      dismissedAt: null,
      OR: [
        { noticeDate: { gte: range.from, lte: range.to } },
        { noticeDate: null, effectiveDate: { gte: range.from, lte: range.to } },
      ],
    },
    orderBy: [{ noticeDate: { sort: 'desc', nulls: 'last' } }, { id: 'asc' }],
    take: EXPORT_MAX_ROWS + 1,
    select: NOTICE_EXPORT_SELECT,
  })
  const inRegion = found.filter((n) => noticeInRegion(n, areas))
  return { rows: inRegion.slice(0, EXPORT_MAX_ROWS).map(exportRowOf), truncated: found.length > EXPORT_MAX_ROWS || inRegion.length > EXPORT_MAX_ROWS }
}

/** The download: CSV (header row even when empty) or JSON, with the row count in a header for the page's confirmation. */
export function exportResponse(args: { rows: WarnExportRow[]; truncated: boolean; format: 'csv' | 'json'; fileBase: string; areas: RegionArea[]; range: DateRange }): Response {
  const { rows, truncated, format, fileBase, areas, range } = args
  const common = { 'Cache-Control': 'no-store', 'X-Row-Count': String(rows.length), 'X-Truncated': truncated ? '1' : '0', 'Access-Control-Expose-Headers': 'X-Row-Count, X-Truncated' }
  if (format === 'json') {
    const body = {
      generatedAt: new Date().toISOString(),
      region: areas,
      from: range.from.toISOString().slice(0, 10),
      to: range.to.toISOString().slice(0, 10),
      count: rows.length,
      truncated,
      source: `${SITE_URL}/layoffs`,
      notices: rows,
    }
    return new Response(JSON.stringify(body, null, 2), {
      headers: { ...common, 'Content-Type': 'application/json; charset=utf-8', 'Content-Disposition': `attachment; filename="${fileBase}.json"` },
    })
  }
  return new Response(exportCsv(rows), {
    headers: { ...common, 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${fileBase}.csv"` },
  })
}

/**
 * One export request, for the admin route and the organization's route: read the form (states, counties, from, to, format),
 * keep it inside `allowed` when given, read the rows and answer with the file. Errors are a 400 with a sentence in `error`.
 */
export async function handleWarnExport(args: { params: URLSearchParams; allowed: RegionArea[] | null; distinctId: string; orgId: string; fileBase: string }): Promise<Response> {
  const { params, allowed, distinctId, orgId, fileBase } = args
  const format = params.get('format') === 'json' ? 'json' : 'csv'
  const region = parseRegionInput(params.get('states'), params.get('counties'), allowed)
  if (!region.ok) return Response.json({ error: region.error }, { status: 400 })
  const dates = parseDateRange(params.get('from'), params.get('to'))
  if (!dates.ok) return Response.json({ error: dates.error }, { status: 400 })
  const { rows, truncated } = await regionNoticesForExport(region.areas, dates.range)
  captureServerEvent(distinctId, 'warn_export_downloaded', {
    orgId, format, rows: rows.length, truncated,
    states: region.areas.map((a) => a.state), counties: region.areas.flatMap((a) => a.counties.map((c) => `${a.state}:${c}`)),
    from: dates.range.from.toISOString().slice(0, 10), to: dates.range.to.toISOString().slice(0, 10),
  })
  const stamp = new Date().toISOString().slice(0, 10)
  return exportResponse({ rows, truncated, format, fileBase: `${fileBase}-${region.areas.map((a) => a.state.toLowerCase()).join('-')}-${stamp}`, areas: region.areas, range: dates.range })
}
