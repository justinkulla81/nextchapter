// The monthly jobs report for a region partner, under its name (partner benefit 2, ./partner-benefits.ts). Pure: the daily build
// (./partner-benefits-server.ts) hands it the region board's own jobs, the region's WARN notices and the comparison figures, and stores
// what this returns as BoardFigure 'partner-report:<orgId>:<YYYY-MM>'; the portal download renders it (./partner-report-pdf.tsx).
// Templates only, no AI.
//
// Scope (CLAUDE.md "Jobs report scope"): the headline is white-collar jobs, Census major occupation groups 1 and 2 (SOC major groups
// 11-13 and 15-29), every level, entry level included. A job with no occupation code is counted as "not yet placed", never guessed.
// All occupations is a secondary frame, labelled, and never blended into the headline. Internships are counted on their own line, as
// the region board and the Talent Hub's hiring trends count them. Every figure carries its source and the date it was read.

import { BOARD_LEVELS, type BoardLevel, type RegionJob } from './region-board'
import { ROLE_FAMILIES, median, whiteCollarFamily } from './hiring-history'
import { compareCities, SOURCES, type CityFacts } from '@/lib/places/compare-cities'

export interface ReportNotice { employer: string; workers: number | null; date: string; place: string | null }

export interface PartnerReportInput {
  orgName: string
  logoUrl: string | null
  regionName: string
  regionSlug: string
  counties: string[]
  /** "2026-12": the month the edition covers (jobs are as of the build, layoffs are the month's). */
  month: string
  builtAt: Date
  /** The region board's jobs as the public sees them (curation applied), internships included. */
  jobs: RegionJob[]
  /** White-collar open jobs in the month before, from the hiring history (RegionHiringMonth), when saved. */
  prevWhiteCollar: number | null
  /** WARN notices filed in the region's counties, the last 12 months. */
  notices: ReportNotice[]
  region: CityFacts | null
  markets: CityFacts[]
  /** When the board's monthly scan behind the comparison figures ran. */
  statsBuiltAt: string | null
  title: (soc: string) => string
}

export interface ReportFigure { label: string; value: string; source: string }
export interface ReportTable { title: string; head: string[]; rows: string[][]; source: string; note?: string }

export interface PartnerReport {
  v: 1
  orgName: string
  logoUrl: string | null
  title: string
  edition: string
  month: string
  builtLabel: string
  regionName: string
  regionSlug: string
  countiesLine: string
  headline: ReportFigure[]
  headlineLine: string
  tables: ReportTable[]
  layoffs: ReportFigure[]
  scopeNote: string
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
export const editionLabel = (month: string) => {
  const [y, m] = month.split('-').map(Number)
  return `${MONTHS[(m || 1) - 1]} ${y}`
}
const day = (d: Date) => `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}, ${d.getUTCFullYear()}`
const n0 = (n: number) => Math.round(n).toLocaleString('en-US')
const usdK = (n: number | null) => (n == null ? 'Not enough posted pay' : `$${Math.round(n / 1000).toLocaleString('en-US')}k`)
const pct = (x: number) => `${Math.round(x * 100)}%`
/** Pay a year for one job: the middle of its posted range. */
const payOf = (j: RegionJob) => (j.payLow && j.payTop ? (j.payLow + j.payTop) / 2 : j.payLow ?? j.payTop ?? null)
/** Medians are shown only over this many jobs with posted pay, so one posting never stands for a group. */
const MIN_PAY_JOBS = 10
const medianPay = (jobs: RegionJob[]) => {
  const pays = jobs.map(payOf).filter((p): p is number => p != null && p >= 15_000 && p <= 1_000_000)
  return pays.length >= MIN_PAY_JOBS ? median(pays) : null
}

export function buildPartnerReport(i: PartnerReportInput): PartnerReport {
  const built = day(i.builtAt)
  const BOARD = `${i.regionName} job board (NextChapter), open public postings on employers' own career sites, read ${built}`
  const all = i.jobs.filter((j) => !j.intern)
  const interns = i.jobs.length - all.length
  const wc = all.filter((j) => whiteCollarFamily(j.soc))
  const notPlaced = all.filter((j) => !j.soc).length
  const change = i.prevWhiteCollar != null && i.prevWhiteCollar > 0 ? (wc.length - i.prevWhiteCollar) / i.prevWhiteCollar : null

  const headline: ReportFigure[] = [
    { label: 'White-collar open jobs (Census major groups 1 and 2, every level)', value: n0(wc.length), source: BOARD },
    { label: 'Median posted pay, white-collar jobs', value: usdK(medianPay(wc)), source: `${BOARD}; the middle of each posted range, a year` },
    { label: 'All occupations, open jobs (secondary frame)', value: n0(all.length), source: BOARD },
    { label: 'Jobs not yet placed in an occupation (left out of white-collar)', value: n0(notPlaced), source: BOARD },
    { label: 'Internships (counted apart)', value: n0(interns), source: BOARD },
  ]
  const headlineLine = change == null
    ? `${i.regionName} has ${n0(wc.length)} white-collar jobs open on its board.`
    : `${i.regionName} has ${n0(wc.length)} white-collar jobs open on its board, ${Math.abs(change) < 0.005 ? 'about the same as' : `${pct(Math.abs(change))} ${change > 0 ? 'more than' : 'fewer than'}`} a month ago (${n0(i.prevWhiteCollar!)}).`

  const tables: ReportTable[] = []
  // By level, white-collar, entry level included.
  const lv = (k: BoardLevel | null) => wc.filter((j) => (j.level ?? null) === k)
  tables.push({
    title: 'White-collar jobs by level',
    head: ['Level', 'Open jobs', 'Share', 'Median posted pay'],
    rows: [...BOARD_LEVELS.map((l) => ({ label: l.label, jobs: lv(l.key) })), { label: 'Level not stated', jobs: lv(null) }]
      .map((r) => [r.label, n0(r.jobs.length), wc.length ? pct(r.jobs.length / wc.length) : '0%', usdK(medianPay(r.jobs))]),
    source: `${BOARD}. Level from each posting's stated seniority, else its title.`,
  })
  // By occupation family, then the top occupations.
  const fam = new Map<string, RegionJob[]>()
  for (const j of wc) {
    const f = whiteCollarFamily(j.soc)!
    fam.set(f, [...(fam.get(f) ?? []), j])
  }
  tables.push({
    title: 'White-collar jobs by occupation group',
    head: ['Occupation group', 'Open jobs', 'Median posted pay'],
    rows: [...fam.entries()].sort((a, b) => b[1].length - a[1].length).map(([k, js]) => [ROLE_FAMILIES[k], n0(js.length), usdK(medianPay(js))]),
    source: `${BOARD}. Occupation from each posting's SOC code.`,
  })
  const occ = new Map<string, number>()
  for (const j of wc) occ.set(j.soc!, (occ.get(j.soc!) ?? 0) + 1)
  tables.push({
    title: 'Most-posted white-collar occupations',
    head: ['Occupation', 'Open jobs'],
    rows: [...occ.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 10).map(([soc, n]) => [cap(i.title(soc)), n0(n)]),
    source: BOARD,
  })
  // Employers hiring most, white-collar.
  const emp = new Map<string, { name: string; n: number }>()
  for (const j of wc) {
    const k = j.company.toLowerCase().trim()
    const e = emp.get(k) ?? { name: j.company, n: 0 }
    e.n++
    emp.set(k, e)
  }
  tables.push({
    title: 'Employers hiring most for white-collar roles',
    head: ['Employer', 'Open white-collar jobs'],
    rows: [...emp.values()].sort((a, b) => b.n - a.n || a.name.localeCompare(b.name)).slice(0, 10).map((e) => [e.name, n0(e.n)]),
    source: BOARD,
  })

  // Layoffs: the month the edition covers, and the last 12 months.
  const inMonth = i.notices.filter((n) => n.date.slice(0, 7) === i.month)
  const sum = (ns: ReportNotice[]) => ns.reduce((s, n) => s + (n.workers ?? 0), 0)
  const WARN = `State WARN notices filed in the region's counties, collected daily by NextChapter, read ${built}. Employers with 100 or more workers must file, so this is a floor.`
  const layoffs: ReportFigure[] = [
    { label: `Layoff notices filed, ${editionLabel(i.month)}`, value: `${n0(inMonth.length)} (${n0(sum(inMonth))} workers named)`, source: WARN },
    { label: 'Layoff notices filed, last 12 months', value: `${n0(i.notices.length)} (${n0(sum(i.notices))} workers named)`, source: WARN },
  ]
  const largest = [...i.notices].sort((a, b) => (b.workers ?? 0) - (a.workers ?? 0)).slice(0, 5)
  if (largest.length) {
    tables.push({
      title: 'Largest layoff notices in the region, last 12 months',
      head: ['Employer', 'Workers', 'Filed', 'Where'],
      rows: largest.map((n) => [n.employer, n.workers == null ? 'Not stated' : n0(n.workers), day(new Date(`${n.date}T12:00:00Z`)), n.place ?? 'Not stated']),
      source: WARN,
    })
  }

  // The region against the markets it recruits from.
  if (i.region && i.markets.length) {
    const rows = compareCities(i.region, i.markets[0]).map((r) => r.key)
    const cell = new Map(i.markets.map((m) => [m.cbsa, new Map(compareCities(i.region!, m).map((r) => [r.key, r]))]))
    const first = cell.get(i.markets[0].cbsa)!
    const stats = i.statsBuiltAt ? `, board scan of ${editionLabel(i.statsBuiltAt.slice(0, 7))}` : ''
    tables.push({
      title: `${i.region.city} against the markets you recruit from`,
      head: ['Measure', i.region.city, ...i.markets.map((m) => m.city)],
      rows: rows.map((k) => [first.get(k)!.label, first.get(k)!.a ?? 'No figure', ...i.markets.map((m) => cell.get(m.cbsa)!.get(k)?.b ?? 'No figure')]),
      source: `${[...new Set([...first.values()].map((r) => r.source))].join('; ')}${stats}.`,
      note: `Metro areas. ${SOURCES.payAfter} Read ${built}.`,
    })
  }

  return {
    v: 1,
    orgName: i.orgName,
    logoUrl: i.logoUrl && /^https:\/\//.test(i.logoUrl) ? i.logoUrl : null,
    title: `${i.regionName} jobs report`,
    edition: editionLabel(i.month),
    month: i.month,
    builtLabel: `Built ${built} by NextChapter for ${i.orgName}.`,
    regionName: i.regionName,
    regionSlug: i.regionSlug,
    countiesLine: `${i.counties.length} counties: ${i.counties.join(', ')}.`,
    headline,
    headlineLine,
    tables,
    layoffs,
    scopeNote:
      'White-collar means Census major occupation groups 1 and 2 (management, business and financial; professional and related), SOC major groups 11 to 29, at every level, entry level included. A job without an occupation code is counted as not yet placed and left out of the white-collar figures. All occupations is a secondary frame. Open jobs are the public postings on the region board on the day the report was built, from employers’ own career sites, so read them as a floor, not every job in the region.',
  }
}

const cap = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s)

/** The month an edition is built for on `now`: the month just ended. */
export function editionMonth(now: Date): string {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1)).toISOString().slice(0, 7)
}

export const isEditionMonth = (v: unknown): v is string => typeof v === 'string' && /^20\d{2}-(0[1-9]|1[0-2])$/.test(v)
