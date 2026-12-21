// The quarterly member value report (owner, 2026-12-22): what a paid regional organization's membership brought each member
// employer last quarter. Its jobs on the regional board, views and applications for them, how many relocators showed interest
// (counts only, under REPORT_MIN_CELL replaced by the region's demand line, the rule the count-only Free plan uses), and "Brought to
// you by <org>" with one line to post a job or upgrade. No email of its own: a section in the first employer email of the quarter's
// first month (the Tuesday digest, or the plain monthly note for a member with no linked login). Templates only, no AI.
//
// Pure: no database, so the cron, the email, the portal and the tests share it. The reads are in member-value-report-server.ts.

import { REPORT_MIN_CELL } from '@/lib/privacy/reporting'
import { isFirstDigestOfMonth } from './relocation-network'
import { VALUE_APPLICATIONS_MIN, VALUE_VIEWS_MIN, valueCountsEnough } from '@/lib/regions/portal-thresholds'

/** Organizations whose member employers get the report: chambers and economic development organizations. */
export const VALUE_REPORT_ORG_TYPES = ['ECONOMIC_DEVELOPMENT', 'CHAMBER'] as const

/**
 * Whether an organization's member employers get the report: a paid regional organization (every paid level, Essentials and Complete
 * both; Institution.plan is anything but FREE), never a demo (the demo shows a sample in its portal instead).
 */
export function valueReportOrg(o: { plan: string | null | undefined; orgType: string | null | undefined; isDemo: boolean }): boolean {
  return !o.isDemo && o.plan !== 'FREE' && (VALUE_REPORT_ORG_TYPES as readonly string[]).includes(o.orgType ?? '')
}

export interface Quarter {
  /** 2026-Q4 */
  key: string
  /** October to December 2026 */
  label: string
  from: Date
  to: Date
}

const MONTH = (d: Date) => new Intl.DateTimeFormat('en-US', { month: 'long', timeZone: 'UTC' }).format(d)

/** The quarter that `from` starts (UTC). */
export function quarterOf(from: Date): Quarter {
  const y = from.getUTCFullYear()
  const q = Math.floor(from.getUTCMonth() / 3)
  const start = new Date(Date.UTC(y, q * 3, 1))
  const to = new Date(Date.UTC(y, q * 3 + 3, 1))
  const last = new Date(Date.UTC(y, q * 3 + 2, 1))
  return { key: `${y}-Q${q + 1}`, label: `${MONTH(start)} to ${MONTH(last)} ${y}`, from: start, to }
}

/** The quarter a report sent today covers: the last full calendar quarter (UTC). */
export function reportQuarter(now = new Date()): Quarter {
  const startOfThis = new Date(Date.UTC(now.getUTCFullYear(), Math.floor(now.getUTCMonth() / 3) * 3, 1))
  return quarterOf(new Date(Date.UTC(startOfThis.getUTCFullYear(), startOfThis.getUTCMonth() - 3, 1)))
}

/** The quarter before `q`. */
export const previousQuarter = (q: Quarter): Quarter => quarterOf(new Date(Date.UTC(q.from.getUTCFullYear(), q.from.getUTCMonth() - 3, 1)))

/** Whether today's employer email carries the report: the first digest (day 1 to 7) of January, April, July and October. */
export const isValueReportDay = (now = new Date()) => isFirstDigestOfMonth(now) && now.getUTCMonth() % 3 === 0

/** The next day the report goes out (the first Tuesday of the next quarter's first month), for the portal. */
export function nextReportDate(now = new Date()): Date {
  const firstMonth = Math.floor(now.getUTCMonth() / 3) * 3
  const candidates = [0, 3].map((add) => new Date(Date.UTC(now.getUTCFullYear(), firstMonth + add, 1)))
  for (const start of candidates) {
    const d = new Date(start)
    while (d.getUTCDay() !== 2) d.setUTCDate(d.getUTCDate() + 1)
    if (d.getTime() >= Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())) return d
  }
  return candidates[1]
}

/**
 * The relocator line. At REPORT_MIN_CELL or more people, the count. Below it (zero included, so a small count and none read the same),
 * the region's demand line instead (talent-count.ts demandLine, the wording the count-only Free plan uses: "48 people are searching
 * for finance and accounting roles in Greater Louisville", itself never a count under REPORT_MIN_CELL), or words with no number when
 * the demand could not be read.
 */
export function relocatorLine(people: number, areaLabel: string, orgName: string, demand: string | null = null): { counted: boolean; text: string } {
  if (people >= REPORT_MIN_CELL) {
    return { counted: true, text: `${people.toLocaleString('en-US')} relocators planning a move to ${areaLabel} looked at your jobs: opened, saved or applied.` }
  }
  return { counted: false, text: demand ?? `People across ${areaLabel} use the ${orgName} board to find jobs like yours.` }
}

/**
 * The Dossier line: how many people shared their Dossier (their candidate profile) with the member this quarter, when they told it
 * they applied (Get noticed, src/lib/get-noticed/). A count only at REPORT_MIN_CELL or more; under it (zero and unknown included),
 * what the member gets, with no number.
 */
export function dossierLine(shared: number | null): { counted: boolean; text: string } {
  if (shared != null && shared >= REPORT_MIN_CELL) {
    return { counted: true, text: `${shared.toLocaleString('en-US')} job seekers shared their Dossier (their candidate profile) with you when they applied.` }
  }
  return { counted: false, text: 'Job seekers can share their Dossier (their candidate profile) with you when they apply.' }
}

export type ValueCtaKind = 'post' | 'upgrade' | 'post_more'

/**
 * The one line to act on: post a job when there were none on the board; on the Free hiring plan, the upgrade that shows who is
 * interested; otherwise post another job.
 */
export function valueCta(a: { jobs: number; freePlan: boolean; upgradeLabel: string }): { kind: ValueCtaKind; line: string; button: string } {
  if (a.jobs === 0) return { kind: 'post', line: 'You had no jobs on the board last quarter. Post one and it reaches everyone looking here, relocators included.', button: 'Post a job' }
  if (a.freePlan) return { kind: 'upgrade', line: `On ${a.upgradeLabel} you see who is interested and can ask each person for an introduction.`, button: `See ${a.upgradeLabel}` }
  return { kind: 'post_more', line: 'Hiring for something else? Post it and it goes on the board the same way.', button: 'Post another job' }
}

/** One member employer's quarter, ready for the email and the portal. */
export interface ValueSection {
  memberCompanyId: string
  institutionId: string
  orgName: string
  orgLogoUrl: string | null
  orgAccent: string | null
  areaLabel: string
  quarterKey: string
  quarterLabel: string
  companyName: string
  jobs: number
  views: number
  applications: number
  relocators: { counted: boolean; text: string }
  /** Dossiers shared with the member in the quarter: a count at REPORT_MIN_CELL or more, else what members get. */
  dossiers: { counted: boolean; text: string }
  /** Raw relocator count, kept for the log (never printed under REPORT_MIN_CELL). */
  relocatorPeople: number
  /** First report for this member: board views and Apply clicks count from when each job was posted. */
  sincePosted: boolean
  /** Running totals of the board's view and Apply-click counters at send time; next quarter's figures start from these. */
  boardViewsTotal: number
  applyClicksTotal: number
  cta: { kind: ValueCtaKind; line: string; button: string; href: string }
}

const n = (v: number) => v.toLocaleString('en-US')

/**
 * Whether the report prints its view and application counts: at VALUE_VIEWS_MIN views or VALUE_APPLICATIONS_MIN applications
 * (portal-thresholds.ts). A typical small member gets 0 to 2 views a quarter, and a report of zeros reads as membership doing nothing.
 */
export const valueCountsShown = (s: Pick<ValueSection, 'views' | 'applications'>) => valueCountsEnough(s)
export { VALUE_APPLICATIONS_MIN, VALUE_VIEWS_MIN }

/**
 * The figures in the order the email and portal print them. Below the bar: only the jobs listed and kept live, and nothing at all
 * when there were none (the lead lines carry the report), so it never reads as all zeros.
 */
export function valueRows(s: Pick<ValueSection, 'jobs' | 'views' | 'applications'>): { label: string; value: string }[] {
  if (!valueCountsShown(s)) return s.jobs > 0 ? [{ label: 'Your jobs listed and kept live on the board', value: n(s.jobs) }] : []
  return [
    { label: 'Your jobs on the board', value: n(s.jobs) },
    { label: 'Views of those jobs', value: n(s.views) },
    { label: 'Applications and Apply clicks', value: n(s.applications) },
  ]
}

/** The member badge line: job seekers on the board can filter to member employers, and the member's jobs are in that list. */
export const badgeLine = (orgName: string) => `Your ${orgName} member badge: job seekers on the board can filter to member employers, and your jobs are in that list.`

/**
 * The lines the report leads with below the bar: the region's demand line (or the relocator count, at 10 or more), the Dossier and
 * the badge. Above the bar the relocator line alone, as before.
 */
export function valueLeadLines(s: Pick<ValueSection, 'views' | 'applications' | 'relocators' | 'dossiers' | 'orgName'>): string[] {
  const lines = [s.relocators.text, s.dossiers.text]
  return valueCountsShown(s) ? lines : [...lines, badgeLine(s.orgName)]
}

/** The same section as plain text, for the plain monthly note a member with no linked login gets. */
export function valueSectionText(s: ValueSection): string[] {
  return [
    `Your ${s.quarterLabel} member report, brought to you by ${s.orgName}`,
    ...valueRows(s).map((r) => `${r.label}: ${r.value}`),
    ...valueLeadLines(s),
    ...(s.sincePosted && valueCountsShown(s) ? ['This is your first report: views and Apply clicks count from when each job was posted.'] : []),
    `${s.cta.line} ${s.cta.href}`,
  ]
}

/** Totals for the organization's portal: members reached and the sums of their figures (relocators only when the sum can show). */
export function valueTotals(rows: { jobs: number; views: number; applications: number; relocatorPeople: number }[]) {
  const relocators = rows.reduce((a, r) => a + r.relocatorPeople, 0)
  return {
    members: rows.length,
    jobs: rows.reduce((a, r) => a + r.jobs, 0),
    views: rows.reduce((a, r) => a + r.views, 0),
    applications: rows.reduce((a, r) => a + r.applications, 0),
    // A sum across members counts a person once per member whose jobs they looked at; shown only at REPORT_MIN_CELL or more.
    relocatorsText: relocators >= REPORT_MIN_CELL ? n(relocators) : `Fewer than ${REPORT_MIN_CELL}`,
  }
}
