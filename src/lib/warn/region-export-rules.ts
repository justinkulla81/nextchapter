// Pure rules for the regional WARN export and the WARN webhooks: which notices are in a region, how a region is read from a
// form, and the row an export or a webhook carries. No database here; src/lib/warn/region-export.ts does the reads.

import { STATE_NAMES } from '@/lib/workforce/places'
import { rowsToCsv } from '@/lib/admin/csv-export'

export interface RegionArea {
  /** Two-letter state code, upper case. */
  state: string
  /** County keys (countyKey): empty means the whole state. */
  counties: string[]
}

export const EXPORT_MAX_ROWS = 5_000
export const EXPORT_DEFAULT_DAYS = 90
export const EXPORT_MAX_DAYS = 3 * 365
const MAX_STATES = 10
const MAX_COUNTIES = 100
const DAY_MS = 86_400_000

/** "Jefferson County" / "jefferson" / "St. Louis" → "jefferson" / "stlouis": one form for comparing county names. */
export function countyKey(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/\b(county|parish|borough|census area|municipality)\b/g, '')
    .replace(/[^a-z0-9]+/g, '')
}

/** The counties a notice's county field names: some filings list several ("Jefferson, Oldham"). */
export function noticeCountyKeys(county: string | null | undefined): string[] {
  if (!county) return []
  return county.split(/[,;/&]|\band\b/i).map(countyKey).filter(Boolean)
}

/** Whether a notice is in the region: its state is one of the areas, and the area is the whole state or names its county. */
export function noticeInRegion(n: { state: string | null; county: string | null }, areas: RegionArea[]): boolean {
  if (!n.state) return false
  const st = n.state.toUpperCase()
  const area = areas.find((a) => a.state === st)
  if (!area) return false
  if (!area.counties.length) return true
  const keys = noticeCountyKeys(n.county)
  return keys.some((k) => area.counties.includes(k))
}

export type RegionParse = { ok: true; areas: RegionArea[] } | { ok: false; error: string }

const splitList = (s: string | null | undefined) => (s ?? '').split(/[,\n]/).map((x) => x.trim()).filter(Boolean)

/**
 * Reads a region from the form: states ("KY, IN") and optional counties ("Jefferson, Oldham", or "IN:Clark" for one state).
 * With `allowed` (the organization's own region), the result stays inside it: states outside it are refused, no states means
 * the whole region, and no counties means the region's own counties for each state. A counties filter drops a state where
 * none of the counties apply. Without `allowed` (a NextChapter admin), no counties means the whole state.
 */
export function parseRegionInput(statesRaw: string | null | undefined, countiesRaw: string | null | undefined, allowed: RegionArea[] | null): RegionParse {
  let states = [...new Set(splitList(statesRaw).map((s) => s.toUpperCase()))]
  const bad = states.filter((s) => !STATE_NAMES[s])
  if (bad.length) return { ok: false, error: `Not a state code: ${bad.join(', ')}. Use two letters, like KY.` }
  if (!states.length) {
    if (!allowed?.length) return { ok: false, error: 'Enter at least one state, like KY.' }
    states = allowed.map((a) => a.state)
  }
  if (states.length > MAX_STATES) return { ok: false, error: `Pick ${MAX_STATES} states or fewer.` }
  if (allowed) {
    const outside = states.filter((s) => !allowed.some((a) => a.state === s))
    if (outside.length) return { ok: false, error: `${outside.join(', ')} is outside your region (${allowed.map((a) => a.state).join(', ')}).` }
  }

  const tokens = splitList(countiesRaw).map((t) => {
    const m = /^([A-Za-z]{2})\s*:\s*(.+)$/.exec(t)
    return m ? { state: m[1].toUpperCase(), key: countyKey(m[2]) } : { state: null, key: countyKey(t) }
  }).filter((t) => t.key)
  if (tokens.length > MAX_COUNTIES) return { ok: false, error: `Pick ${MAX_COUNTIES} counties or fewer.` }

  const areas: RegionArea[] = []
  for (const st of states) {
    const asked = [...new Set(tokens.filter((t) => !t.state || t.state === st).map((t) => t.key))]
    const regionCounties = allowed?.find((a) => a.state === st)?.counties.map(countyKey) ?? []
    if (!tokens.length) {
      areas.push({ state: st, counties: regionCounties })
      continue
    }
    const counties = regionCounties.length ? asked.filter((k) => regionCounties.includes(k)) : asked
    if (counties.length) areas.push({ state: st, counties })
  }
  if (!areas.length) return { ok: false, error: allowed ? 'None of those counties are in your region.' : 'None of those counties go with the states you picked.' }
  return { ok: true, areas }
}

/** The organization's region (InstitutionProfile.region via regionAreas) as RegionAreas with county keys. */
export function regionFromProfileAreas(areas: { state: string; counties: string[] }[]): RegionArea[] {
  return areas.map((a) => ({ state: a.state.toUpperCase(), counties: [...new Set(a.counties.map(countyKey).filter(Boolean))] }))
}

export type DateRange = { from: Date; to: Date }

/** From and to as YYYY-MM-DD; default the last 90 days. To is inclusive (the end of that day). */
export function parseDateRange(fromRaw: string | null | undefined, toRaw: string | null | undefined, now = new Date()): { ok: true; range: DateRange } | { ok: false; error: string } {
  const day = (s: string) => (/^\d{4}-\d{2}-\d{2}$/.test(s) ? new Date(`${s}T00:00:00Z`) : null)
  const to = toRaw ? day(toRaw) : null
  const from = fromRaw ? day(fromRaw) : null
  if ((toRaw && !to) || (fromRaw && !from) || (to && isNaN(to.getTime())) || (from && isNaN(from.getTime()))) return { ok: false, error: 'Dates must look like 2026-09-01.' }
  const end = to ? new Date(to.getTime() + DAY_MS - 1) : now
  const start = from ?? new Date(end.getTime() - EXPORT_DEFAULT_DAYS * DAY_MS)
  if (start > end) return { ok: false, error: 'The start date is after the end date.' }
  if (end.getTime() - start.getTime() > EXPORT_MAX_DAYS * DAY_MS) return { ok: false, error: 'Pick a range of three years or less.' }
  return { ok: true, range: { from: start, to: end } }
}

/** A notice as the export and the webhook carry it. */
export interface WarnExportRow {
  id: string
  employer: string
  company_name: string | null
  state: string | null
  county: string | null
  city_or_address: string | null
  notice_date: string | null
  effective_date: string | null
  employees: number | null
  layoff_type: string | null
  work_collar: string | null
  industry: string | null
  source_url: string | null
  nextchapter_url: string | null
}

export const EXPORT_COLUMNS: (keyof WarnExportRow)[] = ['id', 'employer', 'company_name', 'state', 'county', 'city_or_address', 'notice_date', 'effective_date', 'employees', 'layoff_type', 'work_collar', 'industry', 'source_url', 'nextchapter_url']

export interface NoticeForExport {
  id: string
  employer: string
  companyName: string | null
  state: string | null
  county: string | null
  address: string | null
  noticeDate: Date | null
  effectiveDate: Date | null
  employees: number | null
  layoffType: string | null
  workCollar: string | null
  industry: string | null
  sourceUrl: string | null
  /** The public NextChapter page for the employer's layoffs, when the notice is on one (see layoffPageListed). */
  pageUrl: string | null
}

const isoDay = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null)

/** Same rule as the public layoff pages (loadPublicNotices): a state WARN filing that is not a layoffs.fyi copy. */
export function layoffPageListed(n: { source: string; state: string | null; sourceUrl: string | null }): boolean {
  return n.source === 'WARN_FILING' && !!n.state && !/layoffs\.fyi/i.test(n.sourceUrl ?? '')
}

export function toExportRow(n: NoticeForExport): WarnExportRow {
  return {
    id: n.id,
    employer: n.employer,
    company_name: n.companyName,
    state: n.state,
    county: n.county,
    city_or_address: n.address,
    notice_date: isoDay(n.noticeDate),
    effective_date: isoDay(n.effectiveDate),
    employees: n.employees,
    layoff_type: n.layoffType,
    work_collar: n.workCollar,
    industry: n.industry,
    source_url: n.sourceUrl && /^https?:\/\//i.test(n.sourceUrl) ? n.sourceUrl : null,
    nextchapter_url: n.pageUrl,
  }
}

/** CSV with a header row even when empty (rowsToCsv escapes quotes and neutralizes spreadsheet formulas). */
export function exportCsv(rows: WarnExportRow[]): string {
  if (!rows.length) return EXPORT_COLUMNS.join(',')
  return rowsToCsv(rows.map((r) => Object.fromEntries(EXPORT_COLUMNS.map((c) => [c, r[c]]))))
}

/** "KY (Jefferson, Oldham); IN" for file names, logs and the screen. */
export function describeRegion(areas: RegionArea[]): string {
  return areas.map((a) => (a.counties.length ? `${a.state} (${a.counties.join(', ')})` : a.state)).join('; ')
}
