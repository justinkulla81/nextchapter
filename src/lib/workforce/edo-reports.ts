// An economic development organization's reports (owner, 2026-12-21): one Reports place in the Workforce Hub, each report
// one screen that opens with one headline number and why it moved, exportable as CSV and printable. Pure: the server reads
// (edo-reports-data.ts) hand these builders plain rows, so the assembly and the privacy rule are tested without a database.
//
// Privacy (src/lib/privacy/reporting.ts, docs/privacy-reporting.md): counts of people under 10 never print, no person is
// named, and residents' skills are never reported. Employers and markets are named; people are counted.

import type { MoverInterestRow } from './relocation-network'
import type { AttractionReport } from './edo-attraction'
import type { AreaWageHistory } from './county-wage-history'
import type { AiWorkforce } from './ai-retraining'
import { RECRUITED_RULES, moveLines, type MoveCounts, type MoveLine, type RecruitedRule } from './move-verification'
import { REPORT_MIN_CELL, reportCount, reportCountText, reportShare, suppressColumn } from '@/lib/privacy/reporting'
import { SUGGESTED_NOTE, SUGGESTED_TITLE, suggestedLines, type SuggestedCounts, type SuggestedLine } from '@/lib/regions/relocation-prompt'
import { BOARD_VISITS_FROM, boardVisitLabel } from '@/lib/regions/board-visits'
import { grantProgramCsvRows, METRICS, type GrantProgramReport } from './grant-program'

export type ReportKey = 'activity' | 'board' | 'attraction' | 'grant' | 'campaign' | 'market' | 'employer' | 'movers'

// Which level each report is (Essentials reporting or Advanced reporting) is not here: it follows the plan list
// (src/lib/regions/plan-items.ts), so moving an item between columns there moves its reports too.
export const REPORTS: { key: ReportKey; label: string; cadence: string; blurb: string }[] = [
  { key: 'activity', label: 'Monthly activity', cadence: 'Monthly · quarterly CSV', blurb: 'Visitors and where they came from, sign-ups and applications, split into movers, returners and locals.' },
  { key: 'board', label: 'Board summary', cadence: 'Last 12 months', blurb: 'Three numbers and one chart for the board of directors.' },
  { key: 'attraction', label: 'Incoming talent', cadence: 'Last 90 days · private', blurb: 'Who is coming from outside the region, from where, when, and the skills they bring. Staff only.' },
  { key: 'grant', label: 'State grant report', cadence: 'Every six months', blurb: 'Reach, sign-ups, interest, applications and hires for the state grant.' },
  { key: 'campaign', label: 'Campaign report', cadence: 'Monthly', blurb: 'Visits and sign-ups by link and market, with cost per sign-up.' },
  { key: 'market', label: 'Market tracker', cadence: 'Monthly', blurb: 'Openings, layoffs, AI exposure and pay for your region and the markets you track.' },
  { key: 'employer', label: 'Employer report', cadence: 'Last 90 days', blurb: 'Applicants and relocating applicants for each member employer.' },
  { key: 'movers', label: 'Movers', cadence: 'Staff only', blurb: 'People from outside the region who planned to move: check-ins, moves, hires and employer confirmations.' },
]

export const isReportKey = (v: unknown): v is ReportKey => typeof v === 'string' && REPORTS.some((r) => r.key === v)

// ── Periods ─────────────────────────────────────────────────────────────

/** A reporting window, `to` exclusive. */
export interface Period { label: string; from: Date; to: Date }

const DAY = 86_400_000
const fmtMonth = (d: Date) => new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(d)
export const fmtDay = (d: Date) => new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }).format(d)

/** The calendar month `back` months before the one holding `now` (0 = this month so far). */
export function monthPeriod(now: Date, back = 0): Period {
  const from = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - back, 1))
  const to = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth() + 1, 1))
  return { label: fmtMonth(from), from, to }
}

/** The half year (January to June, July to December) `back` halves before the one holding `now`. */
export function halfPeriod(now: Date, back = 0): Period {
  const idx = now.getUTCFullYear() * 2 + (now.getUTCMonth() >= 6 ? 1 : 0) - back
  const year = Math.floor(idx / 2)
  const h = idx % 2
  const from = new Date(Date.UTC(year, h * 6, 1))
  const to = new Date(Date.UTC(year, h * 6 + 6, 1))
  return { label: `${h ? 'July to December' : 'January to June'} ${year}`, from, to }
}

/** The calendar quarter `back` quarters before the one holding `now` (state reports are filed by quarter). */
export function quarterPeriod(now: Date, back = 0): Period {
  const idx = now.getUTCFullYear() * 4 + Math.floor(now.getUTCMonth() / 3) - back
  const year = Math.floor(idx / 4)
  const q = idx % 4
  const from = new Date(Date.UTC(year, q * 3, 1))
  const to = new Date(Date.UTC(year, q * 3 + 3, 1))
  return { label: `Q${q + 1} ${year} (${fmtMonth(from).split(' ')[0]} to ${fmtMonth(new Date(Date.UTC(year, q * 3 + 2, 1)))})`, from, to }
}

/** A rolling window of `days` ending at `now`, `back` windows earlier. */
export function rollingPeriod(now: Date, days: number, back = 0): Period {
  const to = new Date(now.getTime() - back * days * DAY)
  const from = new Date(to.getTime() - days * DAY)
  return { label: back === 0 ? `Last ${days} days` : `${fmtDay(from)} to ${fmtDay(new Date(to.getTime() - DAY))}`, from, to }
}

/** The report's period and the one before it (for "why it moved"). `previous` moves both one period back. */
export function periodsFor(report: ReportKey, now: Date, previous = false): { current: Period; prior: Period } {
  const b = previous ? 1 : 0
  switch (report) {
    case 'grant': return { current: halfPeriod(now, b), prior: halfPeriod(now, b + 1) }
    case 'activity':
    case 'campaign':
    case 'market': return { current: monthPeriod(now, b), prior: monthPeriod(now, b + 1) }
    case 'attraction':
    case 'employer': return { current: rollingPeriod(now, 90, b), prior: rollingPeriod(now, 90, b + 1) }
    case 'board':
    case 'movers': return { current: rollingPeriod(now, 365, b), prior: rollingPeriod(now, 365, b + 1) }
  }
}

const within = (d: Date | null | undefined, p: Period) => !!d && d.getTime() >= p.from.getTime() && d.getTime() < p.to.getTime()

// ── Headline and why it moved ───────────────────────────────────────────

export interface Headline { label: string; value: string; why: string }

/** What drove a change: the part (a market, a link, an employer) whose count moved most. Its own figures print only when both are safe. */
export function whyItMoved(label: string, cur: number, prev: number | null, parts: { name: string; cur: number; prev: number }[], unit = 'people'): string {
  const c = reportCount(cur)
  if (prev === null) return `This is the first period on record for ${label.toLowerCase()}.`
  const p = reportCount(prev)
  if (c === null || p === null) return `Too few ${unit} to compare with the period before yet (counts under ${REPORT_MIN_CELL} are not shown).`
  const delta = c - p
  if (delta === 0) return `The same as the period before (${p.toLocaleString('en-US')}).`
  const dir = delta > 0 ? 'Up' : 'Down'
  const pctText = p > 0 ? ` (${delta > 0 ? '+' : ''}${Math.round((delta / p) * 100)}%)` : ''
  const lead = `${dir} ${Math.abs(delta).toLocaleString('en-US')} from ${p.toLocaleString('en-US')} the period before${pctText}.`
  const moved = [...parts].filter((x) => Math.sign(x.cur - x.prev) === Math.sign(delta)).sort((a, b) => Math.abs(b.cur - b.prev) - Math.abs(a.cur - a.prev))[0]
  if (!moved) return lead
  const a = reportCount(moved.cur), b = reportCount(moved.prev)
  const detail = a !== null && b !== null ? ` (${b.toLocaleString('en-US')} to ${a.toLocaleString('en-US')})` : ''
  return `${lead} Most of the change came from ${moved.name}${detail}.`
}

// ── People: who the organization reaches ────────────────────────────────

/** One person on the organization's list, as the reports need them: no name, no address, no skills. */
export interface PersonRow {
  listedAt: Date
  joinedAt: Date | null
  /** A market's key (its CBSA code), REGION for the organization's own region, or OTHER / UNKNOWN. */
  market: string
  openToMove: boolean
  firstResumeAt: Date | null
  applications: Date[]
  /** When they reported landing a role, only when they share their outcome. */
  landedAt: Date | null
  /** Mover, returner or local, from what they said at sign-up (originFrom); read from `market` when absent. */
  origin?: Origin
  /** They answered yes or maybe to "Moving to <region>?" at sign-up (journeyDetails.relocationIntent). */
  movingHere?: boolean
  /** When they plan to move, from the same question (journeyDetails.relocationIntent.timing: 0_3, 3_6, 6_12, not_sure). */
  timing?: string | null
}

// ── Movers, returners and locals ────────────────────────────────────────
// Every count of people is split three ways (owner, 2026-12-21): the state grant counts only people from outside the region.
// From what the person says at sign-up: a returner answered yes to "Have you lived in the <region> area before?" (asked after a yes or
// maybe to "Moving to <region>?", journeyDetails.relocationIntent.livedBefore, owner 2026-12-21), or came in through a college's
// "Come home" campaign and either said yes to "Thinking about moving back?" (saved as livedBefore yes whether or not they let the
// college count them: that consent governs what the college sees, not this anonymous split; come-home.ts comeHomeRelocation) or
// said yes to being counted by the college (journeyDetails.comeHome for this organization); a mover answered yes or maybe
// to "Moving to <region>?" or lives outside the region; a local lives in it. Someone who skipped the lived-before question and did
// not come through a Come home campaign is counted by the rule before it: a mover when moving here or living outside the region.

export type Origin = 'mover' | 'returner' | 'local' | 'unknown'

export const ORIGINS: { key: Origin; label: string; note: string }[] = [
  { key: 'mover', label: 'Movers', note: 'From outside the region' },
  { key: 'returner', label: 'Returners', note: 'Former residents coming home' },
  { key: 'local', label: 'Locals', note: 'Already live in the region' },
  { key: 'unknown', label: 'Not given', note: 'Did not say where they live' },
]

/** A person's origin from their sign-up answers and where they live (`market`, as loadPeople buckets it). */
export function originFrom(a: { market: string; comeHome: boolean; intent: string | null | undefined; livedBefore?: string | null }): Origin {
  if (a.comeHome) return 'returner'
  if (a.livedBefore === 'yes' && (a.intent === 'yes' || a.intent === 'maybe')) return 'returner'
  if (a.intent === 'yes' || a.intent === 'maybe') return 'mover'
  if (a.market === REGION) return 'local'
  if (a.market === UNKNOWN) return 'unknown'
  return 'mover'
}

export const originOf = (p: Pick<PersonRow, 'origin' | 'market'>): Origin => p.origin ?? originFrom({ market: p.market, comeHome: false, intent: null })

export interface OriginSplit {
  mover: ReportCell
  returner: ReportCell
  local: ReportCell
  unknown: ReportCell
  /** Movers and returners: the people the grant counts. */
  outside: ReportCell
  total: ReportCell
}

/**
 * The split of a group of people, under the privacy rule. The report also prints the total and "from outside the region", so the
 * cells come in two pairs whose sums are known (movers + returners, locals + not given): when one cell of a pair is withheld the
 * other is withheld too, or it could be worked out by subtraction.
 */
export function originSplit(people: Pick<PersonRow, 'origin' | 'market'>[]): OriginSplit {
  const n: Record<Origin, number> = { mover: 0, returner: 0, local: 0, unknown: 0 }
  for (const p of people) n[originOf(p)]++
  const shown = (k: Origin) => reportCount(n[k]) !== null
  const pair = (a: Origin, b: Origin) => {
    const hide = !shown(a) || !shown(b)
    const cell = (k: Origin): ReportCell => (!hide ? cellOf(n[k]) : { value: null, text: n[k] > 0 && n[k] < REPORT_MIN_CELL ? `Fewer than ${REPORT_MIN_CELL}` : 'Withheld' })
    return [cell(a), cell(b)] as const
  }
  const [mover, returner] = pair('mover', 'returner')
  const [local, unknown] = pair('local', 'unknown')
  return { mover, returner, local, unknown, outside: cellOf(n.mover + n.returner), total: cellOf(people.length) }
}

/** "Moving here" gap line (owner, 2026-12-21): what people say against what is confirmed; confirmed moves are a Complete report. */
export interface GapLine { saying: ReportCell; confirmed: MoveSection | null }

export function gapLine(people: Pick<PersonRow, 'joinedAt' | 'movingHere' | 'origin' | 'market'>[], period: Period, confirmed: MoveSection | null): GapLine {
  const saying = people.filter((p) => within(p.joinedAt, period) && (p.movingHere || originOf(p) === 'returner')).length
  return { saying: cellOf(saying), confirmed }
}

export const REGION = 'REGION'
export const OTHER = 'OTHER'
export const UNKNOWN = 'UNKNOWN'

export interface ReportCell { value: number | null; text: string }
const cellOf = (n: number): ReportCell => ({ value: reportCount(n), text: reportCountText(n) })
const columnOf = (ns: number[]): ReportCell[] => suppressColumn(ns).map((v) => ({ value: v, text: v === null ? `Fewer than ${REPORT_MIN_CELL}` : v.toLocaleString('en-US') }))

export interface MarketName { key: string; name: string }

export interface GrantLine { key: string; label: string; cell: ReportCell | null; text: string; note?: string }

export interface GrantReport {
  period: Period
  headline: Headline
  lines: GrantLine[]
  byMarket: { key: string; name: string; reached: ReportCell; signedUp: ReportCell }[]
  /** Moves and hires from the mover check-ins, each level on its own (null before check-ins can be read). */
  moves: MoveSection | null
  /** Signed up, applied and hired, each split into movers, returners and locals. */
  split?: { key: string; label: string; split: OriginSplit }[]
  /** The organization's state grant (grant-config.ts): goals, the two application lines, leads, and every count by county. */
  program?: GrantProgramReport | null
}

/** The move and hire levels from mover check-ins (src/lib/workforce/move-verification.ts), never blended into one number. */
export interface MoveSection {
  rule: RecruitedRule
  ruleLabel: string
  lines: MoveLine[]
  /** People sent at least one check-in, as the report prints it. */
  asked: string
  /** The same, as a number: figures from check-ins show once it reaches CHECKINS_MIN (src/lib/regions/portal-thresholds.ts). */
  askedCount: number
}

/** The levels as a report section, under the privacy rule (counts under 10 withheld) unless `staff`. */
export function moveSection(counts: MoveCounts, rule: RecruitedRule, staff = false): MoveSection {
  return { rule, ruleLabel: RECRUITED_RULES.find((r) => r.key === rule)!.label, lines: moveLines(counts, rule, staff), asked: staff ? counts.asked.toLocaleString('en-US') : reportCountText(counts.asked), askedCount: counts.asked }
}

/** The Movers report: its headline and the levels; the staff list of people is read by the screen, never cached or exported. */
export interface MoversReport {
  period: Period
  headline: Headline
  moves: MoveSection
}

const qualified = (p: PersonRow) => p.market !== REGION && p.market !== UNKNOWN && p.openToMove && !!p.firstResumeAt

/** Market rows: the region first, then the tracked markets, then everywhere else. */
function marketRows(people: PersonRow[], markets: MarketName[], count: (p: PersonRow[]) => number[]) {
  const order = [{ key: REGION, name: 'Your region' }, ...markets, { key: OTHER, name: 'Other places' }, { key: UNKNOWN, name: 'Location not given' }]
  const known = new Set(order.map((o) => o.key))
  const bucket = (p: PersonRow) => (known.has(p.market) ? p.market : OTHER)
  return order.map((o) => ({ ...o, counts: count(people.filter((p) => bucket(p) === o.key)) }))
}

/** Applications flagged to member employers and how many the employer opened (Get noticed, src/lib/get-noticed/). Counts only. */
export interface NoticedCounts { flagged: number; seen: number }

export const NOTICED_NOTE = 'People from your board who applied in a member employer’s own system and shared their Dossier (their candidate profile) with it; opened means the employer opened that Dossier.'

/** The two Get noticed counts as report cells, under the privacy rule (counts under 10 withheld). */
export function noticedCells(n: NoticedCounts | null): { flagged: ReportCell; seen: ReportCell } | null {
  return n ? { flagged: cellOf(n.flagged), seen: cellOf(n.seen) } : null
}

/**
 * "Relocation timing" (the region question asks it at sign-up): of the period's sign-ups who said they are moving here, how many plan
 * to move within six months. A funder's report prints a line only when it has data, so the line is left out until REPORT_MIN_CELL
 * people answered the timing question (never "Not collected yet", never a count under the privacy threshold).
 */
export function timingLines(joined: Pick<PersonRow, 'movingHere' | 'timing'>[]): GrantLine[] {
  const answered = joined.filter((p) => p.movingHere && !!p.timing)
  if (reportCount(answered.length) === null || answered.length === 0) return []
  const soon = answered.filter((p) => p.timing === '0_3' || p.timing === '3_6').length
  return [{ key: 'relocation_timing', label: 'Plan to move within six months', cell: cellOf(soon), text: reportCountText(soon), note: `Of ${reportCountText(answered.length).toLowerCase()} people moving here who said when, at sign-up.` }]
}

/**
 * `alumniSignups`: sign-ups this period through colleges' "Come home" alumni campaigns (src/lib/alumni/come-home.ts), printed as
 * their own line and never blended into another; null leaves the line out (no alumni campaign yet).
 */
export function buildGrantReport(people: PersonRow[], markets: MarketName[], period: Period, prior: Period, moves: MoveSection | null = null, noticed: NoticedCounts | null = null, alumniSignups: number | null = null, suggested: Suggested | null = null): GrantReport {
  const joined = (p: Period) => people.filter((x) => within(x.joinedAt, p))
  const cur = joined(period)
  const prev = joined(prior)
  const reached = people.filter((x) => within(x.listedAt, period)).length
  const resumes = people.filter((x) => within(x.firstResumeAt, period)).length
  const interest = cur.filter(qualified).length
  const applications = people.reduce((n, x) => n + x.applications.filter((d) => within(d, period)).length, 0)
  const appliers = people.filter((x) => x.applications.some((d) => within(d, period))).length
  const hires = people.filter((x) => within(x.landedAt, period)).length
  const rows = marketRows(people, markets, (ps) => [ps.filter((x) => within(x.listedAt, period)).length, ps.filter((x) => within(x.joinedAt, period)).length])
  const reachedCol = columnOf(rows.map((r) => r.counts[0]))
  const signedCol = columnOf(rows.map((r) => r.counts[1]))
  const prevRows = marketRows(people, markets, (ps) => [ps.filter((x) => within(x.joinedAt, prior)).length])
  const line = (key: string, label: string, n: number, note?: string): GrantLine => ({ key, label, cell: cellOf(n), text: reportCountText(n), note })
  return {
    period,
    headline: {
      label: 'Signed up',
      value: reportCountText(cur.length),
      why: whyItMoved('Sign-ups', cur.length, prev.length, rows.map((r, i) => ({ name: r.key === REGION ? 'your region' : r.name, cur: r.counts[1], prev: prevRows[i].counts[0] }))),
    },
    lines: [
      line('reached', 'Reached (added to your list)', reached),
      line('signed_up', 'Signed up', cur.length),
      ...(alumniSignups === null ? [] : [line('alumni_campaigns', 'Alumni campaigns: signed up', alumniSignups, 'Alumni of partner colleges who live outside the region, through each college’s “Come home” link or invitation. Also counted in Signed up.')]),
      ...(suggested ? [suggestedGrantLine(suggested)] : []),
      line('resumes', 'Uploaded a résumé', resumes),
      line('qualified', 'Qualified interest', interest, 'Signed up this period, lives outside your region, open to moving, résumé on file.'),
      ...timingLines(cur),
      line('applications', 'Applications', applications, appliers > 0 ? `From ${reportCountText(appliers).toLowerCase()} people.` : undefined),
      ...(noticed ? [line('seen', 'Applications seen by employers', noticed.seen, NOTICED_NOTE)] : []),
      line('hires', 'Hired (reported)', hires, hires > appliers
        ? 'Only people who share their outcome. More than applied here: most people are hired through applications on employers’ own sites, which this report cannot see.'
        : 'Only people who share their outcome.'),
      ...(moves ? [{ key: 'moves', label: 'Recruited households', cell: null, text: moves.lines[0].text, note: `${moves.ruleLabel}. Each level is below.` }] : []),
    ],
    moves,
    byMarket: rows.map((r, i) => ({ key: r.key, name: r.name, reached: reachedCol[i], signedUp: signedCol[i] })),
    split: [
      { key: 'signed_up', label: 'Signed up', split: originSplit(cur) },
      { key: 'applied', label: 'Applied to a job', split: originSplit(people.filter((x) => x.applications.some((d) => within(d, period)))) },
      { key: 'hires', label: 'Hired (reported)', split: originSplit(people.filter((x) => within(x.landedAt, period))) },
    ],
  }
}

/**
 * "Suggested on NextChapter" (src/lib/regions/relocation-prompt.ts): the organization's region suggested to job seekers anywhere on
 * NextChapter. Its own line in every report, never blended into the campaign links. `sample`: the demo's made-up figures.
 */
export interface Suggested { counts: SuggestedCounts; sample: boolean }
export interface SuggestedSection { title: string; note: string; lines: SuggestedLine[]; sample: boolean }

export function suggestedSection(s: Suggested): SuggestedSection {
  return { title: SUGGESTED_TITLE, note: SUGGESTED_NOTE, lines: suggestedLines(s.counts), sample: s.sample }
}

function suggestedGrantLine(s: Suggested): GrantLine {
  const [shown, opened, asked, moved] = suggestedLines(s.counts)
  return {
    key: 'suggested_on_nextchapter',
    label: `${SUGGESTED_TITLE}: asked for your help moving`,
    cell: { value: reportCount(s.counts.optedIn), text: asked.text },
    text: asked.text,
    note: `${s.sample ? 'Sample figures. ' : ''}Shown your region: ${shown.text.toLowerCase()}; opened it: ${opened.text.toLowerCase()}; moved (address confirmed): ${moved.text.toLowerCase()}. Job seekers anywhere on NextChapter who said they would move. Also counted in Signed up once they join.`,
  }
}

// ── Board summary ───────────────────────────────────────────────────────

export interface BoardSummary {
  period: Period
  headline: Headline
  numbers: { label: string; text: string; note: string }[]
  /** Sign-ups by month, oldest first; null where the month is under the threshold. */
  chart: { month: string; value: number | null }[]
  /** The year's sign-ups split into movers, returners and locals. */
  split?: OriginSplit
}

export function buildBoardSummary(people: PersonRow[], markets: MarketName[], now: Date): BoardSummary {
  const { current, prior } = periodsFor('board', now)
  const grant = buildGrantReport(people, markets, current, prior)
  const interest = people.filter((x) => within(x.joinedAt, current) && qualified(x)).length
  const hires = people.filter((x) => within(x.landedAt, current)).length
  const chart = Array.from({ length: 12 }, (_, i) => {
    const m = monthPeriod(now, 11 - i)
    const n = people.filter((x) => within(x.joinedAt, m)).length
    return { month: new Intl.DateTimeFormat('en-US', { month: 'short', timeZone: 'UTC' }).format(m.from), value: reportCount(n) }
  })
  return {
    period: current,
    headline: grant.headline,
    numbers: [
      { label: 'Signed up', text: grant.headline.value, note: 'People who joined through your organization in the last 12 months.' },
      { label: 'Qualified interest', text: reportCountText(interest), note: 'Live outside your region, open to moving, résumé on file.' },
      { label: 'Hired', text: reportCountText(hires), note: 'Reported a new role. Only people who share their outcome.' },
    ],
    chart,
    split: originSplit(people.filter((x) => within(x.joinedAt, current))),
  }
}

// ── Monthly activity (Essentials reporting) ─────────────────────────────
// Visitors and where they came from, sign-ups and applications, each split into movers, returners and locals. The same builder
// makes the quarterly CSV for the state report (quarterPeriod).

export interface ActivitySource { key: string; label: string; visits: number | null; signups: ReportCell; note: string }

export interface ActivityReport {
  period: Period
  headline: Headline
  rows: { key: 'signups' | 'applied' | 'hired'; label: string; note: string; split: OriginSplit }[]
  /** Applications sent in the period (a person can send several). */
  applications: ReportCell
  sources: ActivitySource[]
  /** "Suggested on NextChapter" (its own line: not visits to your links, not sign-ups). */
  suggested: { shown: ReportCell; opened: ReportCell; asked: ReportCell } | null
  /** Views of the jobs posted through your board in the period, null before view counting started. */
  boardViews: number | null
  /** Visitors to the organization's region board by source (src/lib/regions/board-visits.ts); null when it runs no board or before counting. */
  boardVisitors: BoardVisitors | null
  trackingFrom: string
  /**
   * The figures that are always full, which the report leads with until the split has enough people (portal-thresholds.ts): open
   * jobs and employers hiring on the region board (null without a board) and views of the jobs posted through it.
   */
  glance?: { openJobs: number | null; employers: number | null; jobViews: number | null }
  /** The state grant's figures for the month, by county (grant-program.ts), for an organization with a grant. */
  program?: GrantProgramReport | null
}

export interface BoardVisitors { total: number; rows: { source: string; label: string; visits: number }[]; from: string }

/** The board's visitors as report lines: most visits first, campaign links by their names. */
export function boardVisitorLines(rows: { source: string; visits: number }[], links: { key: string; label: string }[], from: string): BoardVisitors {
  const lines = rows.filter((r) => r.visits > 0).map((r) => ({ source: r.source, label: boardVisitLabel(r.source, links), visits: r.visits })).sort((x, y) => y.visits - x.visits || x.label.localeCompare(y.label))
  return { total: lines.reduce((n, r) => n + r.visits, 0), rows: lines, from }
}

/** Board visitors are counted without knowing who they are, so they are never split into movers, returners and locals. */
export const BOARD_VISITORS_NOTE = 'Visitors are counted without knowing who they are, so they are not split into movers, returners and locals; sign-ups are.'

export function buildActivityReport(a: {
  people: PersonRow[]; period: Period; prior: Period; links: CampaignLink[]; counts: Map<string, CampaignCounts>; suggested: Suggested | null; boardViews: number | null; trackingFrom: string
  /** The region board's visits in the period by source, null when the organization runs no board or before counting started. */
  boardVisits?: { source: string; visits: number }[] | null
}): ActivityReport {
  const { people, period, prior } = a
  const joined = people.filter((p) => within(p.joinedAt, period))
  const joinedPrev = people.filter((p) => within(p.joinedAt, prior))
  const applied = people.filter((p) => p.applications.some((d) => within(d, period)))
  const hired = people.filter((p) => within(p.landedAt, period))
  const applications = people.reduce((n, p) => n + p.applications.filter((d) => within(d, period)).length, 0)
  const get = (k: string) => a.counts.get(k) ?? { visits: 0, signups: 0 }
  const paid = a.links.filter((l) => !l.partnerId)
  const alumni = a.links.filter((l) => !!l.partnerId)
  const alumniVisits = alumni.reduce((n, l) => n + get(l.key).visits, 0)
  const alumniSignups = alumni.reduce((n, l) => n + get(l.key).signups, 0)
  const linked = paid.reduce((n, l) => n + get(l.key).signups, 0) + alumniSignups
  const raw: { key: string; label: string; visits: number | null; signups: number; note: string }[] = [
    ...paid.map((l) => ({ key: l.key, label: l.label, visits: get(l.key).visits, signups: get(l.key).signups, note: 'Campaign link' })),
    ...(alumni.length ? [{ key: 'come-home', label: 'Come home campaigns', visits: alumniVisits, signups: alumniSignups, note: 'Partner colleges’ alumni outside the region' }] : []),
    { key: 'board', label: 'Your job board and everything else', visits: null, signups: Math.max(0, joined.length - linked), note: 'Your board, its job alerts, invitations and word of mouth' },
  ]
  const col = columnOf(raw.map((r) => r.signups))
  const byOrigin = (o: Origin) => ({ name: ORIGINS.find((x) => x.key === o)!.label.toLowerCase(), cur: joined.filter((p) => originOf(p) === o).length, prev: joinedPrev.filter((p) => originOf(p) === o).length })
  const sug = a.suggested ? suggestedLines(a.suggested.counts) : null
  return {
    period,
    headline: {
      label: 'Signed up',
      value: reportCountText(joined.length),
      why: whyItMoved('Sign-ups', joined.length, joinedPrev.length || people.some((p) => p.joinedAt && p.joinedAt < prior.to) ? joinedPrev.length : null, (['mover', 'returner', 'local'] as Origin[]).map(byOrigin)),
    },
    rows: [
      { key: 'signups', label: 'Signed up', note: 'People who joined through your organization.', split: originSplit(joined) },
      { key: 'applied', label: 'Applied to a job', note: 'People who sent at least one application through NextChapter.', split: originSplit(applied) },
      { key: 'hired', label: 'Hired (reported)', note: 'Reported a new role. Only people who share their outcome.', split: originSplit(hired) },
    ],
    applications: cellOf(applications),
    sources: raw.map((r, i) => ({ key: r.key, label: r.label, visits: r.visits, signups: col[i], note: r.note })),
    suggested: sug ? { shown: { value: reportCount(a.suggested!.counts.prompted), text: sug[0].text }, opened: { value: reportCount(a.suggested!.counts.clicked), text: sug[1].text }, asked: { value: reportCount(a.suggested!.counts.optedIn), text: sug[2].text } } : null,
    boardViews: a.boardViews,
    boardVisitors: a.boardVisits ? boardVisitorLines(a.boardVisits, a.links, BOARD_VISITS_FROM) : null,
    trackingFrom: a.trackingFrom,
  }
}

/** The split as CSV columns, the cells as the report prints them. */
export const splitCsv = (s: OriginSplit) => ({ movers: s.mover.text, returners: s.returner.text, locals: s.local.text, location_not_given: s.unknown.text, from_outside_the_region: s.outside.text, total: s.total.text })

// ── Campaign report ─────────────────────────────────────────────────────

export interface CampaignLink {
  key: string
  label: string
  market: string | null
  target: string | null
  /** The job family it is about (SOC major group, "15"; src/lib/campaigns/campaign-links.ts), when one was picked. */
  family?: string
  /** A link made for an event: its date ("2027-02-12") and place. The link lands on the event page (/events/e/<slug>/<key>). */
  event?: { date: string; place: string }
  /** A college's "Come home" alumni campaign (src/lib/alumni/come-home.ts): the college, an EcosystemPartner id. Reported on its own line. */
  partnerId?: string
}
export interface CampaignCounts { visits: number; signups: number }

export type CampaignRow = { key: string; label: string; market: string; visits: number; signups: ReportCell; spend: number | null; costPerSignup: number | null; /** The first counted visit (ISO), set by the loader; null before anyone clicked. */ liveSince?: string | null }

export interface CampaignReport {
  period: Period
  /** Paid and posted links only: alumni campaigns are never blended into it. */
  headline: Headline
  rows: CampaignRow[]
  /** Colleges' "Come home" alumni campaigns (src/lib/alumni/come-home.ts), their own line and their own rows. */
  alumni: { visits: number; signups: ReportCell; rows: CampaignRow[] }
  /** "Suggested on NextChapter": its own section, not paid or posted links. Absent when the organization does not have it. */
  suggested?: SuggestedSection | null
  trackingFrom: string
  /** The busiest link has CAMPAIGN_VISITS_MIN visits this period or the one before (portal-thresholds.ts); set by the loader. */
  enough?: boolean
}

export function buildCampaignReport(links: CampaignLink[], cur: Map<string, CampaignCounts>, prev: Map<string, CampaignCounts>, spend: Record<string, number>, period: Period, marketName: (key: string | null) => string, trackingFrom: string): CampaignReport {
  const get = (m: Map<string, CampaignCounts>, k: string) => m.get(k) ?? { visits: 0, signups: 0 }
  const rowsOf = (ls: CampaignLink[]): CampaignRow[] => {
    const signups = columnOf(ls.map((l) => get(cur, l.key).signups))
    return ls.map((l, i) => {
      const c = get(cur, l.key)
      const s = spend[l.key] ?? null
      return {
        key: l.key, label: l.label, market: l.partnerId ? 'Alumni outside the region' : marketName(l.market), visits: c.visits, signups: signups[i], spend: s,
        // Only on a safe count: dollars divided by a small number gives the number away.
        costPerSignup: s !== null && signups[i].value ? s / (signups[i].value as number) : null,
      }
    })
  }
  const paid = links.filter((l) => !l.partnerId)
  const alumni = links.filter((l) => !!l.partnerId)
  const total = paid.reduce((n, l) => n + get(cur, l.key).signups, 0)
  const totalPrev = paid.reduce((n, l) => n + get(prev, l.key).signups, 0)
  const anyPrev = paid.some((l) => prev.has(l.key))
  return {
    period,
    rows: rowsOf(paid),
    alumni: { visits: alumni.reduce((n, l) => n + get(cur, l.key).visits, 0), signups: cellOf(alumni.reduce((n, l) => n + get(cur, l.key).signups, 0)), rows: rowsOf(alumni) },
    trackingFrom,
    headline: {
      label: 'Sign-ups from your links',
      value: reportCountText(total),
      why: whyItMoved('Sign-ups from your links', total, anyPrev || totalPrev > 0 ? totalPrev : null, paid.map((l) => ({ name: l.label, cur: get(cur, l.key).signups, prev: get(prev, l.key).signups }))),
    },
  }
}

/** A link's key from its label: lower case, words joined by dashes, at most 40 characters. */
export const linkKey = (label: string) => label.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40)

export const CAMPAIGN_LINK_LIMIT = 30

/** Campaign links stored on the organization (Institution.enabledFeatures.campaignLinks). Bad entries are dropped. */
export function readCampaignLinks(enabledFeatures: unknown): CampaignLink[] {
  const raw = (enabledFeatures as { campaignLinks?: unknown } | null)?.campaignLinks
  if (!Array.isArray(raw)) return []
  return raw
    .filter((x): x is { key: string; label: string; market?: unknown; target?: unknown; family?: unknown; event?: unknown; partnerId?: unknown } => !!x && typeof x === 'object' && typeof (x as { key?: unknown }).key === 'string' && typeof (x as { label?: unknown }).label === 'string')
    .map((x) => {
      const ev = x.event as { date?: unknown; place?: unknown } | null | undefined
      return {
        key: x.key, label: x.label, market: typeof x.market === 'string' && x.market ? x.market : null, target: typeof x.target === 'string' ? cleanTarget(x.target) : null,
        ...(typeof x.family === 'string' && /^\d{2}$/.test(x.family) ? { family: x.family } : {}),
        ...(ev && typeof ev.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(ev.date) && typeof ev.place === 'string' ? { event: { date: ev.date, place: ev.place.slice(0, 120) } } : {}),
        ...(typeof x.partnerId === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(x.partnerId) ? { partnerId: x.partnerId } : {}),
      }
    })
    .slice(0, CAMPAIGN_LINK_LIMIT)
}

/** Spend entered for a month, dollars by link key (Institution.enabledFeatures.campaignSpend["YYYY-MM"]). */
export function readCampaignSpend(enabledFeatures: unknown, month: string): Record<string, number> {
  const raw = (enabledFeatures as { campaignSpend?: Record<string, unknown> } | null)?.campaignSpend?.[month]
  if (!raw || typeof raw !== 'object') return {}
  return Object.fromEntries(Object.entries(raw as Record<string, unknown>).filter((e): e is [string, number] => typeof e[1] === 'number' && Number.isFinite(e[1]) && e[1] >= 0))
}

/** The cookie that credits a sign-up to the campaign link the person came in through: "<slug>|<link key>". */
export const CAMPAIGN_COOKIE = 'nc_campaign'

const SITE = 'https://launchyournextchapter.com'

/** A link's destination: a path on this site (or a full launchyournextchapter.com address). Anything else is refused (null). */
export function cleanTarget(raw: string | null | undefined): string | null {
  const t = (raw ?? '').trim()
  if (!t) return null
  const path = t.startsWith(SITE) ? t.slice(SITE.length) || '/' : t
  if (!path.startsWith('/') || path.startsWith('//') || /[\\\s]/.test(path)) return null
  return path.slice(0, 300)
}

/** Where a campaign link sends a visitor: its target, else the organization's portal. */
export const campaignTarget = (target: string | null, slug: string) => cleanTarget(target) ?? `/i/${slug}`

/** The link a campaign cookie credits for this organization, or null. */
export function campaignFromCookie(value: string | null | undefined, slug: string): string | null {
  if (!value) return null
  const [s, key] = value.split('|')
  return s === slug && key && /^[a-z0-9-]{1,40}$/.test(key) ? key : null
}

export const monthKey = (p: Period) => p.from.toISOString().slice(0, 7)

/** The markets an organization tracks (Institution.enabledFeatures.trackedMarkets): CBSA codes, as strings or { cbsa }. */
export function readTrackedMarkets(enabledFeatures: unknown): string[] {
  const raw = (enabledFeatures as { trackedMarkets?: unknown } | null)?.trackedMarkets
  if (!Array.isArray(raw)) return []
  const codes = raw.map((x) => (typeof x === 'string' ? x : x && typeof x === 'object' && typeof (x as { cbsa?: unknown }).cbsa === 'string' ? (x as { cbsa: string }).cbsa : null))
  return [...new Set(codes.filter((c): c is string => !!c && /^\d{5}$/.test(c)))].slice(0, 12)
}

// ── Market tracker ──────────────────────────────────────────────────────

/** The figures the tracker shows for one metro (from the monthly metro scan, BoardFigure 'metro-stats'). */
export interface MetroFigures {
  cbsa: string
  name: string
  openings: number
  openingsPer1k: number | null
  layoffsPer1k: number | null
  aiOpeningExposure: number | null
  payMed: number | null
  wcGrowth: number | null
}

export interface MarketTracker {
  period: Period
  headline: Headline
  rows: (MetroFigures & { own: boolean })[]
  layoffs: { notices: number; workers: number; prevWorkers: number }
  edition: string | null
  /** Private-sector jobs and pay by industry, 2015 to 2025, summed over the organization's own counties (QCEW); null when none is built. */
  history?: AreaWageHistory | null
  /** AI and your workforce: white-collar jobs by AI exposure, AI-skill openings and pay (./ai-retraining.ts); null when no region is set. */
  ai?: AiWorkforce | null
}

const avg = (xs: (number | null)[]) => {
  const v = xs.filter((x): x is number => x !== null)
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null
}

export function buildMarketTracker(own: MetroFigures | null, tracked: MetroFigures[], layoffs: MarketTracker['layoffs'], period: Period, edition: string | null): MarketTracker {
  const rows = [...(own ? [{ ...own, own: true }] : []), ...tracked.filter((t) => t.cbsa !== own?.cbsa).map((t) => ({ ...t, own: false }))]
  const others = rows.filter((r) => !r.own)
  const theirs = avg(others.map((r) => r.openingsPer1k))
  const best = [...others].filter((r) => r.openingsPer1k !== null).sort((a, b) => (b.openingsPer1k ?? 0) - (a.openingsPer1k ?? 0))[0]
  let why: string
  if (!own || own.openingsPer1k === null) why = 'Set your region in Admin to compare it with the markets you track.'
  else if (theirs === null) why = 'Add markets to track to see how your region compares.'
  else {
    const gap = own.openingsPer1k - theirs
    why = `${Math.abs(gap) < 0.5 ? 'About the same as' : gap > 0 ? `${gap.toFixed(1)} more than` : `${Math.abs(gap).toFixed(1)} fewer than`} the average of the ${others.length} ${others.length === 1 ? 'market' : 'markets'} you track (${theirs.toFixed(1)})${best && best.cbsa !== own.cbsa ? `; ${best.name} leads with ${best.openingsPer1k!.toFixed(1)}` : ''}.`
    const d = layoffs.workers - layoffs.prevWorkers
    if (layoffs.workers || layoffs.prevWorkers) why += ` Layoff notices in your region this month cover ${layoffs.workers.toLocaleString('en-US')} workers, ${d === 0 ? 'the same as' : d > 0 ? `${d.toLocaleString('en-US')} more than` : `${Math.abs(d).toLocaleString('en-US')} fewer than`} last month.`
  }
  return {
    period,
    rows,
    layoffs,
    edition,
    headline: { label: 'Open white-collar jobs per 1,000 workers in your region', value: own?.openingsPer1k == null ? '—' : own.openingsPer1k.toFixed(1), why },
  }
}

// ── Employer report ─────────────────────────────────────────────────────

export interface EmployerInput { name: string; connected: boolean; applicants: number; relocating: number; prevApplicants: number }

export interface EmployerReport {
  period: Period
  headline: Headline
  rows: { name: string; connected: boolean; applicants: ReportCell; relocating: ReportCell; relocatingShare: number | null }[]
  /** Movers' interest in each member employer's jobs (relocation-network.ts), attached by the loader. */
  movers?: MoverInterestRow[]
  /** Applications flagged to member employers and seen by them in the period (src/lib/get-noticed/), attached by the loader. */
  noticed?: { flagged: ReportCell; seen: ReportCell } | null
}

export function buildEmployerReport(employers: EmployerInput[], period: Period): EmployerReport {
  const sorted = [...employers].sort((a, b) => b.applicants - a.applicants || a.name.localeCompare(b.name))
  const apps = columnOf(sorted.map((e) => e.applicants))
  const reloc = columnOf(sorted.map((e) => e.relocating))
  const total = employers.reduce((n, e) => n + e.applicants, 0)
  const prev = employers.reduce((n, e) => n + e.prevApplicants, 0)
  return {
    period,
    rows: sorted.map((e, i) => ({ name: e.name, connected: e.connected, applicants: apps[i], relocating: reloc[i], relocatingShare: apps[i].value === null || reloc[i].value === null ? null : reportShare(e.relocating, e.applicants) })),
    headline: {
      label: 'People who applied to your member employers',
      value: reportCountText(total),
      why: employers.some((e) => e.connected)
        ? whyItMoved('Applicants', total, prev, sorted.map((e) => ({ name: e.name, cur: e.applicants, prev: e.prevApplicants })), 'applicants')
        : 'No member employer has connected a hiring login yet. Invite them from Employers › Members.',
    },
  }
}

// ── CSV ─────────────────────────────────────────────────────────────────

/** Rows for the export: what the screen shows, with withheld cells written as the words the screen uses. */
export function csvRows(report: ActivityReport | GrantReport | BoardSummary | CampaignReport | MarketTracker | EmployerReport | AttractionReport | MoversReport, key: ReportKey): Record<string, string | number | null>[] {
  const head = { period: report.period.label }
  switch (key) {
    case 'activity': {
      const r = report as ActivityReport
      const blank = { movers: null, returners: null, locals: null, location_not_given: null, from_outside_the_region: null, total: null, visits: null, note: '' }
      return [
        ...r.rows.map((x) => ({ ...head, section: 'People', item: x.label, ...blank, ...splitCsv(x.split), note: x.note })),
        { ...head, section: 'People', item: 'Applications sent', ...blank, total: r.applications.text, note: 'A person can send several.' },
        ...r.sources.map((x) => ({ ...head, section: 'Where they came from', item: x.label, ...blank, visits: x.visits, total: x.signups.text, note: `${x.note}. Total is sign-ups.` })),
        ...(r.suggested ? [{ ...head, section: 'Where they came from', item: SUGGESTED_TITLE, ...blank, visits: r.suggested.opened.text, total: r.suggested.asked.text, note: `Shown your region: ${r.suggested.shown.text}. Visits is people who opened it; total is people who asked for help moving.` }] : []),
        ...(r.boardViews !== null ? [{ ...head, section: 'Your board', item: 'Views of jobs posted through your board', ...blank, visits: r.boardViews, note: 'Jobs posted in the period; one view per network a job every 12 hours.' }] : []),
        ...(r.boardVisitors
          ? [
              ...r.boardVisitors.rows.map((x) => ({ ...head, section: 'Board visitors', item: x.label, ...blank, visits: x.visits, note: 'Visitors to your job board from this source. Not split into movers, returners and locals.' })),
              { ...head, section: 'Board visitors', item: 'All board visitors', ...blank, visits: r.boardVisitors.total, note: `One per browser session. Collected from ${r.boardVisitors.from}. ${BOARD_VISITORS_NOTE}` },
            ]
          : []),
        ...(r.program ? programCountyCsv(r.program, head.period) : []),
      ]
    }
    case 'movers':
      return moveCsvRows((report as MoversReport).moves, report.period.label)
    case 'grant': {
      const r = report as GrantReport
      return [
        ...(r.split ? r.split.map((x) => ({ ...head, section: 'Movers, returners and locals', item: x.label, value: x.split.total.text, note: `Movers ${x.split.mover.text}; returners ${x.split.returner.text}; locals ${x.split.local.text}; not given ${x.split.unknown.text}; from outside the region ${x.split.outside.text}` })) : []),
        ...r.lines.map((l) => ({ ...head, section: 'Totals', item: l.label, value: l.text, note: l.note ?? '' })),
        ...r.byMarket.flatMap((m) => [
          { ...head, section: 'Reached by market', item: m.name, value: m.reached.text, note: '' },
          { ...head, section: 'Signed up by market', item: m.name, value: m.signedUp.text, note: '' },
        ]),
        ...(r.moves ? moveCsvRows(r.moves, report.period.label) : []),
        ...(r.program ? grantProgramCsvRows(r.program).map((x) => ({ ...x, section: `${r.program!.name}: ${x.section}` })) : []),
      ]
    }
    case 'board': {
      const r = report as BoardSummary
      return [
        ...r.numbers.map((n) => ({ ...head, section: 'Summary', item: n.label, value: n.text, note: n.note })),
        ...(r.split ? [{ ...head, section: 'Signed up by origin', item: 'Movers', value: r.split.mover.text, note: 'From outside the region' }, { ...head, section: 'Signed up by origin', item: 'Returners', value: r.split.returner.text, note: 'Former residents coming home' }, { ...head, section: 'Signed up by origin', item: 'Locals', value: r.split.local.text, note: '' }, { ...head, section: 'Signed up by origin', item: 'From outside the region', value: r.split.outside.text, note: 'Movers and returners' }] : []),
        ...r.chart.map((c) => ({ ...head, section: 'Sign-ups by month', item: c.month, value: c.value === null ? `Fewer than ${REPORT_MIN_CELL}` : c.value, note: '' })),
      ]
    }
    case 'campaign': {
      const r = report as CampaignReport
      const row = (kind: string) => (x: CampaignRow) => ({ ...head, kind, link: x.label, market: x.market, live_since: x.liveSince ? x.liveSince.slice(0, 10) : null, visits: x.visits, signups: x.signups.text, spend_usd: x.spend, cost_per_signup_usd: x.costPerSignup === null ? null : Math.round(x.costPerSignup * 100) / 100 })
      const suggested = (r.suggested?.lines ?? []).map((l) => ({ ...head, kind: SUGGESTED_TITLE, link: l.label, market: 'Anywhere on NextChapter', live_since: null, visits: null, signups: l.text, spend_usd: null, cost_per_signup_usd: null }))
      return [...r.rows.map(row('Campaign link')), ...r.alumni.rows.map(row('Alumni campaign')), ...suggested]
    }
    case 'market': {
      const r = report as MarketTracker
      const round = (v: number | null, d = 1) => (v === null ? null : Math.round(v * 10 ** d) / 10 ** d)
      return r.rows.map((x) => ({
        ...head, metro: x.name, cbsa: x.cbsa, your_region: x.own ? 'yes' : 'no', open_jobs: x.openings, open_jobs_per_1000_workers: round(x.openingsPer1k), layoffs_per_1000_workers: round(x.layoffsPer1k, 2),
        ai_exposure_of_open_jobs_pct: x.aiOpeningExposure === null ? null : round(x.aiOpeningExposure * 100), median_white_collar_pay_oews: x.payMed, white_collar_job_growth_pct: x.wcGrowth === null ? null : round(x.wcGrowth * 100), edition: r.edition,
      }))
    }
    case 'attraction': {
      const r = report as AttractionReport
      const p = (x: number | null) => (x === null ? null : Math.round(x * 1000) / 10)
      return [
        ...r.byMarket.map((m) => ({ ...head, section: 'By source market', item: m.name, signed_up: m.signups.text, plan_to_move: m.planning.text, within_6_months: m.soon.text, households: m.households.text, people_in_households: m.people.text, demand_pct: null, incoming_pct: null })),
        ...r.timing.map((t) => ({ ...head, section: 'When they plan to move', item: t.bucket, signed_up: null, plan_to_move: t.cell.text, within_6_months: null, households: null, people_in_households: null, demand_pct: null, incoming_pct: null })),
        ...r.skills.map((x) => ({ ...head, section: 'Skills: region asks vs incoming bring', item: x.skill, signed_up: x.incoming.text, plan_to_move: null, within_6_months: null, households: null, people_in_households: null, demand_pct: p(x.demandShare), incoming_pct: p(x.incomingShare) })),
        ...(r.moves ? moveCsvRows(r.moves, report.period.label).map((x) => ({ ...head, section: x.section, item: x.item, signed_up: x.value, plan_to_move: null, within_6_months: null, households: null, people_in_households: null, demand_pct: null, incoming_pct: null })) : []),
      ]
    }
    case 'employer': {
      const r = report as EmployerReport
      const movers = new Map((r.movers ?? []).map((m) => [m.name, m]))
      const noticedRows = r.noticed
        ? [
            { ...head, employer: 'All member employers', hiring_login: null, applicants: null, relocating_applicants: null, movers_who_looked: null, movers_opened: null, movers_saved: null, movers_applied: null, movers_from: null, applications_flagged: r.noticed.flagged.text, applications_seen_by_employers: r.noticed.seen.text },
          ]
        : []
      return [...noticedRows, ...r.rows.map((x) => {
        const m = movers.get(x.name)
        return {
          ...head, employer: x.name, hiring_login: x.connected ? 'connected' : 'not connected', applicants: x.applicants.text, relocating_applicants: x.relocating.text,
          movers_who_looked: m?.people.text ?? null, movers_opened: m?.opened.text ?? null, movers_saved: m?.saved.text ?? null, movers_applied: m?.applied.text ?? null,
          movers_from: m?.markets.map((k) => `${k.name} (${k.cell.text})`).join('; ') ?? null,
          ...(r.noticed ? { applications_flagged: null, applications_seen_by_employers: null } : {}),
        }
      })]
    }
  }
}

/** The move and hire levels as CSV rows: one row per level, the counts as the report prints them. */
export function moveCsvRows(m: MoveSection, period: string): Record<string, string>[] {
  return [
    ...m.lines.map((l) => ({ period, section: 'Moves and hires', item: l.label, value: l.text, note: l.note })),
    { period, section: 'Moves and hires', item: 'People sent a check-in', value: m.asked, note: 'Lived outside the region at sign-up and planned to move.' },
  ]
}

/** Monthly activity's grant lines and county table as CSV rows, in the activity CSV's columns. */
function programCountyCsv(p: GrantProgramReport, period: string): Record<string, string | number | null>[] {
  const blank = { movers: null, returners: null, locals: null, location_not_given: null, from_outside_the_region: null, visits: null }
  return [
    ...p.applications.map((l) => ({ period, section: 'State grant', item: l.label, ...blank, total: l.cell.text, note: l.note })),
    { period, section: 'State grant', item: 'Qualified leads', ...blank, total: p.leads.total.text, note: p.leads.definition },
    ...p.counties.rows.flatMap((c) => METRICS.map((m) => ({ period, section: `By county: ${m.label}`, item: c.name, ...blank, total: c.cells[m.key].text, note: c.kind === 'grant' ? 'Grant county' : c.kind === 'grant_subtotal' ? 'Subtotal of the grant counties' : '' }))),
  ]
}
