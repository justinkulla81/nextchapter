// The state grant section of Reports › State grant report and Monthly activity (owner brief, 2026-12-23): progress toward the
// applications and qualified-lead goals, the two application lines (never blended without saying so), job clicks, form fills, top
// markets and job titles, confirmed hires, and every count by county with the grant counties' subtotal. Pure: the loader
// (grant-program-data.ts) hands it rows, so the rules and the privacy rule are tested without a database.
//
// Privacy (src/lib/privacy/reporting.ts): this report goes to the state, so no count under 10 prints, the county columns are
// suppressed so a withheld cell cannot be worked out from the subtotal or the total, and no person is named.

import { REPORT_MIN_CELL, reportCount, reportCountText, suppressColumn } from '@/lib/privacy/reporting'
import type { RegionConfig } from '@/lib/regions/regions'
import { APPLICATIONS_COUNT_LABEL, grantSpan, type GrantPeriod, type GrantProgramConfig } from './grant-config'
import { LEAD_SOURCES, qualifiedLeads, type LeadCandidate, type LeadSource } from './grant-leads'

export interface Cell { value: number | null; text: string }
const cellOf = (n: number, min = REPORT_MIN_CELL): Cell => ({ value: reportCount(n, min), text: reportCountText(n, min) })

// ── Input ───────────────────────────────────────────────────────────────

export interface GrantProgramInput {
  /** Clicks on the board's jobs by day (BoardJobDay): job clicks, and Apply clicks that sent the visitor to the employer's site. */
  clicks: { day: Date; title: string; county: string | null; clicks: number; applyClicks: number }[]
  /** Applications made on the board (NativeJobApplication to jobs posted through it). */
  applications: { at: Date; title: string; county: string | null }[]
  /** Apply clicks the person confirmed ("Yes, I applied" in their weekly email), by the day they answered. One of the Apply clicks. */
  confirmed: { at: Date; county: string | null }[]
  /** Every lead candidate from every source; the rules pick the qualified ones. */
  leads: LeadCandidate[]
  /** People who signed up (joined the organization), job alert sign-ups and help requests, each with where they came from. */
  signups: { at: Date; market: string | null }[]
  alerts: { at: Date; market: string | null }[]
  helpRequests: { at: Date }[]
  /** Imported people, for the markets list only. */
  imported: { at: Date; market: string | null }[]
  /** Confirmed hires, one per person (self-reported with outcome sharing, or confirmed by the employer). */
  hires: { person: string; at: Date; county: string | null }[]
  /** Jobs posted through the board that the employer marked filled through it (no person attached). */
  filledJobs: { at: Date; county: string | null }[]
}

export const emptyGrantInput = (): GrantProgramInput => ({ clicks: [], applications: [], confirmed: [], leads: [], signups: [], alerts: [], helpRequests: [], imported: [], hires: [], filledJobs: [] })

// ── County breakout ─────────────────────────────────────────────────────

export const METRICS = [
  { key: 'jobClicks', label: 'Job clicks' },
  { key: 'applyClicks', label: 'Apply clicks to employer sites' },
  { key: 'applications', label: 'Applications on the board' },
  { key: 'leads', label: 'Qualified leads' },
  { key: 'hires', label: 'Confirmed hires' },
] as const
export type MetricKey = (typeof METRICS)[number]['key']

export type CountyRowKind = 'grant' | 'grant_subtotal' | 'county' | 'no_county' | 'total'
export interface CountyRow { key: string; name: string; kind: CountyRowKind; cells: Record<MetricKey, Cell> }
export interface CountyTable { rows: CountyRow[]; note: string }

const withheld = (n: number, min: number): Cell => ({ value: null, text: n > 0 && n < min ? `Fewer than ${min}` : 'Withheld' })

/**
 * One metric's column under the privacy rule. The grant counties add up to their subtotal, and every other county, "No county" and
 * the subtotal add up to the total, so each group is suppressed as a column with a known sum: when one cell of a group is withheld
 * the next smallest is withheld too. A withheld subtotal counts as a withheld cell of the second group.
 */
export function countyColumn(grant: number[], others: number[], noCounty: number, min = REPORT_MIN_CELL) {
  const g = suppressColumn(grant, min)
  const subtotal = grant.reduce((a, b) => a + b, 0)
  const sub = reportCount(subtotal, min)
  const rest = suppressColumn([...others, noCounty], min)
  if (sub === null && subtotal > 0 && !rest.some((v, i) => v === null && [...others, noCounty][i] > 0)) {
    let pick = -1
    rest.forEach((v, i) => { if (v !== null && v > 0 && (pick < 0 || v < (rest[pick] as number))) pick = i })
    if (pick >= 0) rest[pick] = null
  }
  const all = [...others, noCounty]
  const cell = (v: number | null, n: number): Cell => (v === null ? withheld(n, min) : { value: v, text: v.toLocaleString('en-US') })
  const total = subtotal + all.reduce((a, b) => a + b, 0)
  return {
    grant: g.map((v, i) => cell(v, grant[i])),
    subtotal: cell(sub, subtotal),
    others: rest.slice(0, others.length).map((v, i) => cell(v, others[i])),
    noCounty: cell(rest[others.length], noCounty),
    total: cellOf(total, min),
  }
}

/** Every count by county: the grant counties first with their subtotal, the region's other counties, "No county", the region. */
export function countyTable(counts: Record<MetricKey, Map<string | null, number>>, region: Pick<RegionConfig, 'counties'>, cfg: Pick<GrantProgramConfig, 'grantCounties'>, min = REPORT_MIN_CELL): CountyTable {
  const grant = cfg.grantCounties.map((f) => region.counties.find((c) => c.fips === f)).filter((c): c is RegionConfig['counties'][number] => !!c)
  const grantSet = new Set(grant.map((c) => c.fips))
  const others = region.counties.filter((c) => !grantSet.has(c.fips))
  const regionSet = new Set(region.counties.map((c) => c.fips))
  const cols = Object.fromEntries(METRICS.map((m) => {
    const map = counts[m.key]
    const n = (f: string) => map.get(f) ?? 0
    let none = 0
    for (const [k, v] of map) if (k === null || !regionSet.has(k)) none += v
    return [m.key, countyColumn(grant.map((c) => n(c.fips)), others.map((c) => n(c.fips)), none, min)]
  })) as Record<MetricKey, ReturnType<typeof countyColumn>>
  const row = (key: string, name: string, kind: CountyRowKind, pick: (c: ReturnType<typeof countyColumn>) => Cell): CountyRow =>
    ({ key, name, kind, cells: Object.fromEntries(METRICS.map((m) => [m.key, pick(cols[m.key])])) as Record<MetricKey, Cell> })
  const st = (c: { name: string; state: string }) => `${c.name}, ${c.state}`
  return {
    rows: [
      ...grant.map((c, i) => row(c.fips, st(c), 'grant', (x) => x.grant[i])),
      row('grant_subtotal', 'Grant counties', 'grant_subtotal', (x) => x.subtotal),
      ...others.map((c, i) => row(c.fips, st(c), 'county', (x) => x.others[i])),
      row('no_county', 'No county', 'no_county', (x) => x.noCounty),
      row('total', 'All of the region', 'total', (x) => x.total),
    ],
    note: `Clicks and applications count in the county of the job. A lead or a hire counts once, in the county of the first board job they applied to, or under “No county”. Counts under ${min} are not shown, and a second cell is withheld where one could be worked out from a subtotal.`,
  }
}

// ── The report ──────────────────────────────────────────────────────────

export interface Goal { label: string; target: number; count: Cell; share: number | null; note: string }
export interface ProgramLine { key: string; label: string; cell: Cell; note: string }

export interface GrantProgramReport {
  name: string
  period: { key: string; label: string; from: string; to: string; due: string }
  periods: { key: string; label: string; active: boolean }[]
  sample: boolean
  goals: { applications: Goal; leads: Goal }
  applications: ProgramLine[]
  leads: { total: Cell; bySource: { key: LeadSource; label: string; note: string; cell: Cell }[]; definition: string }
  lines: ProgramLine[]
  topMarkets: { name: string; cell: Cell }[]
  topTitles: { name: string; cell: Cell }[]
  counties: CountyTable
}

const iso = (d: Date) => d.toISOString().slice(0, 10)
const inWin = (d: Date, from: Date, to: Date) => d.getTime() >= from.getTime() && d.getTime() < to.getTime()

export const LEAD_DEFINITION = (cfg: Pick<GrantProgramConfig, 'homeStateName'>) =>
  `A qualified lead lives outside ${cfg.homeStateName} (the state they gave), is in a target job or a target audience (ties to ${cfg.homeStateName}, a transitioning service member or military spouse, or mid- to senior-level), gave an email address and ticked permission to follow up. Each person counts once, by email, across every source. People who stay anonymous are counted in sign-ups but never as leads.`

/** The top items of a tally with at least `min` each (smaller ones are not listed, so no count under the threshold prints). */
function top(tally: Map<string, number>, n: number, min: number) {
  return [...tally.entries()].filter(([, v]) => v >= min).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, n).map(([name, v]) => ({ name, cell: cellOf(v, min) }))
}

/** The goal's count. A confirmed click is one of the clicks, so it is never added to them (no double count). */
export function applicationsCounted(cfg: Pick<GrantProgramConfig, 'applicationsCount'>, board: number, clicks: number, confirmed = 0) {
  switch (cfg.applicationsCount) {
    case 'board': return board
    case 'clicks': return clicks
    case 'confirmed': return board + confirmed
    default: return board + clicks
  }
}

/** "N of the Apply clicks (x%)": the confirmed share, only when both counts can be shown. */
export function confirmedShareNote(confirmed: number, clicks: number, min = REPORT_MIN_CELL): string {
  const share = clicks > 0 && confirmed >= min && clicks >= min ? ` That is ${Math.round((Math.min(confirmed, clicks) / clicks) * 100)}% of the Apply clicks.` : ''
  return `People who clicked Apply from your board while signed in (or from their job alert email) and then told us “Yes, I applied” in their weekly email.${share} Already inside Apply clicks to employer sites, so never added to them.`
}

/**
 * The grant section for one period. Goals count from the grant's start through the end of the period (or today, if sooner);
 * every other figure is the period's own. `min`: REPORT_MIN_CELL for anything shown outside staff.
 */
export function buildGrantProgram(input: GrantProgramInput, cfg: GrantProgramConfig, region: Pick<RegionConfig, 'counties'>, period: Pick<GrantPeriod, 'key' | 'label' | 'from' | 'to'> & { due?: Date }, opts: { sample?: boolean; now?: Date; periods?: { key: string; label: string }[]; min?: number } = {}): GrantProgramReport {
  const min = opts.min ?? REPORT_MIN_CELL
  const span = grantSpan(cfg)
  const within = (d: Date) => inWin(d, period.from, period.to)
  // Sample figures read as if the period had ended, so the goal bars agree with the period's own lines (a demo before the grant
  // starts showed "0 of 500" above 284 applications, 2026-12-24).
  const goalTo = opts.sample ? period.to : new Date(Math.min(period.to.getTime(), Math.max(span.from.getTime(), (opts.now ?? new Date()).getTime() + 1)))
  const sofar = (d: Date) => inWin(d, span.from, goalTo)

  const clicks = input.clicks.filter((c) => within(c.day))
  const jobClicks = clicks.reduce((n, c) => n + c.clicks, 0)
  const applyClicks = clicks.reduce((n, c) => n + c.applyClicks, 0)
  const apps = input.applications.filter((a) => within(a.at))
  const confirmed = input.confirmed.filter((c) => within(c.at)).length
  const leadsAll = qualifiedLeads(input.leads, cfg)
  const leads = leadsAll.filter((l) => within(l.at))
  const hires = input.hires.filter((h) => within(h.at))
  const filled = input.filledJobs.filter((f) => within(f.at))

  // Goals: grant to date.
  const appsSoFar = applicationsCounted(cfg, input.applications.filter((a) => sofar(a.at)).length, input.clicks.filter((c) => sofar(c.day)).reduce((n, c) => n + c.applyClicks, 0), input.confirmed.filter((c) => sofar(c.at)).length)
  const leadsSoFar = leadsAll.filter((l) => sofar(l.at)).length
  const goal = (label: string, target: number, n: number, note: string): Goal => {
    const c = cellOf(n, min)
    return { label, target, count: c, share: c.value === null ? null : Math.min(1, c.value / target), note }
  }
  // Before the grant begins there is no day to count through yet ("From 2027-02-01 through 2027-01-31" read as a mistake).
  const through = goalTo.getTime() <= span.from.getTime() ? `Counts start ${iso(span.from)}.` : `From ${iso(span.from)} through ${iso(new Date(goalTo.getTime() - 86_400_000))}.`

  const tally = <T,>(rows: T[], key: (r: T) => string | null, w: (r: T) => number = () => 1) => {
    const m = new Map<string | null, number>()
    for (const r of rows) m.set(key(r), (m.get(key(r)) ?? 0) + w(r))
    return m
  }
  const counts: Record<MetricKey, Map<string | null, number>> = {
    jobClicks: tally(clicks, (c) => c.county, (c) => c.clicks),
    applyClicks: tally(clicks, (c) => c.county, (c) => c.applyClicks),
    applications: tally(apps, (a) => a.county),
    leads: tally(leads, (l) => l.county),
    hires: tally(hires, (h) => h.county),
  }

  const markets = new Map<string, number>()
  for (const p of [...input.signups, ...input.alerts, ...input.imported]) if (within(p.at) && p.market) markets.set(p.market, (markets.get(p.market) ?? 0) + 1)
  const titles = new Map<string, number>()
  for (const c of clicks) if (c.title) titles.set(c.title, (titles.get(c.title) ?? 0) + c.clicks + c.applyClicks)

  const signups = input.signups.filter((s) => within(s.at)).length
  const alerts = input.alerts.filter((s) => within(s.at)).length
  const help = input.helpRequests.filter((s) => within(s.at)).length
  const line = (key: string, label: string, n: number, note: string): ProgramLine => ({ key, label, cell: cellOf(n, min), note })
  const sourceCol = suppressColumn(LEAD_SOURCES.map((s) => leads.filter((l) => l.source === s.key).length), min)

  return {
    name: cfg.name,
    period: { key: period.key, label: period.label, from: iso(period.from), to: iso(new Date(period.to.getTime() - 86_400_000)), due: period.due ? iso(period.due) : '' },
    periods: (opts.periods ?? []).map((p) => ({ ...p, active: p.key === period.key })),
    sample: !!opts.sample,
    goals: {
      applications: goal('Applications through the job board', cfg.goals.applications, appsSoFar, `${APPLICATIONS_COUNT_LABEL[cfg.applicationsCount]}. ${through}`),
      leads: goal('Qualified leads', cfg.goals.leads, leadsSoFar, `Across the whole campaign; the board is one source. ${through}`),
    },
    applications: [
      line('board_applications', 'Applications on the board', apps.length, 'Applications sent on NextChapter to jobs posted through your board.'),
      line('apply_clicks', 'Apply clicks to employer sites', applyClicks, 'Clicks that sent a visitor from your board to the employer’s own site to apply. Not confirmed applications: the employer’s site does not tell us whether they finished.'),
      line('confirmed', 'Confirmed by the applicant', confirmed, confirmedShareNote(confirmed, applyClicks, min)),
      line('counted', 'Counted toward the goal', applicationsCounted(cfg, apps.length, applyClicks, confirmed), APPLICATIONS_COUNT_LABEL[cfg.applicationsCount] + '.'),
    ],
    leads: {
      total: cellOf(leads.length, min),
      bySource: LEAD_SOURCES.map((s, i) => ({ key: s.key, label: s.label, note: s.note, cell: sourceCol[i] === null ? withheld(leads.filter((l) => l.source === s.key).length, min) : { value: sourceCol[i], text: (sourceCol[i] as number).toLocaleString('en-US') } })),
      definition: LEAD_DEFINITION(cfg),
    },
    lines: [
      line('job_clicks', 'Job clicks', jobClicks, 'Clicks on a job from your board.'),
      line('form_fills', 'Form fills', signups + alerts + help, `Sign-ups ${reportCountText(signups, min).toLowerCase()}, job alert sign-ups ${reportCountText(alerts, min).toLowerCase()}, requests to follow up ${reportCountText(help, min).toLowerCase()}.`),
      line('hires', 'Confirmed hires', hires.length, 'Each person once: they reported the job and share their outcome, or their employer confirmed it.'),
      line('filled_jobs', 'Jobs employers marked filled through the board', filled.length, 'Jobs whose employer said the hire came through your board (asked on the job, or in the monthly note) without naming the person. Not added to confirmed hires: no person is attached.'),
    ],
    topMarkets: top(markets, 10, min),
    topTitles: top(titles, 10, min),
    counties: countyTable(counts, region, cfg, min),
  }
}

// ── CSV ─────────────────────────────────────────────────────────────────

export function grantProgramCsvRows(r: GrantProgramReport): Record<string, string | number | null>[] {
  const head = { period: r.period.label, sample: r.sample ? 'Sample figures' : '' }
  const blank = Object.fromEntries(METRICS.map((m) => [m.key, null])) as Record<MetricKey, null>
  const base = { ...head, section: '', item: '', value: null as string | null, note: '', ...blank }
  return [
    { ...base, section: 'Goals', item: `${r.goals.applications.label} (goal ${r.goals.applications.target})`, value: r.goals.applications.count.text, note: r.goals.applications.note },
    { ...base, section: 'Goals', item: `${r.goals.leads.label} (goal ${r.goals.leads.target})`, value: r.goals.leads.count.text, note: r.goals.leads.note },
    ...r.applications.map((l) => ({ ...base, section: 'Applications', item: l.label, value: l.cell.text, note: l.note })),
    { ...base, section: 'Qualified leads', item: 'Qualified leads', value: r.leads.total.text, note: r.leads.definition },
    ...r.leads.bySource.map((s) => ({ ...base, section: 'Qualified leads by source', item: s.label, value: s.cell.text, note: s.note })),
    ...r.lines.map((l) => ({ ...base, section: 'Totals', item: l.label, value: l.cell.text, note: l.note })),
    ...r.topMarkets.map((m) => ({ ...base, section: 'Top markets people came from', item: m.name, value: m.cell.text })),
    ...r.topTitles.map((m) => ({ ...base, section: 'Top job titles clicked', item: m.name, value: m.cell.text })),
    ...r.counties.rows.map((c) => ({ ...base, section: 'By county', item: c.name, note: c.kind === 'grant' ? 'Grant county' : c.kind === 'grant_subtotal' ? 'Subtotal of the grant counties' : '', ...Object.fromEntries(METRICS.map((m) => [m.key, c.cells[m.key].text])) })),
  ]
}

// ── Sample (a demo's made-up figures, marked Sample) ────────────────────

const SAMPLE_TITLES = [
  'Manufacturing Engineer', 'Logistics Manager', 'Distribution Center Manager', 'Quality Engineer', 'Laboratory Technician', 'Process Engineer',
  'Supply Chain Analyst', 'Research Scientist', 'Mechanical Engineer', 'Food Safety Manager', 'Transportation Manager', 'Chemist',
]
// Kelly's three target markets carry most of the sample sign-ups. No Cincinnati or Indiana metro: recruiting there is against the
// Kentucky grant's rules (One Louisville, 2026-12-23).
const SAMPLE_MARKET_STATES: Array<[string, string, number]> = [
  ['Dallas-Fort Worth-Arlington, TX', 'TX', 3], ['Atlanta-Sandy Springs-Roswell, GA', 'GA', 3], ['Detroit-Warren-Dearborn, MI', 'MI', 3],
  ['Nashville-Davidson--Murfreesboro--Franklin, TN', 'TN', 1], ['Columbus, OH', 'OH', 1], ['St. Louis, MO-IL', 'MO', 1],
  ['Pittsburgh, PA', 'PA', 1], ['Charlotte-Concord-Gastonia, NC-SC', 'NC', 1], ['Houston-Pasadena-The Woodlands, TX', 'TX', 1],
]
const SAMPLE_MARKETS = SAMPLE_MARKET_STATES.flatMap(([m, , w]) => Array.from({ length: w }, () => m))
const SAMPLE_STATES = SAMPLE_MARKET_STATES.flatMap(([, st, w]) => Array.from({ length: w }, () => st))

const hash = (s: string) => {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0
  return h
}

/**
 * Made-up figures for a demo, day by day from `from` to `to`, the same for a given day whatever window is asked for, paced so the
 * goals are met near the end of the grant (about 1.1 applications and 2 qualified leads a day).
 */
export function sampleGrantInput(region: Pick<RegionConfig, 'counties'>, from: Date, to: Date): GrantProgramInput {
  const out = emptyGrantInput()
  // Jefferson carries most of the jobs, as on the real board.
  const weighted = region.counties.flatMap((c, i) => Array.from({ length: i === 0 ? 8 : i < 5 ? 3 : 1 }, () => c.fips))
  for (let t = Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate()); t < to.getTime(); t += 86_400_000) {
    const day = new Date(t)
    const k = iso(day)
    const h = hash(k)
    const pick = <T,>(xs: T[], salt: number) => xs[hash(`${k}:${salt}`) % xs.length]
    for (let j = 0; j < 6 + (h % 5); j++) {
      out.clicks.push({ day, title: pick(SAMPLE_TITLES, j), county: j % 9 === 8 ? null : pick(weighted, j + 50), clicks: 2 + (hash(`${k}c${j}`) % 3), applyClicks: hash(`${k}a${j}`) % 7 === 0 ? 1 : 0 })
    }
    if (h % 4 === 0) out.applications.push({ at: day, title: pick(SAMPLE_TITLES, 99), county: pick(weighted, 98) })
    if (h % 9 === 0) out.confirmed.push({ at: day, county: pick(weighted, 97) })
    for (let j = 0; j < 4 + (h % 3); j++) {
      const m = hash(`${k}m${j}`) % SAMPLE_MARKETS.length
      const at = new Date(t + (j + 1) * 3_600_000)
      const qualifies = hash(`${k}q${j}`) % 5 < 2
      out.signups.push({ at, market: SAMPLE_MARKETS[m] })
      out.leads.push({
        email: `sample-${k}-${j}@example.com`, source: (['board', 'campaign', 'board', 'agency', 'other', 'board', 'campaign', 'agency', 'referral', 'board'] as LeadSource[])[hash(`${k}s${j}`) % 10], at,
        state: qualifies ? SAMPLE_STATES[m] : 'KY', anonymous: false, consent: true, targetJob: true, audience: { ties: false, military: false, midSenior: false },
        county: hash(`${k}y${j}`) % 3 === 0 ? null : pick(weighted, j + 70),
      })
    }
    if (h % 3 === 0) out.alerts.push({ at: day, market: pick(SAMPLE_MARKETS, 7) })
    if (h % 2 === 0) out.helpRequests.push({ at: day })
    if (h % 11 === 0) out.hires.push({ person: `sample-hire-${k}`, at: day, county: pick(weighted, 33) })
    if (h % 29 === 0) out.filledJobs.push({ at: day, county: pick(weighted, 34) })
  }
  return out
}
