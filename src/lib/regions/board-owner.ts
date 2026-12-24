// Board owner tools for an organization that runs a region board (One Louisville first), pure parts: which employers the board
// shows and which jobs it pins, the "Filled?" answers, the owner's month-by-month results, the region job alert match, and the
// monthly newsletter block with its social post drafts. No database here (board-owner-server.ts), so the board, the portal tabs,
// the dev preview and the tests share one set of rules.
//
// Settings live in Institution.enabledFeatures.boardCuration, written one key at a time (board-owner-server.ts) so no other
// setting is touched.

import { reportCount, REPORT_MIN_CELL } from '@/lib/privacy/reporting'
import { industryMatches } from './region-board'

// ── Curation ─────────────────────────────────────────────────────────────────

/** Pinned jobs at most: a long pinned list stops being a signal and pushes the newest jobs off the first page. */
export const MAX_PINNED = 5
/** Employers on an include or hide list at most (the region has a few thousand; a list longer than this is a different board). */
export const MAX_LISTED_EMPLOYERS = 300

/** 'all': every employer except the hidden ones. 'only': only the included employers. */
export type CurationMode = 'all' | 'only'

export interface BoardCuration {
  mode: CurationMode
  /** Employer keys (employerKey) shown when mode is 'only'. */
  include: string[]
  /** Employer keys never shown when mode is 'all'. */
  hide: string[]
  /** Posting ids shown first, in this order. A pinned job that closes simply drops off. */
  pinned: string[]
  /** Whether jobs posted through the board get the one "Filled?" email. On unless turned off. */
  filledAsk: boolean
}

export const EMPTY_CURATION: BoardCuration = { mode: 'all', include: [], hide: [], pinned: [], filledAsk: true }

/** The key that says two company names are the same employer: case, punctuation and the usual suffixes aside. */
export function employerKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\b(inc|llc|ltd|corp|corporation|co|company|incorporated|plc|lp|llp)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

const strList = (v: unknown, max: number) => (Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === 'string' && x.length > 0 && x.length <= 200))].slice(0, max) : [])

/** The curation an organization saved, made safe: unknown values dropped, lists bounded. Missing means the board shows everything. */
export function readCuration(enabledFeatures: unknown): BoardCuration {
  const raw = (enabledFeatures as { boardCuration?: unknown } | null | undefined)?.boardCuration
  if (!raw || typeof raw !== 'object') return { ...EMPTY_CURATION }
  const r = raw as Record<string, unknown>
  return {
    mode: r.mode === 'only' ? 'only' : 'all',
    include: strList(r.include, MAX_LISTED_EMPLOYERS),
    hide: strList(r.hide, MAX_LISTED_EMPLOYERS),
    pinned: strList(r.pinned, MAX_PINNED),
    filledAsk: r.filledAsk !== false,
  }
}

/** True when the curation changes what the board shows. */
export const isCurated = (c: BoardCuration) => (c.mode === 'only' ? true : c.hide.length > 0) || c.pinned.length > 0

/** Whether the board shows an employer's jobs. */
export function employerShown(c: BoardCuration, company: string): boolean {
  const k = employerKey(company)
  return c.mode === 'only' ? c.include.includes(k) : !c.hide.includes(k)
}

/**
 * The jobs the board shows: employers filtered, then pinned jobs first (in the pinned order), then the rest in the order given
 * (newest first). A pinned job from an employer the board hides is not shown: hiding wins. Each kept job says whether it is pinned.
 */
export function applyCuration<T extends { id: string; company: string }>(jobs: T[], c: BoardCuration): (T & { pinned: boolean })[] {
  const kept = jobs.filter((j) => employerShown(c, j.company))
  if (!c.pinned.length) return kept.map((j) => ({ ...j, pinned: false }))
  const order = new Map(c.pinned.map((id, i) => [id, i]))
  const pinned = kept.filter((j) => order.has(j.id)).sort((a, b) => order.get(a.id)! - order.get(b.id)!)
  return [...pinned.map((j) => ({ ...j, pinned: true })), ...kept.filter((j) => !order.has(j.id)).map((j) => ({ ...j, pinned: false }))]
}

/** Why a job cannot be pinned, in words, or null when it can. */
export function pinBlocked(c: BoardCuration, postingId: string): string | null {
  if (c.pinned.includes(postingId)) return 'That job is already pinned.'
  if (c.pinned.length >= MAX_PINNED) return `You can pin ${MAX_PINNED} jobs at a time. Unpin one first.`
  return null
}

/** One employer on the region board, for the curation list. */
export interface BoardEmployer {
  key: string
  name: string
  jobs: number
}

/** The region's employers, most jobs first, one row per employer key (the name its most frequent spelling). */
export function boardEmployers(jobs: { company: string }[]): BoardEmployer[] {
  const by = new Map<string, { names: Map<string, number>; jobs: number }>()
  for (const j of jobs) {
    const k = employerKey(j.company)
    if (!k) continue
    const e = by.get(k) ?? { names: new Map(), jobs: 0 }
    e.jobs++
    e.names.set(j.company, (e.names.get(j.company) ?? 0) + 1)
    by.set(k, e)
  }
  return [...by.entries()]
    .map(([key, e]) => ({ key, name: [...e.names.entries()].sort((a, b) => b[1] - a[1])[0][0], jobs: e.jobs }))
    .sort((a, b) => b.jobs - a.jobs || a.name.localeCompare(b.name))
}

// ── "Filled?" follow-up ──────────────────────────────────────────────────────

export type FilledAnswer = 'yes' | 'no' | 'unsure'
export const FILLED_ANSWERS: { key: FilledAnswer; label: string }[] = [
  { key: 'yes', label: 'Yes' },
  { key: 'no', label: 'No' },
  { key: 'unsure', label: 'Not sure' },
]
export const isFilledAnswer = (v: unknown): v is FilledAnswer => v === 'yes' || v === 'no' || v === 'unsure'

/** Days after it was posted that a still-open job gets the question. A job that closes sooner gets it when it closes. */
export const ASK_AFTER_DAYS = 30
/** A job older than this is never asked: the answer would be a guess. */
export const ASK_WITHIN_DAYS = 120
const DAY_MS = 86_400_000

/** Whether a job posted through the board is due its one question now. */
export function filledAskDue(j: { createdAt: Date; closedAt: Date | null; askedAt: Date | null }, now = new Date()): boolean {
  if (j.askedAt) return false
  const age = (+now - +j.createdAt) / DAY_MS
  if (age > ASK_WITHIN_DAYS) return false
  return !!j.closedAt || age >= ASK_AFTER_DAYS
}

/**
 * The address the question goes to, or null when there is none we may write to. Shared mailboxes (careers@, hr@) and addresses
 * the mailing rules hold back (suppressed, or anything Hunter did not call deliverable) are never written to.
 */
export function filledAskAddress(candidates: (string | null | undefined)[], blocked: (email: string) => boolean): string | null {
  for (const c of candidates) {
    const e = (c ?? '').trim().toLowerCase()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) continue
    if (blocked(e)) continue
    return e
  }
  return null
}

// ── Owner dashboard ──────────────────────────────────────────────────────────

/** One job posted through the board, as the dashboard counts it. */
export interface BoardJobFact {
  postedAt: Date
  views: number
  applications: number
  filled: FilledAnswer | null
  viaBoard: FilledAnswer | null
}

export interface BoardMonth {
  /** 'YYYY-MM' */
  month: string
  employers: number
  jobs: number
  views: number
  applications: number
  filled: number
  filledViaBoard: number
}

const monthOf = (d: Date) => d.toISOString().slice(0, 7)

/** The last `n` months, oldest first, ending with the month of `now`. */
export function lastMonths(n: number, now = new Date()): string[] {
  const out: string[] = []
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1))
  for (let i = n - 1; i >= 0; i--) out.push(monthOf(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - i, 1))))
  return out
}

/**
 * Month by month: employers who signed up that month, and the jobs posted through the board that month with their views,
 * applications and how many the employer said were filled (and filled through the board). A job's later views count in the month
 * it was posted, so a month's row is that month's jobs, start to finish.
 */
export function boardMonths(employerSignups: Date[], jobs: BoardJobFact[], months: string[]): BoardMonth[] {
  const rows = new Map(months.map((m) => [m, { month: m, employers: 0, jobs: 0, views: 0, applications: 0, filled: 0, filledViaBoard: 0 }]))
  for (const d of employerSignups) {
    const r = rows.get(monthOf(d))
    if (r) r.employers++
  }
  for (const j of jobs) {
    const r = rows.get(monthOf(j.postedAt))
    if (!r) continue
    r.jobs++
    r.views += j.views
    r.applications += j.applications
    if (j.filled === 'yes') r.filled++
    if (j.filled === 'yes' && j.viaBoard === 'yes') r.filledViaBoard++
  }
  return months.map((m) => rows.get(m)!)
}

export function sumMonths(rows: BoardMonth[]): Omit<BoardMonth, 'month'> {
  return rows.reduce((t, r) => ({ employers: t.employers + r.employers, jobs: t.jobs + r.jobs, views: t.views + r.views, applications: t.applications + r.applications, filled: t.filled + r.filled, filledViaBoard: t.filledViaBoard + r.filledViaBoard }), { employers: 0, jobs: 0, views: 0, applications: 0, filled: 0, filledViaBoard: 0 })
}

/** A count as the dashboard prints it: in full for the organization's own staff, else held back under 10 (privacy/reporting.ts). */
export function shownCount(n: number, staff: boolean): string {
  if (staff) return n.toLocaleString('en-US')
  const v = reportCount(n)
  return v === null ? `Fewer than ${REPORT_MIN_CELL}` : v.toLocaleString('en-US')
}

export const BOARD_CSV_COLUMNS = ['month', 'employers_signed_up', 'jobs_posted', 'views', 'applications', 'filled', 'filled_through_board'] as const

/**
 * The CSV rows. The file leaves the portal (a board packet, a funder), so counts under 10 are always held back in it, whoever
 * downloads it, written as "<10".
 */
export function boardCsvRows(rows: BoardMonth[]): Record<(typeof BOARD_CSV_COLUMNS)[number], string>[] {
  const c = (n: number) => {
    const v = reportCount(n)
    return v === null ? `<${REPORT_MIN_CELL}` : String(v)
  }
  return rows.map((r) => ({ month: r.month, employers_signed_up: c(r.employers), jobs_posted: c(r.jobs), views: c(r.views), applications: c(r.applications), filled: c(r.filled), filled_through_board: c(r.filledViaBoard) }))
}

// ── Region job alerts ────────────────────────────────────────────────────────

/** HomepageLead.kind for a region job alert. searchLoc is the region slug, searchQ the keyword, situation the industry slug. */
export const REGION_ALERT_KIND = 'region_job_alert'
export const REGION_ALERT_EVERY_DAYS = 7
export const REGION_ALERT_MAX_JOBS = 8
export const KEYWORD_MAX = 60

export const cleanKeyword = (raw: string) => raw.replace(/\s+/g, ' ').trim().slice(0, KEYWORD_MAX)

/** Whether a region job matches an alert: every keyword word in the title or company, and the industry when one is set. */
export function alertMatches(j: { title: string; company: string; industry: string | null; intern: boolean }, a: { keyword: string; industry: string }): boolean {
  if (j.intern) return false
  if (a.industry && !industryMatches(a.industry, j.industry)) return false
  const words = a.keyword.toLowerCase().split(/\s+/).filter(Boolean)
  if (!words.length) return true
  const hay = `${j.title} ${j.company}`.toLowerCase()
  return words.every((w) => hay.includes(w))
}

/** "accounting jobs in Healthcare and life sciences", "all new jobs". */
export function alertLabel(a: { keyword: string; industryLabel: string | null }): string {
  const k = a.keyword.trim()
  if (k && a.industryLabel) return `${k} jobs in ${a.industryLabel.toLowerCase()}`
  if (k) return `${k} jobs`
  if (a.industryLabel) return `${a.industryLabel.toLowerCase()} jobs`
  return 'all new jobs'
}

/** Whether an alert is due its weekly email. */
export const alertDue = (lastAlertAt: Date | null, now = new Date()) => !lastAlertAt || +now - +lastAlertAt >= REGION_ALERT_EVERY_DAYS * DAY_MS - 3 * 3_600_000

// ── Monthly newsletter block and social drafts ───────────────────────────────

export interface NewsletterJob {
  title: string
  company: string
  city: string
  url: string
}

export interface NewsletterInput {
  regionName: string
  orgName: string
  boardUrl: string
  alertsUrl: string
  /** 'December 2026' */
  monthLabel: string
  jobs: NewsletterJob[]
  employers: { name: string; jobs: number }[]
  /** New jobs in the last 30 days and the 30 before. */
  newJobs: number
  priorJobs: number
}

export interface NewsletterBlock {
  stat: string
  html: string
  text: string
  social: { channel: 'LinkedIn' | 'Facebook' | 'X'; text: string }[]
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`

/** The one stat: new jobs this month, with the change on the month before when there was one. */
export function newsletterStat(i: Pick<NewsletterInput, 'regionName' | 'newJobs' | 'priorJobs'>): string {
  const base = `${plural(i.newJobs, 'new job')} posted in ${i.regionName} in the last 30 days`
  if (!i.priorJobs) return `${base}.`
  const pct = Math.round(((i.newJobs - i.priorJobs) / i.priorJobs) * 100)
  if (pct === 0) return `${base}, about the same as the month before.`
  return `${base}, ${Math.abs(pct)}% ${pct > 0 ? 'more' : 'fewer'} than the month before.`
}

/**
 * The block staff paste into their monthly newsletter (HTML and plain text) and three social post drafts they copy. Nothing is
 * sent or posted from here.
 */
export function newsletterBlock(i: NewsletterInput): NewsletterBlock {
  const jobs = i.jobs.slice(0, 5)
  const employers = i.employers.slice(0, 3)
  const stat = newsletterStat(i)
  const employerLine = employers.length ? employers.map((e) => `${e.name} (${plural(e.jobs, 'open job')})`).join(', ') : ''
  const html = [
    `<h2>${esc(i.regionName)} jobs this month</h2>`,
    `<p><strong>${esc(stat)}</strong></p>`,
    jobs.length ? `<ul>${jobs.map((j) => `<li><a href="${esc(j.url)}">${esc(j.title)}</a>, ${esc(j.company)}, ${esc(j.city)}</li>`).join('')}</ul>` : '',
    employerLine ? `<p>Hiring now: ${esc(employerLine)}.</p>` : '',
    `<p><a href="${esc(i.boardUrl)}">See every open job in ${esc(i.regionName)}</a> · <a href="${esc(i.alertsUrl)}">Get new jobs by email each week</a></p>`,
  ]
    .filter(Boolean)
    .join('\n')
  const text = [
    `${i.regionName} jobs this month`,
    stat,
    ...jobs.map((j) => `- ${j.title}, ${j.company}, ${j.city}: ${j.url}`),
    employerLine ? `Hiring now: ${employerLine}.` : '',
    `Every open job: ${i.boardUrl}`,
    `New jobs by email each week: ${i.alertsUrl}`,
  ]
    .filter(Boolean)
    .join('\n')
  const top = jobs[0]
  const names = employers.map((e) => e.name)
  const nameList = names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0] ?? ''
  const social: NewsletterBlock['social'] = [
    {
      channel: 'LinkedIn',
      text: [`${stat}`, nameList ? `${nameList} ${names.length === 1 ? 'is' : 'are'} among the employers hiring now.` : '', `Every open role across the region, checked open on employers’ own career sites: ${i.boardUrl}`].filter(Boolean).join('\n\n'),
    },
    {
      channel: 'Facebook',
      text: [top ? `Now hiring in ${i.regionName}: ${top.title} at ${top.company} in ${top.city}, and more.` : `Now hiring in ${i.regionName}.`, `Get new jobs by email each week: ${i.alertsUrl}`].join(' '),
    },
    {
      channel: 'X',
      text: `${plural(i.newJobs, 'new job')} in ${i.regionName} this month. See them all: ${i.boardUrl}`,
    },
  ]
  return { stat, html, text, social }
}
