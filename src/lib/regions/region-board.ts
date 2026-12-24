// The region board's rules, pure: which county a job's town is in, which of the region's industries it belongs to, the filters a
// visitor can set, and the counts beside each choice. The server reads one narrow snapshot of the region's jobs
// (region-board-server.ts) and every filter is answered from it in memory, so no filter is a database query.

import placeCounty from '@/lib/workforce/data/place-county.json'
import { placeKeys } from '@/lib/workforce/places'
import { bucketFromIndustryText } from '@/lib/seo/topics'
import type { RegionConfig } from './regions'
import { boardRoleLabel, isBoardRole, type BoardRole } from './board-roles'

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

/**
 * The industry an occupation's major group places a job in, for a job whose posting and employer name none. Only the groups that
 * belong to one industry: teachers (25) are education, clinicians (29) health care, lawyers (23) legal services, production (51)
 * manufacturing, transportation (53) logistics and trades (47) construction. Managers, analysts, sales and office work (11, 13, 15,
 * 41, 43) are in every industry, so they stay unclassified rather than guessed.
 */
const SOC_GROUP_BUCKET: Record<string, string> = {
  '25': 'Education & EdTech', '29': 'Healthcare & Hospital Systems', '31': 'Healthcare & Hospital Systems', '23': 'Legal Services',
  '51': 'Manufacturing & Industrial', '53': 'Transportation & Logistics', '47': 'Construction & Real Estate',
}
export const industryFromSoc = (soc: string | null | undefined): string | null => (soc && /^\d{2}/.test(soc) ? SOC_GROUP_BUCKET[soc.slice(0, 2)] ?? null : null)

/**
 * The region industry slug for a job's industry (bucket name or crawler code), else its employer's industry, else its occupation's
 * (industryFromSoc); null when none maps.
 */
export function regionIndustryOf(region: RegionConfig, rawIndustry: string | null, fallback?: { company?: string | null; soc?: string | null }): string | null {
  const bucket = bucketFromIndustryText(rawIndustry) ?? bucketFromIndustryText(fallback?.company) ?? industryFromSoc(fallback?.soc)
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
  /** Pay a year at the top of the stated range (hourly × 2,080), or null when no pay is stated. */
  payTop?: number | null
  /** The bottom of the stated range a year, for "pay after housing". */
  payLow?: number | null
  level?: BoardLevel | null
  work?: BoardWork
  /** Open to relocators: a relocation tag on the job, or its employer's pledge (relocation-network-server.ts). */
  reloc?: boolean
  /** One of the region organization's member employers. */
  member?: boolean
  /** Pinned by the region's organization (board-owner.ts), set when the board view is built. */
  pinned?: boolean
  /** The posting's six-digit occupation code ("15-1252"), when the posting has one: partner benefits count the board by occupation. */
  soc?: string
  /** The fit score's posting side (job-fit-bucket.ts), for "Best fit for me". Short, mostly null. */
  fit?: { loc?: string | null; tf?: string | null; tl?: string | null; trp?: string | null; tloc?: string | null; lv?: string | null }
  /** The role quick picks the title matches (board-roles.ts rolesOfTitle); left out when none. */
  roles?: BoardRole[]
}

export type BoardKind = 'all' | 'internships' | 'ai'
export const BOARD_KINDS: { kind: BoardKind; label: string }[] = [
  { kind: 'all', label: 'All jobs' },
  { kind: 'internships', label: 'Internships' },
  { kind: 'ai', label: 'AI-skill jobs' },
]

export type BoardLevel = 'entry' | 'mid' | 'senior' | 'exec'
export const BOARD_LEVELS: { key: BoardLevel; label: string }[] = [
  { key: 'entry', label: 'Entry and early career' },
  { key: 'mid', label: 'Mid' },
  { key: 'senior', label: 'Senior' },
  { key: 'exec', label: 'Executive' },
]
// The first bucket is entry and early career: the 0-2 year rung, internships and EARLY_IC, the crawler's rung for an unmarked
// professional title with two to five years' experience ("Data Engineer II", "Business Analyst", "RN", job-seniority.ts). Owner
// decision 2026-12-21: EARLY_IC moved to Mid earlier that day (#2151) left Louisville's Entry at ~220 jobs; it is back in the first
// bucket, labelled "Entry and early career" so the count says what it holds.
const RUNG_LEVEL: Record<string, BoardLevel> = {
  ENTRY_IC: 'entry', EARLY_IC: 'entry', INTERN: 'entry',
  MID_IC: 'mid',
  SENIOR_IC: 'senior', STAFF_IC: 'senior', PRINCIPAL: 'senior', MANAGER: 'senior', SR_MANAGER: 'senior', SENIOR_MANAGER: 'senior',
  DIRECTOR: 'exec', SR_DIRECTOR: 'exec', HEAD: 'exec', VP: 'exec', SVP: 'exec', EVP_SVP: 'exec', C_SUITE: 'exec', PARTNER: 'exec', SCHOOL_LEADER: 'exec',
}
/** The board's four levels from the crawler's seniority rung (ExclusiveJobPosting.level, or the title's rung). */
export const boardLevelOf = (rung: string | null | undefined): BoardLevel | null => (rung ? RUNG_LEVEL[rung] ?? null : null)

export type BoardWork = 'onsite' | 'hybrid' | 'remote'
export const BOARD_WORK: { key: BoardWork; label: string }[] = [
  { key: 'onsite', label: 'On-site' },
  { key: 'hybrid', label: 'Hybrid' },
  { key: 'remote', label: 'Remote' },
]
/** Remote or hybrid when the job says so (its arrangement, else its title or place); on-site otherwise, including jobs that do not say. */
export function boardWorkOf(arrangement: string | null, title: string, location: string | null): BoardWork {
  const a = (arrangement ?? '').toLowerCase()
  if (a === 'remote' || a === 'hybrid') return a
  if (a === 'onsite') return 'onsite'
  const text = `${title} ${location ?? ''}`.toLowerCase()
  if (/\bhybrid\b/.test(text)) return 'hybrid'
  if (/\bremote\b/.test(text)) return 'remote'
  return 'onsite'
}

export type BoardPosted = 'any' | '7' | '30'
export const BOARD_POSTED: { key: BoardPosted; label: string }[] = [
  { key: 'any', label: 'Any time' },
  { key: '30', label: 'Last 30 days' },
  { key: '7', label: 'Last 7 days' },
]

/** Minimum pay choices, a year (five or more: a dropdown). */
export const BOARD_MIN_PAY = [40_000, 60_000, 80_000, 100_000, 125_000] as const

/** The toggles: each keeps only the jobs that have it. */
export type BoardToggle = 'paid' | 'reloc' | 'member' | 'featured'
export const BOARD_TOGGLES: { key: BoardToggle; label: string }[] = [
  { key: 'paid', label: 'Pay stated' },
  { key: 'reloc', label: 'Open to relocators' },
  { key: 'member', label: 'Member employers' },
  { key: 'featured', label: 'Featured' },
]

export type BoardSort = 'new' | 'fit'

export interface BoardFilter {
  q: string
  county: string | null
  industry: string | null
  /** A role quick pick (board-roles.ts), read from the title. */
  role: BoardRole | null
  kind: BoardKind
  level: BoardLevel | null
  work: BoardWork | null
  posted: BoardPosted
  minPay: number | null
  paid: boolean
  reloc: boolean
  member: boolean
  featured: boolean
  sort: BoardSort
  /** "Compare pay to where you live": the visitor's Census metro (CBSA), for each card's pay in that place's prices. Not a filter. */
  from: string | null
  page: number
}

export const EMPTY_FILTER: BoardFilter = { q: '', county: null, industry: null, role: null, kind: 'all', level: null, work: null, posted: 'any', minPay: null, paid: false, reloc: false, member: false, featured: false, sort: 'new', from: null, page: 1 }

export const BOARD_PAGE_SIZE = 25
export const EMBED_PAGE_SIZE = 10
/**
 * The highest page number an address may ask for: every job in the snapshot is reachable (the snapshot holds at most 20,000 jobs, 800
 * pages of 25). A page costs the same read whatever its number (its own 25 rows), paged addresses are noindex and their links nofollow.
 */
export const BOARD_MAX_PAGES = 800
/** A choice (an industry, the Internships kind) with fewer jobs than this across the whole region is left out of the filters. */
export const BOARD_MIN_CHOICE = 25
/**
 * Industry slugs a region has retired, and the ones that took their jobs, so an old link or saved search still filters. A slug that
 * went to one industry opens it; one that was split keeps its own slug and filters to all of its parts together (its label shows on
 * the chip and in the dropdown). "advanced-manufacturing" (manufacturing with food, beverage and bourbon) was split on 2026-12-23
 * into One Louisville's target industries and Manufacturing (other).
 */
export const RETIRED_INDUSTRIES: Record<string, { label: string; into: string[] }> = {
  'advanced-manufacturing': { label: 'Manufacturing, including food, beverage and bourbon', into: ['automotive', 'aerospace-defense', 'food-beverage', 'manufacturing'] },
}
function industrySlug(region: RegionConfig, raw: string): string | null {
  if (region.industries.some((i) => i.slug === raw)) return raw
  const into = RETIRED_INDUSTRIES[raw]?.into.filter((s) => region.industries.some((i) => i.slug === s)) ?? []
  return into.length === 1 ? into[0] : into.length > 1 ? raw : null
}
/** Whether a job's industry is the one a filter asks for (a retired, split slug asks for all of its parts). */
export const industryMatches = (want: string, jobIndustry: string | null) => !!jobIndustry && (jobIndustry === want || !!RETIRED_INDUSTRIES[want]?.into.includes(jobIndustry))
/** An industry slug in words: the region's own label, else the retired slug's. */
export const industryLabel = (region: { industries: { slug: string; label: string }[] }, slug: string) =>
  region.industries.find((i) => i.slug === slug)?.label ?? RETIRED_INDUSTRIES[slug]?.label ?? slug
export const KEYWORD_MAX = 60

/** The filter a URL asks for, made safe: unknown values are dropped. */
export function parseBoardFilter(region: RegionConfig, sp: Record<string, string | string[] | undefined>): BoardFilter {
  const one = (k: string) => {
    const v = sp[k]
    return (Array.isArray(v) ? v[0] : v)?.trim() ?? ''
  }
  const county = region.counties.find((c) => c.fips === one('county'))?.fips ?? null
  const industry = industrySlug(region, one('industry'))
  const rl = one('role')
  const role = isBoardRole(rl) && region.rolePicks?.includes(rl) ? rl : null
  const k = one('kind')
  const kind: BoardKind = k === 'internships' || k === 'ai' ? k : 'all'
  const n = Number.parseInt(one('page'), 10)
  const page = Number.isFinite(n) && n >= 1 ? Math.min(n, BOARD_MAX_PAGES) : 1
  const lv = one('level')
  const wk = one('work')
  const ps = one('posted')
  const mp = Number.parseInt(one('minpay'), 10)
  return {
    q: one('q').replace(/\s+/g, ' ').slice(0, KEYWORD_MAX),
    county,
    industry,
    role,
    kind,
    level: BOARD_LEVELS.some((l) => l.key === lv) ? (lv as BoardLevel) : null,
    work: BOARD_WORK.some((w) => w.key === wk) ? (wk as BoardWork) : null,
    posted: ps === '7' || ps === '30' ? ps : 'any',
    minPay: (BOARD_MIN_PAY as readonly number[]).includes(mp) ? mp : null,
    paid: one('paid') === '1',
    reloc: one('reloc') === '1',
    member: one('member') === '1',
    featured: one('featured') === '1',
    sort: one('sort') === 'fit' ? 'fit' : 'new',
    from: /^\d{5}$/.test(one('from')) ? one('from') : null,
    page,
  }
}

/** True when the URL sets any filter (such pages are kept out of search; the bare board is the one indexed). */
export const isFiltered = (f: BoardFilter) => boardQuery({ ...f }) !== ''

/** The query string for a filter, with the defaults left out so the bare board has one address. Keys in a fixed order. */
export function boardQuery(f: Partial<BoardFilter>): string {
  const q = new URLSearchParams()
  if (f.q) q.set('q', f.q)
  if (f.county) q.set('county', f.county)
  if (f.industry) q.set('industry', f.industry)
  if (f.role) q.set('role', f.role)
  if (f.kind && f.kind !== 'all') q.set('kind', f.kind)
  if (f.level) q.set('level', f.level)
  if (f.work) q.set('work', f.work)
  if (f.posted && f.posted !== 'any') q.set('posted', f.posted)
  if (f.minPay) q.set('minpay', String(f.minPay))
  if (f.paid) q.set('paid', '1')
  if (f.reloc) q.set('reloc', '1')
  if (f.member) q.set('member', '1')
  if (f.featured) q.set('featured', '1')
  if (f.sort === 'fit') q.set('sort', 'fit')
  if (f.from) q.set('from', f.from)
  if (f.page && f.page > 1) q.set('page', String(f.page))
  const s = q.toString()
  return s ? `?${s}` : ''
}

/**
 * The filter as a saved search keeps it: every choice but the page, the sort and "posted within" (a weekly email already sends only
 * the jobs new since the last one). Stored in HomepageLead.searchQ ("q=nurse&county=21111&paid=1").
 */
export const savedSearchQuery = (f: BoardFilter) => boardQuery({ ...f, page: 1, sort: 'new', posted: 'any', from: null }).replace(/^\?/, '')

/** Whether a stored alert's searchQ is a saved search (a query string) rather than a bare keyword, as alerts before 2026-12-21 hold. */
export const isSavedSearch = (searchQ: string) => /^[a-z]+=/.test(searchQ)

/** A stored alert's filter: a saved search's choices, or a bare keyword with the alert's industry (alerts made before saved searches). */
export function alertFilter(region: RegionConfig, a: { searchQ: string; industry: string }): BoardFilter {
  if (isSavedSearch(a.searchQ)) return { ...parseBoardFilter(region, Object.fromEntries(new URLSearchParams(a.searchQ))), posted: 'any', page: 1, sort: 'new', from: null }
  return { ...EMPTY_FILTER, q: a.searchQ.replace(/\s+/g, ' ').trim().slice(0, KEYWORD_MAX), industry: a.industry ? industrySlug(region, a.industry) : null }
}

/** "Nurse · Jefferson · Pay stated", "All new jobs": a saved search in words, for its emails. */
export function savedSearchLabel(f: BoardFilter, region: { counties: { fips: string; name: string }[]; industries: { slug: string; label: string }[] }): string {
  const chips = activeChips({ ...f, posted: 'any' }, region).map((c) => (c.key === 'q' ? f.q : c.label))
  return chips.length ? chips.join(' · ') : 'All new jobs'
}

const DAY_MS = 86_400_000
const matchKind = (j: RegionJob, kind: BoardKind) => (kind === 'internships' ? j.intern : kind === 'ai' ? j.ai : !j.intern)

type Dim = 'q' | 'county' | 'industry' | 'role' | 'kind' | 'level' | 'work' | 'posted' | 'minPay' | BoardToggle
type FilterInput = Omit<BoardFilter, 'page' | 'sort' | 'from'>

/** Whether a job passes every filter except `skip` (the dimension whose own counts are being worked out). */
function passes(j: RegionJob, f: FilterInput, now: number, skip?: Dim): boolean {
  if (skip !== 'q' && f.q) {
    const hay = `${j.title} ${j.company}`.toLowerCase()
    if (!f.q.toLowerCase().split(' ').every((w) => hay.includes(w))) return false
  }
  if (skip !== 'county' && f.county && j.county !== f.county) return false
  if (skip !== 'industry' && f.industry && !industryMatches(f.industry, j.industry)) return false
  if (skip !== 'role' && f.role && !j.roles?.includes(f.role)) return false
  if (skip !== 'kind' && !matchKind(j, f.kind)) return false
  if (skip !== 'level' && f.level && j.level !== f.level) return false
  if (skip !== 'work' && f.work && (j.work ?? 'onsite') !== f.work) return false
  if (skip !== 'posted' && f.posted !== 'any' && now - +new Date(j.at) > Number(f.posted) * DAY_MS) return false
  if (skip !== 'minPay' && f.minPay && !((j.payTop ?? 0) >= f.minPay)) return false
  if (skip !== 'paid' && f.paid && !j.payTop) return false
  if (skip !== 'reloc' && f.reloc && !j.reloc) return false
  if (skip !== 'member' && f.member && !j.member) return false
  if (skip !== 'featured' && f.featured && !j.pinned) return false
  return true
}

/**
 * The jobs a filter keeps, in the order given (newest first, pinned jobs ahead). "All jobs" leaves internships out, like the rest of
 * the public board; the Internships choice shows only them.
 */
export function filterRegionJobs(jobs: RegionJob[], f: Partial<FilterInput>, now = Date.now()): RegionJob[] {
  const full = { ...EMPTY_FILTER, ...f }
  return jobs.filter((j) => passes(j, full, now))
}

export interface BoardFacets {
  /** Jobs in each county with the other filters applied. */
  counties: Record<string, number>
  industries: Record<string, number>
  /** Jobs each role quick pick shows, with the other filters kept. */
  roles: Partial<Record<BoardRole, number>>
  kinds: Record<BoardKind, number>
  levels: Record<BoardLevel, number>
  work: Record<BoardWork, number>
  posted: Record<BoardPosted, number>
  /** Jobs at or above each minimum pay. */
  minPay: Record<string, number>
  /** Jobs that state pay, with every other filter kept but the pay ones: "of the N jobs that state pay". */
  payStated: number
  toggles: Record<BoardToggle, number>
}

/** The count beside every choice: each one with the visitor's other choices kept, so a count is what clicking it shows. */
export function boardFacets(jobs: RegionJob[], f: Partial<FilterInput>, now = Date.now()): BoardFacets {
  const full = { ...EMPTY_FILTER, ...f }
  const out: BoardFacets = {
    counties: {}, industries: {}, roles: {}, kinds: { all: 0, internships: 0, ai: 0 }, levels: { entry: 0, mid: 0, senior: 0, exec: 0 },
    work: { onsite: 0, hybrid: 0, remote: 0 }, posted: { any: 0, '30': 0, '7': 0 }, minPay: {}, payStated: 0, toggles: { paid: 0, reloc: 0, member: 0, featured: 0 },
  }
  for (const j of jobs) {
    const age = now - +new Date(j.at)
    if (passes(j, full, now, 'county')) out.counties[j.county] = (out.counties[j.county] ?? 0) + 1
    if (j.industry && passes(j, full, now, 'industry')) out.industries[j.industry] = (out.industries[j.industry] ?? 0) + 1
    if (j.roles?.length && passes(j, full, now, 'role')) for (const r of j.roles) out.roles[r] = (out.roles[r] ?? 0) + 1
    if (passes(j, full, now, 'kind')) for (const k of ['all', 'internships', 'ai'] as const) if (matchKind(j, k)) out.kinds[k]++
    if (j.level && passes(j, full, now, 'level')) out.levels[j.level]++
    if (passes(j, full, now, 'work')) out.work[j.work ?? 'onsite']++
    if (passes(j, full, now, 'posted')) {
      out.posted.any++
      if (age <= 30 * DAY_MS) out.posted['30']++
      if (age <= 7 * DAY_MS) out.posted['7']++
    }
    if (j.payTop && passes(j, full, now, 'minPay')) {
      out.payStated++
      for (const m of BOARD_MIN_PAY) if (j.payTop >= m) out.minPay[m] = (out.minPay[m] ?? 0) + 1
    }
    if (j.payTop && passes(j, full, now, 'paid')) out.toggles.paid++
    if (j.reloc && passes(j, full, now, 'reloc')) out.toggles.reloc++
    if (j.member && passes(j, full, now, 'member')) out.toggles.member++
    if (j.pinned && passes(j, full, now, 'featured')) out.toggles.featured++
  }
  // A retired, split industry a visitor arrived on counts all of its parts.
  const retired = full.industry ? RETIRED_INDUSTRIES[full.industry] : undefined
  if (retired) out.industries[full.industry!] = retired.into.reduce((n, s) => n + (out.industries[s] ?? 0), 0)
  return out
}

/**
 * The choices the filters offer for this region: industries with at least BOARD_MIN_CHOICE jobs across the region, and the
 * Internships kind only when the region has that many internships (a choice that leads to a handful of jobs makes the board look
 * empty). Counted over the whole region, not the visitor's other filters, so a choice does not come and go as they click. The one
 * the visitor has chosen always stays. `unclassified`: jobs with no industry yet, for the methods note.
 */
export function boardChoices(
  jobs: RegionJob[],
  region: { industries: { slug: string; label: string }[] },
  f: Pick<BoardFilter, 'industry' | 'kind'>,
): { industries: { slug: string; label: string }[]; internships: boolean; unclassified: number } {
  const byIndustry = new Map<string, number>()
  let interns = 0
  let unclassified = 0
  for (const j of jobs) {
    if (j.intern) {
      interns++
      continue
    }
    if (j.industry) byIndustry.set(j.industry, (byIndustry.get(j.industry) ?? 0) + 1)
    else unclassified++
  }
  return {
    industries: [
      ...region.industries.filter((i) => i.slug === f.industry || (byIndustry.get(i.slug) ?? 0) >= BOARD_MIN_CHOICE),
      // A retired, split industry an old link chose stays offered (and on its chip) while it is the one chosen.
      ...(f.industry && RETIRED_INDUSTRIES[f.industry] ? [{ slug: f.industry, label: RETIRED_INDUSTRIES[f.industry].label }] : []),
    ],
    internships: f.kind === 'internships' || interns >= BOARD_MIN_CHOICE,
    unclassified,
  }
}

/** The methods note's line on industries: the jobs not classified yet, and the small industries left out of the list. */
export function industryNote(unclassified: number): string {
  const n = unclassified.toLocaleString('en-US')
  return `${unclassified > 0 ? `${n} ${unclassified === 1 ? 'job is' : 'jobs are'} not classified by industry yet; they show under All industries. ` : ''}Industries with fewer than ${BOARD_MIN_CHOICE} jobs are not listed.`
}

/** The page numbers a pager shows: the first, the last and two either side of the current one; null marks a gap ("…"). */
export function pagerPages(page: number, pages: number): (number | null)[] {
  const keep = new Set([1, pages, page - 2, page - 1, page, page + 1, page + 2].filter((p) => p >= 1 && p <= pages))
  const out: (number | null)[] = []
  let last = 0
  for (const p of [...keep].sort((a, b) => a - b)) {
    if (p - last > 1) out.push(null)
    out.push(p)
    last = p
  }
  return out
}

/** One active filter, for the removable chips: its label and the filter without it. */
export interface ActiveChip {
  key: string
  label: string
  without: Partial<BoardFilter>
}

const money = (n: number) => `$${Math.round(n / 1000)}k`

/** The active filters as chips, in the order the filters appear. */
export function activeChips(f: BoardFilter, region: { counties: { fips: string; name: string }[]; industries: { slug: string; label: string }[] }): ActiveChip[] {
  const out: ActiveChip[] = []
  if (f.q) out.push({ key: 'q', label: `“${f.q}”`, without: { q: '' } })
  if (f.kind !== 'all') out.push({ key: 'kind', label: BOARD_KINDS.find((k) => k.kind === f.kind)!.label, without: { kind: 'all' } })
  if (f.county) out.push({ key: 'county', label: region.counties.find((c) => c.fips === f.county)?.name ?? f.county, without: { county: null } })
  if (f.industry) out.push({ key: 'industry', label: industryLabel(region, f.industry), without: { industry: null } })
  if (f.role) out.push({ key: 'role', label: boardRoleLabel(f.role), without: { role: null } })
  if (f.level) out.push({ key: 'level', label: f.level === 'entry' ? 'Entry and early career' : `${BOARD_LEVELS.find((l) => l.key === f.level)!.label} level`, without: { level: null } })
  if (f.work) out.push({ key: 'work', label: BOARD_WORK.find((w) => w.key === f.work)!.label, without: { work: null } })
  if (f.posted !== 'any') out.push({ key: 'posted', label: BOARD_POSTED.find((p) => p.key === f.posted)!.label, without: { posted: 'any' } })
  if (f.minPay) out.push({ key: 'minPay', label: `${money(f.minPay)}+ a year`, without: { minPay: null } })
  for (const t of BOARD_TOGGLES) if (f[t.key]) out.push({ key: t.key, label: t.label, without: { [t.key]: false } })
  return out
}

/** The filter names a PostHog event carries: which choices are set, no free text beyond the keyword's length. */
export function filterSummary(f: BoardFilter): Record<string, string | number | boolean | null> {
  return { q: f.q ? f.q.length : null, county: f.county, industry: f.industry, role: f.role, kind: f.kind, level: f.level, work: f.work, posted: f.posted, minPay: f.minPay, paid: f.paid, reloc: f.reloc, member: f.member, featured: f.featured, sort: f.sort, from: f.from }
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

/** Pay a year: hourly × 2,080, monthly × 12, weekly × 52; anything else as given. Null for no figure. */
export function annualPay(n: number | null, period: string | null): number | null {
  if (!n || !(n > 0)) return null
  if (period === 'hour') return Math.round(n * 2080)
  if (period === 'month') return Math.round(n * 12)
  if (period === 'week') return Math.round(n * 52)
  // A bare figure under 1,000 is an hourly rate (the same rule as payPeriodOf).
  return n < 1000 ? Math.round(n * 2080) : Math.round(n)
}

/**
 * "Compare pay to where you live": the job's yearly pay as the same buying power where the visitor lives now, given `toHome`
 * (area-costs.ts valueInHomeDollars: the two places' BEA price parities, housing included). "Like $72k–$88k in Chicago". Null
 * without a stated pay or the parities.
 */
export function payCompareLabel(low: number | null | undefined, top: number | null | undefined, toHome: (n: number) => number | null, homeName: string): string | null {
  const k = (n: number | null | undefined) => {
    const v = n ? toHome(n) : null
    return v ? Math.round(v / 1000) : null
  }
  const lo = k(low)
  const hi = k(top)
  if (!lo && !hi) return null
  const range = lo && hi && lo !== hi ? `$${lo}k–$${hi}k` : `$${hi ?? lo}k`
  return `Like ${range} in ${homeName}`
}

/** "Chicago" from "Chicago-Naperville-Elgin, IL-IN-WI": the metro's first city, for a short label. */
export const metroTownName = (name: string) => name.split(/[-,]/)[0].trim()

/** "Best fit for me": the fit buckets in order, and the words a card shows (the job card's verdicts, job-card.ts). */
export type BoardFit = 'strong' | 'good' | 'stretch' | 'below_level' | 'overqualified'
const FIT_RANK: Record<BoardFit, number> = { strong: 0, good: 1, stretch: 2, below_level: 3, overqualified: 4 }
export const FIT_WORDS: Partial<Record<BoardFit, string>> = { strong: 'Strong fit', good: 'Good fit', stretch: 'Worth a look' }

/** The jobs strongest fit first; within a bucket the board's own order holds (pinned, then newest). Never changes the rows. */
export function sortByFit<T>(jobs: T[], fitOf: (j: T) => BoardFit): { job: T; fit: BoardFit }[] {
  return jobs.map((job, i) => ({ job, fit: fitOf(job), i })).sort((a, b) => FIT_RANK[a.fit] - FIT_RANK[b.fit] || a.i - b.i).map(({ job, fit }) => ({ job, fit }))
}
