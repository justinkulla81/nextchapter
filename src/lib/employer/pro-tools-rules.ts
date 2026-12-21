// Hiring and Hiring Pro tools for member companies, pure parts (no database, no network; safe in client components): who may use
// a tool, cleaning what a company types for its careers page and its locations, the talent search
// filters, and picking the pay benchmark for a role. The plans themselves are in hiring-plans.ts.

import { planAllows, type HiringFeature, type HiringPlanKey } from './hiring-plans'

// ── Who may use a tool ──────────────────────────────────────────────────────

/** on: the plan has it. preview: a demo shows it with sample data and saves nothing. locked: the plan doesn't have it. */
export type ToolAccess = 'on' | 'preview' | 'locked'

export function toolAccess(plan: HiringPlanKey, feature: HiringFeature, isDemo: boolean): ToolAccess {
  if (planAllows(plan, feature)) return 'on'
  return isDemo ? 'preview' : 'locked'
}

// ── Careers page ────────────────────────────────────────────────────────────

export const INTRO_MAX = 600
export const DEFAULT_BRAND_COLOR = '#1f4e79'

/** A #rrggbb colour, or null. Three-digit colours are widened. */
export function cleanBrandColor(raw: string | null | undefined): string | null {
  const s = (raw ?? '').trim().toLowerCase()
  const short = /^#?([0-9a-f])([0-9a-f])([0-9a-f])$/.exec(s)
  if (short) return `#${short[1]}${short[1]}${short[2]}${short[2]}${short[3]}${short[3]}`
  const long = /^#?([0-9a-f]{6})$/.exec(s)
  return long ? `#${long[1]}` : null
}

export function cleanIntro(raw: string | null | undefined): string | null {
  const s = (raw ?? '').replace(/\r\n?/g, '\n').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, INTRO_MAX)
  return s || null
}

// ── Locations ───────────────────────────────────────────────────────────────

export const MAX_LOCATIONS = 20
export const LOCATION_MAX = 80

/** The company's sites as typed (one a line, or separated by semicolons), cleaned, without repeats, at most MAX_LOCATIONS. */
export function cleanLocations(raw: string): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const part of raw.split(/[\n;]+/)) {
    const s = part.replace(/\s+/g, ' ').trim().slice(0, LOCATION_MAX)
    const k = s.toLowerCase()
    if (!s || seen.has(k)) continue
    seen.add(k)
    out.push(s)
    if (out.length >= MAX_LOCATIONS) break
  }
  return out
}

/** The stored map of colleague id → site, kept to sites that still exist. */
export function readContactLocations(raw: unknown, locations: string[]): Record<string, string> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
  const ok = new Set(locations)
  const out: Record<string, string> = {}
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) if (typeof v === 'string' && ok.has(v)) out[k] = v
  return out
}

// ── Talent search ───────────────────────────────────────────────────────────

export interface TalentPerson {
  memberId: string
  name: string
  field: string | null
  level: string | null
  city: string | null
  state: string | null
  summary: string | null
  /** They said yes or maybe to moving to the region and share their needs with the organization. */
  movingHere: boolean
  movingWhen: string | null
  openToRelocation: boolean
}

export interface TalentFilter {
  field: string
  level: string
  place: string
  moving: boolean
}

export const EMPTY_TALENT_FILTER: TalentFilter = { field: '', level: '', place: '', moving: false }

export function talentMatches(p: TalentPerson, f: TalentFilter): boolean {
  if (f.field && p.field !== f.field) return false
  if (f.level && p.level !== f.level) return false
  if (f.moving && !p.movingHere) return false
  const q = f.place.trim().toLowerCase()
  if (q) {
    const where = [p.city, p.state].filter(Boolean).join(', ').toLowerCase()
    // Someone moving here matches a search for the region's places even before they live there.
    if (!where.includes(q) && !(p.movingHere && f.moving)) return false
  }
  return true
}

/** People moving here first, then by name. */
export function talentOrder(a: TalentPerson, b: TalentPerson): number {
  return Number(b.movingHere) - Number(a.movingHere) || a.name.localeCompare(b.name)
}

export function talentOptions(people: TalentPerson[]): { fields: string[]; levels: string[] } {
  const LEVEL_ORDER = ['IC', 'Manager', 'Director', 'VP', 'C-Suite']
  const fields = [...new Set(people.map((p) => p.field).filter((x): x is string => !!x))].sort()
  const levels = [...new Set(people.map((p) => p.level).filter((x): x is string => !!x))].sort((a, b) => LEVEL_ORDER.indexOf(a) - LEVEL_ORDER.indexOf(b))
  return { fields, levels }
}

export const LEVEL_LABEL: Record<string, string> = { IC: 'Individual contributor', Manager: 'Manager', Director: 'Director', VP: 'VP', 'C-Suite': 'C-suite' }

// ── Pay benchmark ───────────────────────────────────────────────────────────

export interface Benchmark {
  fn: string
  seniorityGroup: string
  geo: string
  p25: number
  p50: number
  p75: number
  sampleSize: number
}

/** The state's benchmark when it has enough postings behind it, else the national one; null when neither exists. */
export function pickBenchmark(rows: Benchmark[], fn: string, group: string, state: string | null, minStateSample: number): Benchmark | null {
  const same = rows.filter((r) => r.fn === fn && r.seniorityGroup === group)
  const st = state ? same.find((r) => r.geo === state && r.sampleSize >= minStateSample) : undefined
  return st ?? same.find((r) => r.geo === 'US') ?? null
}
