// The region board's rules, pure: which county a job's town is in, which of the region's industries it belongs to, the filters a
// visitor can set, and the counts beside each choice. The server reads one narrow snapshot of the region's jobs
// (region-board-server.ts) and every filter is answered from it in memory, so no filter is a database query.

import placeCounty from '@/lib/workforce/data/place-county.json'
import { placeKeys } from '@/lib/workforce/places'
import { bucketFromIndustryText } from '@/lib/seo/topics'
import type { RegionConfig } from './regions'

const PLACES = placeCounty as Record<string, string>

/** The region county (FIPS) a job's town is in, or null when the town is outside the region or unknown. */
export function regionCountyOf(region: RegionConfig, state: string | null, city: string | null): string | null {
  if (!state || !city) return null
  const st = state.toUpperCase()
  if (!region.states.includes(st)) return null
  const fipsSet = new Set(region.counties.map((c) => c.fips))
  for (const k of placeKeys(city)) {
    const f = PLACES[`${st}|${k}`]
    if (f && fipsSet.has(f)) return f
  }
  return null
}

/** The region industry slug for a job's industry (bucket name or crawler code), or null when it has none or none maps. */
export function regionIndustryOf(region: RegionConfig, rawIndustry: string | null): string | null {
  const bucket = bucketFromIndustryText(rawIndustry)
  if (!bucket) return null
  return region.industries.find((i) => i.buckets.includes(bucket))?.slug ?? null
}

const INTERN_TITLE = /\b(intern|interns|internships?|co-?op|student trainee)\b/i
/** An internship or co-op: by employment type, or by title when the type is not set. */
export function isInternship(title: string, employmentType: string | null): boolean {
  if (employmentType && ['internship', 'co_op', 'coop'].includes(employmentType)) return true
  return INTERN_TITLE.test(title)
}

/** One job in the region's snapshot: narrow, no posting text. `at` is an ISO date (posted, else first listed). */
export interface RegionJob {
  id: string
  title: string
  company: string
  city: string
  state: string
  county: string
  industry: string | null
  intern: boolean
  ai: boolean
  at: string
  pay: string | null
}

export type BoardKind = 'all' | 'internships' | 'ai'
export const BOARD_KINDS: { kind: BoardKind; label: string }[] = [
  { kind: 'all', label: 'All jobs' },
  { kind: 'internships', label: 'Internships' },
  { kind: 'ai', label: 'AI-skill jobs' },
]

export interface BoardFilter {
  county: string | null
  industry: string | null
  kind: BoardKind
  page: number
}

export const BOARD_PAGE_SIZE = 25
export const EMBED_PAGE_SIZE = 10
/** Pages a visitor can walk; past this the board says to narrow the filters (keeps crawlers from walking thousands of pages). */
export const BOARD_MAX_PAGES = 20

/** The filter a URL asks for, made safe: unknown counties, industries and kinds are dropped. */
export function parseBoardFilter(region: RegionConfig, sp: Record<string, string | string[] | undefined>): BoardFilter {
  const one = (k: string) => {
    const v = sp[k]
    return (Array.isArray(v) ? v[0] : v)?.trim() ?? ''
  }
  const county = region.counties.find((c) => c.fips === one('county'))?.fips ?? null
  const industry = region.industries.find((i) => i.slug === one('industry'))?.slug ?? null
  const k = one('kind')
  const kind: BoardKind = k === 'internships' || k === 'ai' ? k : 'all'
  const n = Number.parseInt(one('page'), 10)
  const page = Number.isFinite(n) && n >= 1 ? Math.min(n, BOARD_MAX_PAGES) : 1
  return { county, industry, kind, page }
}

/** True when the URL sets any filter (such pages are kept out of search; the bare board is the one indexed). */
export const isFiltered = (f: BoardFilter) => !!f.county || !!f.industry || f.kind !== 'all' || f.page > 1

/** The query string for a filter, with the defaults left out so the bare board has one address. */
export function boardQuery(f: Partial<BoardFilter>): string {
  const q = new URLSearchParams()
  if (f.county) q.set('county', f.county)
  if (f.industry) q.set('industry', f.industry)
  if (f.kind && f.kind !== 'all') q.set('kind', f.kind)
  if (f.page && f.page > 1) q.set('page', String(f.page))
  const s = q.toString()
  return s ? `?${s}` : ''
}

const matchKind = (j: RegionJob, kind: BoardKind) => (kind === 'internships' ? j.intern : kind === 'ai' ? j.ai : !j.intern)

/**
 * The jobs a filter keeps, newest first (the snapshot is already in that order). "All jobs" leaves internships out, like the rest
 * of the public board; the Internships choice shows only them.
 */
export function filterRegionJobs(jobs: RegionJob[], f: Omit<BoardFilter, 'page'>): RegionJob[] {
  return jobs.filter((j) => (!f.county || j.county === f.county) && (!f.industry || j.industry === f.industry) && matchKind(j, f.kind))
}

export interface BoardFacets {
  /** Jobs in each county with the other filters applied. */
  counties: Record<string, number>
  industries: Record<string, number>
  kinds: Record<BoardKind, number>
}

/** The count beside every choice: each one with the visitor's other choices kept, so a count is what clicking it shows. */
export function boardFacets(jobs: RegionJob[], f: Omit<BoardFilter, 'page'>): BoardFacets {
  const counties: Record<string, number> = {}
  const industries: Record<string, number> = {}
  const kinds: Record<BoardKind, number> = { all: 0, internships: 0, ai: 0 }
  for (const j of jobs) {
    const inCounty = !f.county || j.county === f.county
    const inIndustry = !f.industry || j.industry === f.industry
    if (inIndustry && matchKind(j, f.kind)) counties[j.county] = (counties[j.county] ?? 0) + 1
    if (inCounty && matchKind(j, f.kind) && j.industry) industries[j.industry] = (industries[j.industry] ?? 0) + 1
    if (inCounty && inIndustry) for (const k of ['all', 'internships', 'ai'] as const) if (matchKind(j, k)) kinds[k]++
  }
  return { counties, industries, kinds }
}

/** One page of a filtered list. */
export function boardPage<T>(rows: T[], page: number, size: number): { rows: T[]; pages: number } {
  const pages = Math.min(BOARD_MAX_PAGES, Math.max(1, Math.ceil(rows.length / size)))
  const p = Math.min(Math.max(1, page), pages)
  return { rows: rows.slice((p - 1) * size, p * size), pages }
}

/** "$80k–$110k", "From $25/hr": a short pay label, or null. */
export function payLabel(min: number | null, max: number | null, period: string | null): string | null {
  if (!min && !max) return null
  const hourly = period === 'hour'
  const f = (n: number) => (hourly ? `$${Math.round(n)}/hr` : `$${Math.round(n / 1000)}k`)
  if (min && max && min !== max) return hourly ? `$${Math.round(min)}–${f(max)}` : `${f(min)}–${f(max)}`
  if (min) return `From ${f(min)}`
  return `Up to ${f(max!)}`
}
