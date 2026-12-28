// Industry tracking and layoff recruiting (One Louisville, 2026-12-21): the region's biggest industries, layoffs nationwide in the
// industries an organization tracks, the region's open jobs those workers fit, and the kit the organization runs itself (a public
// landing page, a campaign link, ad targeting text, a note to the area's workforce board, a social post). We contact no one.
// Pure and client-safe: the shapes the stored figures carry and everything worked out from them. The reads are in
// ./industries-data.ts.

import staffing from './data/industry-staffing.json'
import { occupationTitle } from '@/lib/demo/louisville-talent'
import { INDUSTRY_SECTORS, isSectorCode, sectorLabel, sectorSlug, type SectorCode } from '@/lib/warn/industry-sector'

export { INDUSTRY_SECTORS, sectorLabel, sectorSlug }

export const MAX_TRACKED_INDUSTRIES = 6
/** A new layoff in a tracked industry becomes a to-do at this many workers, unless the organization sets its own. */
export const DEFAULT_LAYOFF_MIN = 100
export const LAYOFF_MIN_CHOICES = [50, 100, 250, 500] as const
/** How far back a layoff still counts as new for the to-do list. */
export const TODO_DAYS = 14

const DAY = 86_400_000
const n0 = (n: number) => Math.round(n).toLocaleString('en-US')

// ── The region's industries (BoardFigure 'region-industries:<cbsa>') ─────

export interface RegionIndustry {
  code: SectorCode
  label: string
  /** Private-sector jobs in the region, and the share of all its private-sector jobs. */
  jobs: number
  share: number
  /** The same sector's share of private-sector jobs nationwide, and the location quotient (share / usShare). */
  usShare: number
  lq: number
}

export interface RegionIndustries {
  builtAt: string
  cbsa: string
  name: string
  /** "2026 Q2" for a quarter, "2025 annual" for the bundled annual figures. */
  period: string
  source: string
  /** Counties whose sector figures BLS withholds are left out of that sector: the count, so the page can say so. */
  counties: number
  sectors: RegionIndustry[]
}

export interface IndustrySuggestion { code: SectorCode; label: string; reason: string; jobs: number; lq: number }

/** "2.1× the US share of jobs" when the region is clearly more concentrated than the country, else its share of jobs. */
export function industryReason(s: Pick<RegionIndustry, 'jobs' | 'share' | 'lq'>): string {
  if (s.lq >= 1.15) return `${s.lq.toFixed(1)}× the US share of jobs · ${n0(s.jobs)} jobs`
  return `${Math.round(s.share * 100)}% of the region’s private-sector jobs · ${n0(s.jobs)} jobs`
}

/**
 * The industries to suggest, best first: big employers in the region, weighted up where the region holds more of them than the
 * country does. A sector under 2% of the region's jobs is not suggested, however concentrated.
 */
export function suggestIndustries(fig: RegionIndustries | null, n = MAX_TRACKED_INDUSTRIES): IndustrySuggestion[] {
  if (!fig) return []
  return fig.sectors
    .filter((s) => s.share >= 0.02)
    .map((s) => ({ s, score: s.share * Math.min(Math.max(s.lq, 0.5), 2.5) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, n)
    .map(({ s }) => ({ code: s.code, label: s.label, reason: industryReason(s), jobs: s.jobs, lq: s.lq }))
}

/** The picker's choices: the suggested industries with why, then every other sector with its share of the region's jobs. */
export function industryChoices(fig: RegionIndustries | null): { suggested: { code: string; label: string; reason: string | null }[]; others: { code: string; label: string; reason: string | null }[] } {
  const suggested = suggestIndustries(fig).map((s) => ({ code: s.code, label: s.label, reason: s.reason }))
  const picked = new Set(suggested.map((s) => s.code))
  const inRegion = new Map((fig?.sectors ?? []).map((s) => [s.code, s]))
  const others = INDUSTRY_SECTORS.filter((s) => !picked.has(s.code)).map((s) => {
    const r = inRegion.get(s.code)
    return { code: s.code, label: s.label, reason: r ? `${(r.share * 100).toFixed(r.share < 0.1 ? 1 : 0)}% of the region’s private-sector jobs` : null }
  })
  return { suggested, others }
}

/** Region and national jobs by sector to the figure's rows: shares and location quotients, largest first. */
export function regionSectors(region: Map<string, number>, us: Map<string, number>): RegionIndustry[] {
  const all = [...region.values()].reduce((a, b) => a + b, 0)
  const usAll = [...us.values()].reduce((a, b) => a + b, 0)
  if (all <= 0 || usAll <= 0) return []
  return INDUSTRY_SECTORS.flatMap((s) => {
    const jobs = region.get(s.code) ?? 0
    const usJobs = us.get(s.code) ?? 0
    if (jobs <= 0 || usJobs <= 0) return []
    const share = jobs / all
    const usShare = usJobs / usAll
    return [{ code: s.code, label: s.label, jobs, share, usShare, lq: Math.round((share / usShare) * 100) / 100 }]
  }).sort((a, b) => b.jobs - a.jobs)
}

// ── What the organization picked (Institution.enabledFeatures) ───────────

/** enabledFeatures.trackedIndustries: sector codes, each once, at most six. */
export function readTrackedIndustries(enabledFeatures: unknown): SectorCode[] {
  const v = (enabledFeatures as { trackedIndustries?: unknown } | null)?.trackedIndustries
  if (!Array.isArray(v)) return []
  return [...new Set(v.filter(isSectorCode))].slice(0, MAX_TRACKED_INDUSTRIES)
}

/** enabledFeatures.industryLayoffMin: the size at which a layoff becomes a to-do. */
export function readLayoffMin(enabledFeatures: unknown): number {
  const v = (enabledFeatures as { industryLayoffMin?: unknown } | null)?.industryLayoffMin
  return typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 100_000 ? v : DEFAULT_LAYOFF_MIN
}

/** enabledFeatures.industryTodosDone: the layoffs the organization marked done, newest last, at most 200 kept. */
export function readTodosDone(enabledFeatures: unknown): string[] {
  const v = (enabledFeatures as { industryTodosDone?: unknown } | null)?.industryTodosDone
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(-200) : []
}

// ── Layoffs by industry, nationwide (BoardFigure 'industry-layoffs') ─────

export interface IndustryEvent {
  /** The WarnNotice id. */
  id: string
  employer: string
  /** Whether the employer may be named on a public page: a WARN filing is a public record; a news report once it is published. */
  public: boolean
  workers: number
  /** YYYY-MM-DD. */
  date: string
  state: string | null
  city: string | null
  /** The metro the city sits in, for the cost comparison. */
  cbsa: string | null
  sector: SectorCode
  /** The workforce board for where the layoff is (WarnNotice.workforceBoardId). */
  boardId: string | null
}

export interface PlaceCount { state: string | null; city: string | null; cbsa: string | null; workers: number; notices: number }

export interface SectorLayoffs {
  code: SectorCode
  workers30: number
  notices30: number
  workers90: number
  notices90: number
  /** The 90 days before the last 90, for the trend. */
  workersPrev90: number
  /** Workers by week, oldest first, the last 13 weeks. */
  weeks: number[]
  byState: PlaceCount[]
  byCity: PlaceCount[]
  /** The largest layoffs of the last 90 days. */
  largest: IndustryEvent[]
  /** Layoffs of the last 30 days with 25 or more workers, newest first: what becomes a to-do. */
  recent: IndustryEvent[]
}

export interface IndustryLayoffsFigure {
  builtAt: string
  sectors: Partial<Record<SectorCode, SectorLayoffs>>
  /** Notices of the last 90 days placed in a sector, and those whose industry neither the filing nor the employer's record gives. */
  mapped90: number
  unmapped90: number
}

/** "up 40% on the 90 days before", "about the same as the 90 days before". */
export function trendText(s: Pick<SectorLayoffs, 'workers90' | 'workersPrev90'>): string {
  if (s.workersPrev90 <= 0) return s.workers90 > 0 ? 'none in the 90 days before' : 'none in 180 days'
  const pct = Math.round(((s.workers90 - s.workersPrev90) / s.workersPrev90) * 100)
  if (Math.abs(pct) < 10) return 'about the same as the 90 days before'
  return `${pct > 0 ? 'up' : 'down'} ${Math.abs(pct)}% on the 90 days before`
}

/** The week index (0 = oldest of 13) a date falls in, counted back from `now`; -1 when outside the 13 weeks. */
export function weekIndex(date: Date, now: Date): number {
  const back = Math.floor((now.getTime() - date.getTime()) / (7 * DAY))
  return back < 0 || back > 12 ? -1 : 12 - back
}

// ── The occupations a layoff hits, and the region's open jobs in them ────

type Staffing = { year: string | null; source: string; sectors: Record<string, { workers: number; occupations: { soc: string; share: number }[] }> }
const STAFFING = staffing as unknown as Staffing
export const STAFFING_SOURCE = `${STAFFING.source}, May ${STAFFING.year ?? ''}`.trim()

/** "Claims adjusters, examiners, and investigators" → "claims adjusters". */
export const roleName = (soc: string) => occupationTitle(soc).split(',')[0].replace(/\s+and\s+all other$/i, '').toLowerCase()

/** The occupations an industry employs most, from its national staffing pattern (BLS OEWS), largest first. */
export function industryOccupations(sector: string, limit = 15): { soc: string; share: number }[] {
  return (STAFFING.sectors[sector]?.occupations ?? []).slice(0, limit)
}

export interface OccupationMatch {
  /** The region's open jobs in the occupations, each job counted once. */
  open: number
  /** The occupations with open jobs, most openings first. */
  roles: { soc: string; title: string; open: number }[]
}

/**
 * The region's open jobs that fit an industry's laid-off workers: the occupations the industry employs most (its staffing pattern),
 * each with the region's openings in it. Occupations with no openings are left out; an industry with no pattern matches nothing.
 */
export function matchOccupations(sector: string, openBySoc: Record<string, number>, limit = 15): OccupationMatch {
  const roles = industryOccupations(sector, limit)
    .map((o) => ({ soc: o.soc, title: roleName(o.soc), open: openBySoc[o.soc] ?? 0 }))
    .filter((r) => r.open > 0)
    .sort((a, b) => b.open - a.open)
  return { open: roles.reduce((s, r) => s + r.open, 0), roles }
}

/** "claims adjusters, insurance sales agents and software developers" */
export function rolesText(roles: { title: string }[], n = 3): string {
  const t = roles.slice(0, n).map((r) => r.title)
  return t.length <= 1 ? t.join('') : `${t.slice(0, -1).join(', ')} and ${t[t.length - 1]}`
}

export const placeText = (e: { city: string | null; state: string | null }) => [e.city, e.state].filter(Boolean).join(', ') || 'an unstated location'

/** "Acme Insurance cut 400 in Columbus, OH. 63 open Louisville jobs fit claims adjusters, ... ." */
export function eventLine(e: IndustryEvent, m: OccupationMatch, region: string): string {
  const cut = `${e.employer} cut ${n0(e.workers)} in ${placeText(e)}.`
  if (!m.open) return `${cut} None of ${region}’s open jobs fit this industry’s main occupations today.`
  return `${cut} ${n0(m.open)} open ${region} ${m.open === 1 ? 'job fits' : 'jobs fit'} ${rolesText(m.roles)} roles.`
}

// ── To-dos ───────────────────────────────────────────────────────────────

/** A layoff in a tracked industry at or above the organization's size, in the last 14 days, not marked done. */
export function isTodo(e: IndustryEvent, tracked: readonly string[], min: number, done: readonly string[], now: Date): boolean {
  return tracked.includes(e.sector) && e.workers >= min && !done.includes(e.id) && now.getTime() - Date.parse(`${e.date}T12:00:00Z`) <= TODO_DAYS * DAY
}

export function industryTodos(fig: IndustryLayoffsFigure | null, tracked: readonly string[], min: number, done: readonly string[], now: Date, limit = 10): IndustryEvent[] {
  if (!fig) return []
  const seen = new Set<string>()
  const out: IndustryEvent[] = []
  for (const code of tracked) {
    const s = fig.sectors[code as SectorCode]
    for (const e of [...(s?.recent ?? []), ...(s?.largest ?? [])]) {
      if (seen.has(e.id) || !isTodo(e, tracked, min, done, now)) continue
      seen.add(e.id)
      out.push(e)
    }
  }
  return out.sort((a, b) => b.workers - a.workers).slice(0, limit)
}

// ── The kit ──────────────────────────────────────────────────────────────

const slugPart = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

/** The landing page's last part: "finance-insurance-in-columbus-oh". No employer name, ever. */
export function landingSlug(sector: string, city: string, state: string): string | null {
  const s = sectorSlug(sector)
  const c = slugPart(city)
  return s && c && /^[A-Z]{2}$/.test(state) ? `${s}-in-${c}-${state.toLowerCase()}` : null
}

export function parseLandingSlug(slug: string): { sector: SectorCode; citySlug: string; state: string } | null {
  const m = slug.match(/^([a-z0-9-]+?)-in-([a-z0-9-]+)-([a-z]{2})$/)
  if (!m) return null
  const sector = INDUSTRY_SECTORS.find((s) => s.slug === m[1])
  return sector ? { sector: sector.code, citySlug: m[2], state: m[3].toUpperCase() } : null
}

export const cityMatchesSlug = (city: string, citySlug: string) => slugPart(city) === citySlug
export const landingPath = (orgSlug: string, slug: string) => `/hiring/${orgSlug}/${slug}`
export const SITE = 'https://launchyournextchapter.com'

/** The words an industry goes by in a sentence: "finance and insurance". */
export const industryWords = (sector: string) => (sectorLabel(sector) ?? 'this industry').toLowerCase().replace(/ & /g, ' and ')

/** Ad targeting, as text for the organization's ad team. Suggestions only: we run no ads. */
export function targetingText(a: { e: IndustryEvent; m: OccupationMatch; region: string; url: string }): string {
  const where = a.e.city ? `${a.e.city}, ${a.e.state} and 25 miles around it` : a.e.state ? `the state of ${a.e.state}` : 'nationwide'
  const titles = a.m.roles.slice(0, 6).map((r) => occupationTitle(r.soc).split(',')[0]).join('; ')
  return [
    `Location: ${where}.`,
    `Industry: ${sectorLabel(a.e.sector)}.`,
    titles ? `Job titles: ${titles}.` : null,
    a.e.public ? `LinkedIn: past company "${a.e.employer}" (past-company targeting), plus the job titles above.` : 'LinkedIn: the job titles and industry above.',
    `Message: ${a.region} is hiring for this work. See the jobs, the pay and what a move would cost.`,
    `Link: ${a.url}`,
  ].filter(Boolean).join('\n')
}

/** The note to the workforce board where the layoff is. The organization sends it herself. */
export function boardNoteText(a: { e: IndustryEvent; m: OccupationMatch; orgName: string; region: string; boardName: string | null; url: string; boardPageUrl: string | null }): string {
  const event = a.e.public ? `the ${a.e.employer} layoff in ${placeText(a.e)}` : `the recent ${industryWords(a.e.sector)} layoff in ${placeText(a.e)}`
  return [
    `Hello${a.boardName ? ` ${a.boardName} team` : ''},`,
    '',
    `We have ${n0(a.m.open)} open jobs in ${a.region} for workers affected by ${event}${a.m.roles.length ? `, in roles like ${rolesText(a.m.roles)}` : ''}. Would it be possible to share them with your rapid response team?`,
    '',
    `The jobs, with pay and what living here costs: ${a.url}`,
    a.boardPageUrl ? `\nYour board also has a free page on NextChapter you can claim and use for your own job seekers: ${a.boardPageUrl}` : null,
    '',
    'Thank you,',
    a.orgName,
  ].filter((l) => l !== null).join('\n')
}

/** A social post the organization copies. It never names the employer. */
export function socialPostText(a: { e: Pick<IndustryEvent, 'sector' | 'city' | 'state'>; m: OccupationMatch; region: string; url: string }): string {
  const where = a.e.city ? ` in ${a.e.city}` : ''
  return [
    `Laid off in ${industryWords(a.e.sector)}${where}? ${a.region} is hiring.`,
    a.m.open ? `${n0(a.m.open)} open jobs here fit the work you do${a.m.roles.length ? `: ${rolesText(a.m.roles)}` : ''}.` : null,
    `See the jobs, the pay and what a move would cost: ${a.url}`,
  ].filter(Boolean).join(' ')
}
