// The state grant's definitions, in one place (owner brief, 2026-12-23: One Louisville's Kentucky Talent Recruitment Grant). The
// metrics may change in the February grant agreement, so every number, list and rule the grant report counts by lives here: the
// goals, which application lines count toward the applications goal, the grant counties, the reporting periods, and the target
// jobs, industries, levels and audiences a qualified lead must match (src/lib/workforce/grant-leads.ts applies them).
// Pure and client-safe.

import { REGIONS, type RegionConfig } from '@/lib/regions/regions'
import { regionForOrg } from '@/lib/regions/region-org'
import { isRegionalProgramOrg } from '@/lib/regions/program-org-types'

/**
 * Which application lines count toward the applications goal. A confirmed application ("Yes, I applied" to an Apply click,
 * src/lib/regions/apply-confirm.ts) is one of the Apply clicks, so it is never added to them: 'both' and 'clicks' already hold it,
 * and 'confirmed' counts applications on the board plus confirmed clicks only (the stricter count).
 */
export type ApplicationsCount = 'both' | 'board' | 'clicks' | 'confirmed'

export interface GrantPeriodDef {
  key: string
  label: string
  /** First day, inclusive (YYYY-MM-DD, UTC). */
  from: string
  /** Last day, inclusive. */
  through: string
  /** When the report is due to the state. */
  due: string
}

export interface GrantProgramConfig {
  key: string
  name: string
  /** The region (src/lib/regions/regions.ts) whose board and counties the report counts. */
  regionSlug: string
  /** A lead lives outside this state (postal code). */
  homeState: string
  homeStateName: string
  /** The grant runs from `start` through `end` (inclusive). Goals count from `start`. */
  start: string
  end: string
  goals: { applications: number; leads: number }
  /** Default: both lines summed, and the report says so. */
  applicationsCount: ApplicationsCount
  /** The counties the grant is for (FIPS), marked with their own subtotal. */
  grantCounties: string[]
  periods: GrantPeriodDef[]
  /** A target job: a title holding one of these words or phrases (lower case, matched on word starts). */
  targetTitleWords: string[]
  /** Or an industry in these buckets (src/lib/constants/industry-buckets.ts names). */
  targetIndustryBuckets: string[]
  /** Mid- to senior-level: these values of the profile's highest level reached. */
  targetLevels: string[]
  /** A region job alert counts as a lead only once its address is confirmed (the confirmation email's click). */
  alertNeedsConfirmedEmail: boolean
}

export const KY_TALENT_GRANT: GrantProgramConfig = {
  key: 'ky-talent-recruitment',
  name: 'Kentucky Talent Recruitment Grant',
  regionSlug: 'louisville-ky',
  homeState: 'KY',
  homeStateName: 'Kentucky',
  start: '2027-02-01',
  end: '2028-07-31',
  goals: { applications: 500, leads: 1000 },
  applicationsCount: 'both',
  // Jefferson, Bullitt, Hardin, Nelson, Shelby.
  grantCounties: ['21111', '21029', '21093', '21179', '21211'],
  periods: [
    { key: '2027-08', label: 'First report: Feb 1 to Aug 30, 2027', from: '2027-02-01', through: '2027-08-30', due: '2027-08-30' },
    { key: '2028-03', label: 'Second report: Aug 31, 2027 to Mar 1, 2028', from: '2027-08-31', through: '2028-03-01', due: '2028-03-01' },
    { key: '2028-final', label: 'Final report: Mar 2 to Jul 31, 2028', from: '2028-03-02', through: '2028-07-31', due: '2028-08-31' },
  ],
  // Engineers, logistics and distribution managers, lab and science roles (what One Louisville told the state).
  targetTitleWords: [
    'engineer', 'engineering', 'logistics', 'distribution', 'supply chain', 'warehouse', 'transportation manager', 'fleet manager',
    'operations manager', 'plant manager', 'production manager', 'materials manager', 'procurement', 'purchasing manager',
    'lab ', 'laboratory', 'scientist', 'chemist', 'biologist', 'microbiologist', 'research associate', 'quality', 'regulatory',
    'validation', 'technologist', 'formulation', 'food safety',
  ],
  // Automotive, defense and aerospace, logistics, life sciences, food and beverage.
  targetIndustryBuckets: [
    'Automotive & Mobility', 'Aerospace & Defense', 'Transportation & Logistics', 'Pharmaceuticals & Biotech', 'Medical Devices',
    'Agriculture & Food Production', 'Consumer Packaged Goods',
  ],
  targetLevels: ['Manager', 'Director', 'VP', 'C-Suite'],
  alertNeedsConfirmedEmail: true,
}

export const GRANT_PROGRAMS: GrantProgramConfig[] = [KY_TALENT_GRANT]

export const grantProgramByKey = (key: string | null | undefined) => GRANT_PROGRAMS.find((g) => g.key === key) ?? null

/**
 * The grant an organization reports on: its own setting (enabledFeatures.grantProgram, a key above), else the grant of the region
 * its board belongs to, for a chamber or economic development organization.
 */
export function grantProgramFor(inst: { slug: string; orgType: string | null; enabledFeatures: unknown }): GrantProgramConfig | null {
  const f = (inst.enabledFeatures && typeof inst.enabledFeatures === 'object' ? inst.enabledFeatures : {}) as Record<string, unknown>
  if (typeof f.grantProgram === 'string') return grantProgramByKey(f.grantProgram)
  if (!isRegionalProgramOrg(inst.orgType)) return null
  const region = REGIONS.find((r) => r.ownerSlug === inst.slug) ?? regionForOrg(inst.enabledFeatures)
  return region ? GRANT_PROGRAMS.find((g) => g.regionSlug === region.slug) ?? null : null
}

export const grantRegion = (cfg: GrantProgramConfig): RegionConfig | null => REGIONS.find((r) => r.slug === cfg.regionSlug) ?? null

// ── Periods ─────────────────────────────────────────────────────────────

const DAY = 86_400_000
const utc = (ymd: string) => new Date(`${ymd}T00:00:00.000Z`)

export interface GrantPeriod { key: string; label: string; from: Date; to: Date; due: Date }

/** A period as a window, `to` exclusive (the day after `through`). */
export const grantPeriod = (p: GrantPeriodDef): GrantPeriod => ({ key: p.key, label: p.label, from: utc(p.from), to: new Date(utc(p.through).getTime() + DAY), due: utc(p.due) })

/** The whole grant, `to` exclusive. */
export const grantSpan = (cfg: GrantProgramConfig) => ({ from: utc(cfg.start), to: new Date(utc(cfg.end).getTime() + DAY) })

/** The period asked for by key; else the one holding `now`; before the grant, the first; after it, the last. */
export function pickGrantPeriod(cfg: GrantProgramConfig, key: string | null | undefined, now: Date): GrantPeriod {
  const all = cfg.periods.map(grantPeriod)
  const asked = all.find((p) => p.key === key)
  if (asked) return asked
  const t = now.getTime()
  return all.find((p) => t >= p.from.getTime() && t < p.to.getTime()) ?? (t < all[0].from.getTime() ? all[0] : all[all.length - 1])
}

/** The period before `p` (for "why it moved"): the grant period before it, else the same length just before the grant. */
export function priorGrantPeriod(cfg: GrantProgramConfig, p: GrantPeriod): GrantPeriod {
  const all = cfg.periods.map(grantPeriod)
  const i = all.findIndex((x) => x.key === p.key)
  if (i > 0) return all[i - 1]
  const len = p.to.getTime() - p.from.getTime()
  return { key: 'before', label: 'Before the grant', from: new Date(p.from.getTime() - len), to: p.from, due: p.from }
}

export const APPLICATIONS_COUNT_LABEL: Record<ApplicationsCount, string> = {
  both: 'Applications on the board and Apply clicks to employer sites, added together',
  board: 'Applications on the board only',
  clicks: 'Apply clicks to employer sites only',
  confirmed: 'Applications on the board and Apply clicks the applicant confirmed, added together',
}
