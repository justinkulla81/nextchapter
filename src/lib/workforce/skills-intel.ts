// Skills intelligence, pure: demand (from postings), supply (from résumé keywords of consenting people), the gap between them, and
// anonymous candidate profiles. No database here; the screens load the rows. Counts under MIN_GROUP are never shown.
// MIN_GROUP (5) is for the organization's own staff (Talent Hub). A page shown outside staff (a partner's shared view) passes
// REPORT_MIN_CELL (10) as `min`: docs/privacy-reporting.md.

import { SKILLS, type SkillCount } from './skills-dictionary'

export const MIN_GROUP = 5

export type Person = {
  function: string | null
  industry: string | null
  level: string | null // CandidateProfile.highestLevelReached: IC, Manager, Director, VP, C-Suite
  years: number | null
  weeksOut: number | null // weeks since a layoff, for people still searching
  keywords: string[]
  planning?: string[] // skills named by the courses they plan or have started (their own learning plan), from the skills dictionary
  dossier: boolean // chose to share their profile with employers and partners (SHARE_DOSSIER_WITH_EMPLOYERS)
  target?: string | null // CandidateProfile.targetFunction: the field they are searching in, when they named one
  landed?: boolean // journeyStage LANDED: no longer searching
  relocating?: boolean // journey EXPLORING_MOVE: moving here or open to a move
}

export type Band = 'Individual contributor' | 'Manager' | 'Director or above'
export function seniorityBand(level: string | null, years: number | null): Band | null {
  if (level) {
    const l = level.toLowerCase()
    if (l === 'ic' || l.includes('individual')) return 'Individual contributor'
    if (l.includes('manager')) return 'Manager'
    if (l.includes('director') || l === 'vp' || l.includes('vice') || l.includes('c-suite') || l.includes('chief')) return 'Director or above'
  }
  if (years != null) return years >= 15 ? 'Director or above' : years >= 8 ? 'Manager' : 'Individual contributor'
  return null
}

export type WeeksBand = '0 to 12 weeks out' | '13 to 25 weeks out' | '26 weeks or more out'
export function weeksBand(w: number | null): WeeksBand | null {
  if (w == null) return null
  return w >= 26 ? '26 weeks or more out' : w >= 13 ? '13 to 25 weeks out' : '0 to 12 weeks out'
}

/** The vocabulary skills a person's keywords name. */
export function skillsOf(keywords: string[]): string[] {
  const text = keywords.join(' | ')
  return SKILLS.filter((s) => s.test.test(text)).map((s) => s.skill)
}

export type GapRow = { skill: string; demandPostings: number; demandShare: number; supplyPeople: number | null; supplyShare: number | null; gap: number | null }

/** Demand against supply for each skill named in postings. Supply is hidden (null) when fewer than `min` people have it. */
export function gapRows(demand: SkillCount[], people: Person[], limit = 14, min = MIN_GROUP): GapRow[] {
  const n = people.length
  const have = new Map<string, number>()
  for (const p of people) for (const s of new Set(skillsOf(p.keywords))) have.set(s, (have.get(s) ?? 0) + 1)
  return demand.slice(0, limit).map((d) => {
    const c = have.get(d.skill) ?? 0
    const shown = n >= min && c >= min
    const share = n ? c / n : 0
    return { skill: d.skill, demandPostings: d.postings, demandShare: d.share, supplyPeople: shown ? c : null, supplyShare: n >= min ? share : null, gap: n >= min ? d.share - share : null }
  })
}

/**
 * For a page shown outside staff: a gap is demand minus supply, so it gives a withheld supply share back. Hide it with the
 * supply (zero people with the skill is shown: it identifies nobody).
 */
export function hideWithheldGaps(rows: GapRow[]): GapRow[] {
  return rows.map((r) => (r.supplyPeople === null && r.supplyShare !== 0 ? { ...r, gap: null } : r))
}

/**
 * How many people in the group plan to learn each skill (a planned or started course in their own learning plan names it).
 * Counted without names. Zero shows as zero; one to four are hidden (null); nothing is shown for a group under MIN_GROUP.
 */
export function planningCounts(people: Person[]): Map<string, number | null> {
  const m = new Map<string, number | null>()
  if (people.length < MIN_GROUP) return m
  const c = new Map<string, number>()
  for (const p of people) for (const s of new Set(p.planning ?? [])) c.set(s, (c.get(s) ?? 0) + 1)
  for (const [s, n] of c) m.set(s, n >= MIN_GROUP ? n : null)
  return m
}

export type Counted = { label: string; n: number | null }
/** Counts by a label, each under `min` hidden (null). */
export function countBy(people: Person[], pick: (p: Person) => string | null, min = MIN_GROUP): Counted[] {
  const m = new Map<string, number>()
  for (const p of people) {
    const k = pick(p)
    if (k) m.set(k, (m.get(k) ?? 0) + 1)
  }
  return [...m].map(([label, n]) => ({ label, n: n >= min ? n : null })).sort((a, b) => (b.n ?? 0) - (a.n ?? 0))
}

export type AnonProfile = { label: string; function: string; industry: string | null; band: Band; weeks: WeeksBand | null; skills: string[]; summary: string }

const hash = (s: string) => {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  return h >>> 0
}
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'

/**
 * "Candidate A, B, C": de-identified profiles of people who chose to share their profile. Only coarse fields. A person is shown
 * only if at least `min` people share their function and seniority band (so a rare combination cannot point to one person);
 * the industry is shown only if `min` people share function, band and industry. Letters are assigned in a shuffled order
 * that changes with `seed`, so a letter never maps to a record order.
 */
export function anonymizeCandidates(people: Person[], seed: string, max = 12, min = MIN_GROUP): { profiles: AnonProfile[]; hidden: number } {
  const eligible = people.filter((p) => p.dossier && p.function && seniorityBand(p.level, p.years))
  const key = (p: Person) => `${p.function}|${seniorityBand(p.level, p.years)}`
  const keyI = (p: Person) => `${key(p)}|${p.industry ?? ''}`
  const group = new Map<string, number>()
  const groupI = new Map<string, number>()
  for (const p of eligible) {
    group.set(key(p), (group.get(key(p)) ?? 0) + 1)
    groupI.set(keyI(p), (groupI.get(keyI(p)) ?? 0) + 1)
  }
  const shown = eligible.filter((p) => (group.get(key(p)) ?? 0) >= min)
  const order = shown.map((p, i) => ({ p, h: hash(`${seed}:${i}:${key(p)}`) })).sort((a, b) => a.h - b.h)
  const profiles = order.slice(0, max).map(({ p }, i) => {
    const band = seniorityBand(p.level, p.years) as Band
    const industry = p.industry && (groupI.get(keyI(p)) ?? 0) >= min ? p.industry : null
    const skills = skillsOf(p.keywords).slice(0, 5)
    const weeks = weeksBand(p.weeksOut)
    const label = `Candidate ${LETTERS[i % 26]}${i >= 26 ? Math.floor(i / 26) + 1 : ''}`
    const summary = `${band} in ${String(p.function).toLowerCase()}${industry ? `, ${industry}` : ''}${weeks ? `, out of work ${weeks.replace(' out', '')}` : ''}. ${skills.length ? `Skills: ${skills.join(', ')}.` : ''}`.trim()
    return { label, function: String(p.function), industry, band, weeks, skills, summary }
  })
  return { profiles, hidden: eligible.length - shown.length }
}
