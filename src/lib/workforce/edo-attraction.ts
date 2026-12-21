// The private attraction dashboard (owner, 2026-12-21), one report in Workforce Hub › Reports: people from outside the
// region who signed up, by the market they come from (sign-ups, plans to move, when, households), and what they bring
// against what the region's open jobs ask for. Staff only and never published: no public page reads it. Every count of
// people under 10 is withheld (src/lib/privacy/reporting.ts), no one is named, and residents' skills are never in it: only
// people who live outside the region are counted. Pure: edo-reports-data.ts loads the rows.

import { REPORT_MIN_CELL, reportCount, reportCountText, reportShare, suppressColumn } from '@/lib/privacy/reporting'
import { skillsOf } from './skills-intel'
import type { SkillCount } from './skills-dictionary'
import { OTHER, REGION, UNKNOWN, whyItMoved, type Headline, type MarketName, type MoveSection, type Period, type ReportCell } from './edo-reports'

export type MoveIntent = 'yes' | 'maybe' | 'no'
export const TIMING_BUCKETS = ['Within 3 months', '3 to 6 months', '6 to 12 months', 'Later or not sure'] as const
export type TimingBucket = (typeof TIMING_BUCKETS)[number]

/** One person as this report needs them: where they come from, their move plans, and the skills their résumé names. */
export interface IncomingPerson {
  joinedAt: Date | null
  /** A market key (CBSA), REGION, OTHER or UNKNOWN, as in edo-reports.ts. */
  market: string
  intent: MoveIntent | null
  timing: TimingBucket | null
  household: number | null
  keywords: string[]
  field: string | null
  /** Set by the loader; the attraction report never reads it (the relocation network's mover report does). */
  candidateId?: string
}

/** A plan-to-move answer, however the profile stores it (true, "yes", "maybe", "considering", "no"). */
export function readIntent(v: unknown, openToRelocation: boolean): MoveIntent | null {
  if (v === true) return 'yes'
  if (v === false) return 'no'
  if (typeof v === 'string') {
    const s = v.trim().toLowerCase()
    if (/^(yes|true|planning|plan|definitely|committed|moving)/.test(s)) return 'yes'
    if (/^(maybe|considering|open|exploring|unsure|possibly)/.test(s)) return 'maybe'
    if (/^(no|false|not)/.test(s)) return 'no'
  }
  return openToRelocation ? 'maybe' : null
}

/** A move-timing answer as one of four bands; null when not given. */
export function timingBucket(v: unknown): TimingBucket | null {
  if (typeof v !== 'string' || !v.trim()) return null
  const s = v.toLowerCase()
  if (/later|not sure|unsure|undecided|someday|exploring|1\s*\+?\s*year|over a year|more than/.test(s)) return 'Later or not sure'
  if (/6\s*(-|to|–)\s*12|6_12|six to twelve|this year|within (a|1) year|12/.test(s)) return '6 to 12 months'
  if (/3\s*(-|to|–)\s*6|3_6|three to six|6 months|half/.test(s)) return '3 to 6 months'
  if (/now|asap|immediate|0\s*(-|to|–)\s*3|0_3|1\s*(-|to|–)\s*3|within 3|3 months|month|weeks?/.test(s)) return 'Within 3 months'
  return 'Later or not sure'
}

/** A household size (1 to 12), else null. */
export function readHousehold(v: unknown): number | null {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v) : NaN
  return Number.isInteger(n) && n >= 1 && n <= 12 ? n : null
}

export interface AttractionReport {
  period: Period
  headline: Headline
  /** Too few incoming sign-ups to show anything yet: the screen shows the empty state and the sample. */
  empty: boolean
  sample: boolean
  /** Whether any profile carries move plans yet (relocation intent is a newer question). */
  intentCollected: boolean
  byMarket: { key: string; name: string; signups: ReportCell; planning: ReportCell; soon: ReportCell; households: ReportCell; people: ReportCell }[]
  timing: { bucket: TimingBucket; cell: ReportCell }[]
  skills: { skill: string; demandShare: number; incoming: ReportCell; incomingShare: number | null; gap: number | null }[]
  fields: { field: string; cell: ReportCell }[]
  /** Moves and hires so far from the mover check-ins (set by the loader; absent on the sample). */
  moves?: MoveSection | null
}

const within = (d: Date | null, p: Period) => !!d && d.getTime() >= p.from.getTime() && d.getTime() < p.to.getTime()
const column = (ns: number[]): ReportCell[] => suppressColumn(ns).map((v) => ({ value: v, text: v === null ? `Fewer than ${REPORT_MIN_CELL}` : v.toLocaleString('en-US') }))
const cell = (n: number): ReportCell => ({ value: reportCount(n), text: reportCountText(n) })
const incoming = (p: IncomingPerson) => p.market !== REGION && p.market !== UNKNOWN

export function buildAttraction(people: IncomingPerson[], markets: MarketName[], demand: SkillCount[], period: Period, prior: Period, sample = false): AttractionReport {
  const cur = people.filter((p) => incoming(p) && within(p.joinedAt, period))
  const prev = people.filter((p) => incoming(p) && within(p.joinedAt, prior))
  const order = [...markets, { key: OTHER, name: 'Other places' }]
  const known = new Set(markets.map((m) => m.key))
  const of = (k: string) => cur.filter((p) => (known.has(p.market) ? p.market : OTHER) === k)
  const planning = (ps: IncomingPerson[]) => ps.filter((p) => p.intent === 'yes')
  const groups = order.map((m) => of(m.key))
  const households = (ps: IncomingPerson[]) => planning(ps).filter((p) => p.household !== null)
  const cols = {
    signups: column(groups.map((g) => g.length)),
    planning: column(groups.map((g) => planning(g).length)),
    soon: column(groups.map((g) => planning(g).filter((p) => p.timing === 'Within 3 months' || p.timing === '3 to 6 months').length)),
    households: column(groups.map((g) => households(g).length)),
  }
  // People in those households: only where the household count itself shows, so no small group is sized.
  const peopleCol = groups.map((g, i) => (cols.households[i].value ? cell(households(g).reduce((n, p) => n + (p.household ?? 0), 0)) : { value: null, text: '—' }))
  const timingCol = column(TIMING_BUCKETS.map((b) => planning(cur).filter((p) => p.timing === b).length))

  // What incoming people bring, against what the region's open jobs ask for: the region's most-asked skills, each with the
  // share of incoming people whose résumé names it. Under 10 incoming people with résumé skills, nothing shows.
  const withSkills = cur.filter((p) => p.keywords.length > 0)
  const have = new Map<string, number>()
  for (const p of withSkills) for (const s of new Set(skillsOf(p.keywords))) have.set(s, (have.get(s) ?? 0) + 1)
  const skills = withSkills.length >= REPORT_MIN_CELL
    ? demand.slice(0, 12).map((d) => {
        const c = have.get(d.skill) ?? 0
        const share = reportShare(c, withSkills.length)
        return { skill: d.skill, demandShare: d.share, incoming: cell(c), incomingShare: share, gap: share === null ? null : d.share - share }
      })
    : []
  const fieldCount = new Map<string, number>()
  for (const p of cur) if (p.field) fieldCount.set(p.field, (fieldCount.get(p.field) ?? 0) + 1)
  const fields = [...fieldCount].filter(([, n]) => n >= REPORT_MIN_CELL).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([field, n]) => ({ field, cell: cell(n) }))

  return {
    period,
    sample,
    empty: cur.length < REPORT_MIN_CELL,
    intentCollected: people.some((p) => p.timing !== null || p.household !== null),
    headline: {
      label: 'People from outside your region who signed up',
      value: reportCountText(cur.length),
      why: whyItMoved('Incoming sign-ups', cur.length, prev.length, order.map((m, i) => ({ name: m.name, cur: groups[i].length, prev: prev.filter((p) => (known.has(p.market) ? p.market : OTHER) === m.key).length }))),
    },
    byMarket: order.map((m, i) => ({ key: m.key, name: m.name, signups: cols.signups[i], planning: cols.planning[i], soon: cols.soon[i], households: cols.households[i], people: peopleCol[i] })),
    timing: TIMING_BUCKETS.map((bucket, i) => ({ bucket, cell: timingCol[i] })),
    skills,
    fields,
  }
}

/**
 * What the report looks like after a first month, from made-up people (never shown as real: the screen labels it Sample).
 * Deterministic, so the sample does not change between visits.
 */
export function sampleAttraction(markets: MarketName[], demand: SkillCount[], period: Period, prior: Period): AttractionReport {
  const keys = (markets.length ? markets : [{ key: 'S1', name: 'Sample market A' }, { key: 'S2', name: 'Sample market B' }, { key: 'S3', name: 'Sample market C' }]).slice(0, 3)
  const mid = new Date((period.from.getTime() + period.to.getTime()) / 2)
  const priorMid = new Date((prior.from.getTime() + prior.to.getTime()) / 2)
  const skillWords = demand.slice(0, 12).map((d) => d.skill.split(/[ (,]/)[0])
  const fieldsList = ['Finance', 'Operations', 'Information technology', 'Sales']
  const people: IncomingPerson[] = []
  const sizes = [64, 41, 23]
  keys.forEach((m, mi) => {
    for (let i = 0; i < sizes[mi]; i++) {
      people.push({
        joinedAt: mid, market: m.key, intent: i % 3 === 0 ? 'maybe' : 'yes', timing: TIMING_BUCKETS[i % 4], household: i % 5 === 0 ? null : 1 + (i % 4),
        keywords: skillWords.filter((_, k) => (i + k) % 3 === 0), field: fieldsList[i % fieldsList.length],
      })
    }
    for (let i = 0; i < Math.round(sizes[mi] * 0.7); i++) people.push({ joinedAt: priorMid, market: m.key, intent: 'yes', timing: null, household: null, keywords: [], field: null })
  })
  const r = buildAttraction(people, keys, demand, period, prior, true)
  return { ...r, intentCollected: true }
}
