// Chamber membership tools, pure parts (owner, 2026-12-21): is an employer one of the organization's members, its member
// rate, sponsorship (a featured-employer placement the organization grants), and the public member directory's order.
// No database here (src/lib/employer/hiring-plan-server.ts).
//
// The member list is the organization's member companies (MemberCompany, added one by one or imported). A company on the list is a
// member unless the organization marks it "not a member" (dues lapsed, or a hiring partner that never joined). An employer that is
// not on the list at all is not a member.

import { normalizeOrgName } from '@/lib/text/org-name-match'
import { cleanDiscount } from '@/lib/employer/hiring-plans'

/** Institution.enabledFeatures.employerPlans: the organization's own settings for its employers. */
export interface EmployerPlanSettings {
  /** Percent off Hiring and Hiring Pro for members (0 to 50). */
  memberDiscountPct: number
  /** The public member directory is on (/i/<slug>/members). Off until the organization turns it on. */
  directory: boolean
}

export function readEmployerPlanSettings(enabledFeatures: unknown): EmployerPlanSettings {
  const o = (enabledFeatures as { employerPlans?: Partial<EmployerPlanSettings> } | null)?.employerPlans ?? {}
  return { memberDiscountPct: cleanDiscount(o.memberDiscountPct), directory: o.directory === true }
}

/** Is a company on the organization's member list? By its hiring account first, then by name. */
export function onMemberList(
  list: { employerProfileId: string | null; name: string; member: boolean }[],
  who: { employerProfileId?: string | null; name?: string | null },
): boolean {
  const key = who.name ? normalizeOrgName(who.name) : ''
  const row = list.find((m) => (who.employerProfileId && m.employerProfileId === who.employerProfileId) || (key && normalizeOrgName(m.name) === key))
  return !!row && row.member
}

/** A sponsorship runs through its end date (inclusive). */
export function sponsorActive(until: Date | null | undefined, now = new Date()): boolean {
  return !!until && until.getTime() > now.getTime()
}

/** The end of a sponsorship from a yyyy-mm-dd date: the end of that day (UTC). Null when empty or not a future date. */
export function parseSponsorUntil(raw: string, now = new Date()): Date | null | { error: string } {
  const v = raw.trim()
  if (!v) return null
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return { error: 'Pick the last day of the sponsorship.' }
  const d = new Date(`${v}T23:59:59Z`)
  if (Number.isNaN(d.getTime())) return { error: 'Pick the last day of the sponsorship.' }
  if (d <= now) return { error: 'The last day has to be in the future.' }
  if (d.getTime() - now.getTime() > 2 * 366 * 86_400_000) return { error: 'A sponsorship runs two years at most. Pick an earlier day.' }
  return d
}

export interface DirectoryEntry {
  id: string
  name: string
  industry: string | null
  city: string | null
  state: string | null
  sponsored: boolean
  about: string | null
  logoUrl: string | null
  employerPath: string | null
  /** The company's careers page on the organization's site (Hiring Pro, published), relative to the site. */
  careersPath?: string | null
  /** Its open jobs on the organization's region board (the board's shared snapshot), null when the organization has no board. */
  openJobs?: number | null
}

/** Sponsors first, then A to Z. */
export function directoryOrder(rows: DirectoryEntry[]): DirectoryEntry[] {
  return [...rows].sort((a, b) => Number(b.sponsored) - Number(a.sponsored) || a.name.localeCompare(b.name))
}

/** Directory filter by industry (the industries present, A to Z). */
export function directoryIndustries(rows: { industry: string | null }[]): string[] {
  return [...new Set(rows.map((r) => r.industry?.trim()).filter((v): v is string => !!v))].sort((a, b) => a.localeCompare(b))
}
