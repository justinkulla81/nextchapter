// What a Free member employer sees instead of the people who share their profile with hiring companies (owner decision,
// 2026-12-21): counts only, and who they are unlocks on Hiring (planAllows 'shared_people'). Pure, no database. Counts follow
// the consent view (private.v_employer_dossiers), so nobody who hasn't shared is counted.
//
// When the match count is under REPORT_MIN_CELL the line shows the region's demand instead of "Fewer than 10" (owner, 2026-12-21):
// how many people in the organization's group are searching in the field of the employer's jobs ("48 people are searching for
// finance and accounting roles in Greater Louisville"). Still never a count under REPORT_MIN_CELL: an under-threshold field widens
// to its occupation group, and an under-threshold group to "People across <area> are searching for roles like yours."

import { REPORT_MIN_CELL, reportCountText } from '@/lib/privacy/reporting'

/** The region's demand: people in the organization's group still searching, in the employer's field, its group and in all. */
export interface RegionDemand {
  /** The employer's job field with the most people searching in it (inferFunctionFromTitle's names), null without jobs. */
  field: string | null
  fieldCount: number
  /** The occupation group of that field (FIELD_GROUP), and the people searching anywhere in it. */
  group: string | null
  groupCount: number
  /** Everyone in the group still searching. */
  total: number
}

export interface TalentCounts {
  /** People who share and match the employer's open jobs (everyone who shares when it has no open jobs to match). */
  matching: number
  /** Of those, people who said they plan to move to the area. */
  moving: number
  /** Whether the employer has open jobs to match against. */
  hasJobs: boolean
  /** The region's demand, shown in place of a match count under REPORT_MIN_CELL. Absent: the count line as before. */
  demand?: RegionDemand | null
}

/** How each field reads in "searching for ___ roles". */
const FIELD_WORDS: Record<string, string> = {
  Administration: 'administrative',
  'Executive Leadership': 'executive',
  Legal: 'legal and compliance',
  'Human Resources': 'HR and recruiting',
  'Data & Analytics': 'data and analytics',
  Engineering: 'engineering and software',
  Design: 'design',
  Product: 'product',
  Marketing: 'marketing',
  Sales: 'sales',
  'Customer Success': 'customer success',
  Finance: 'finance and accounting',
  Operations: 'operations',
}

/** The occupation group each field widens to when its own count is under the threshold. */
export const FIELD_GROUP: Record<string, string> = {
  Administration: 'business and operations',
  'Executive Leadership': 'business and operations',
  Legal: 'business and operations',
  'Human Resources': 'business and operations',
  Finance: 'business and operations',
  Operations: 'business and operations',
  'Data & Analytics': 'technology',
  Engineering: 'technology',
  Design: 'technology',
  Product: 'technology',
  Marketing: 'sales and marketing',
  Sales: 'sales and marketing',
  'Customer Success': 'sales and marketing',
}

const fieldWords = (f: string) => FIELD_WORDS[f] ?? f.toLowerCase()
const n0 = (n: number) => n.toLocaleString('en-US')
const people = (n: number) => (n < REPORT_MIN_CELL ? reportCountText(n) : n0(n))

/** Whether the line shows the region's demand (the match count is under the threshold and demand was loaded). */
export function showsDemand(c: TalentCounts): boolean {
  return c.matching < REPORT_MIN_CELL && !!c.demand
}

/** The demand line, never a count under REPORT_MIN_CELL. */
export function demandLine(d: RegionDemand, areaLabel: string, hasJobs: boolean): string {
  if (!hasJobs) return d.total >= REPORT_MIN_CELL ? `${n0(d.total)} people are searching for work in ${areaLabel}.` : `People across ${areaLabel} are searching for work.`
  if (d.field && d.fieldCount >= REPORT_MIN_CELL) return `${n0(d.fieldCount)} people are searching for ${fieldWords(d.field)} roles in ${areaLabel}.`
  if (d.group && d.groupCount >= REPORT_MIN_CELL) return `${n0(d.groupCount)} people are searching for ${d.group} roles in ${areaLabel}.`
  return `People across ${areaLabel} are searching for roles like yours.`
}

/** "24 people match your open jobs, 11 of them moving to Louisville." Under the threshold, the region's demand instead. */
export function talentCountLine(c: TalentCounts, areaLabel: string): string {
  if (showsDemand(c)) return demandLine(c.demand!, areaLabel, c.hasJobs)
  const n = people(c.matching)
  // A count of one is never printed (it shows as "Fewer than 10"), so the words are always plural.
  const head = c.hasJobs ? `${n} people match your open jobs` : `${n} people chose to share their Dossier (their candidate profile) with hiring companies`
  if (c.matching < REPORT_MIN_CELL) return `${head}.`
  const m = c.moving < REPORT_MIN_CELL ? reportCountText(c.moving).toLowerCase() : c.moving.toLocaleString('en-US')
  return `${head}, ${m} of them moving to ${areaLabel}.`
}

/** Which people count as matching: those whose field is one the employer's open jobs are in; everyone when it has none. */
export function matchingIds(people: { memberId: string; field: string | null }[], jobFields: string[]): string[] {
  if (!jobFields.length) return people.map((p) => p.memberId)
  const want = new Set(jobFields)
  return people.filter((p) => p.field && want.has(p.field)).map((p) => p.memberId)
}

/**
 * The region's demand from the organization's group (loadSupply's people, already held): people still searching, by the field
 * they target (else the one they work in). Of the employer's job fields, the one with the most people searching is named.
 */
export function regionDemand(group: { field: string | null; landed?: boolean }[], jobFields: string[]): RegionDemand {
  const searching = group.filter((p) => !p.landed)
  const byField = new Map<string, number>()
  for (const p of searching) if (p.field) byField.set(p.field, (byField.get(p.field) ?? 0) + 1)
  const field = [...jobFields].sort((a, b) => (byField.get(b) ?? 0) - (byField.get(a) ?? 0) || a.localeCompare(b))[0] ?? null
  const groupName = field ? FIELD_GROUP[field] ?? null : null
  const groupCount = groupName ? searching.filter((p) => p.field && FIELD_GROUP[p.field] === groupName).length : 0
  return { field, fieldCount: field ? byField.get(field) ?? 0 : 0, group: groupName, groupCount, total: searching.length }
}
