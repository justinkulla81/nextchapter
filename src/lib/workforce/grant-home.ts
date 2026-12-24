// The simpler Home of an organization that runs a state grant (owner brief, 2026-12-24: One Louisville's Kentucky Talent
// Recruitment Grant, demo 2027-01-06). Three parts only: grant progress toward the two goals, what needs you, and the next report
// due to the state with its draft PDF. Everything else on the usual Home sits under "More". Pure and client-safe: the screen
// (screens-grant-home.tsx) and the PDF route hand it what they read.

import type { AnnualReport } from './annual-report'
import { grantPeriod, type GrantPeriod, type GrantProgramConfig } from './grant-config'
import type { GrantProgramReport } from './grant-program'

const DAY = 86_400_000

/** Which Home an organization gets: the grant Home only when a grant program is configured for it (grantProgramFor). */
export const homeLayoutFor = (cfg: GrantProgramConfig | null | undefined): 'grant' | 'standard' => (cfg ? 'grant' : 'standard')

export interface NextGrantReport { period: GrantPeriod; daysLeft: number; overdue: boolean }

/**
 * The next report due to the state: the first period whose due date is today or later; after the last due date, the last one
 * (overdue). Days left count whole days from today (UTC) to the due date.
 */
export function nextGrantReport(cfg: Pick<GrantProgramConfig, 'periods'>, now: Date): NextGrantReport {
  const all = cfg.periods.map(grantPeriod)
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
  const next = all.find((p) => p.due.getTime() >= today) ?? all[all.length - 1]
  const daysLeft = Math.round((next.due.getTime() - today) / DAY)
  return { period: next, daysLeft, overdue: daysLeft < 0 }
}

export const daysLeftText = (n: NextGrantReport) =>
  n.overdue ? `${Math.abs(n.daysLeft).toLocaleString('en-US')} ${Math.abs(n.daysLeft) === 1 ? 'day' : 'days'} past due` : n.daysLeft === 0 ? 'Due today' : `${n.daysLeft.toLocaleString('en-US')} ${n.daysLeft === 1 ? 'day' : 'days'} left`

export interface HomeNeed { key: string; title: string; why?: string; href: string; action: string }
export interface GrantHomeAction { key: string; href: string; label: string }

/** The page's one primary action: the top Needs-you item's own button, or, when nothing needs her, the state grant report. */
export function grantHomePrimary(needs: HomeNeed[], reportHref: string): GrantHomeAction {
  const top = needs[0]
  return top ? { key: top.key, href: top.href, label: top.action } : { key: 'open_grant_report', href: reportHref, label: 'Open the state grant report' }
}

/** Where the report and its draft live, for one period. */
/** `reportsHref`: the Reports section's address (its first page is the report list). */
export const grantReportHref = (reportsHref: string, periodKey: string) => `${reportsHref}?r=grant&gp=${encodeURIComponent(periodKey)}`
export const grantDraftPdfHref = (slug: string, periodKey: string) => `/i/${slug}/export/grant-report?gp=${encodeURIComponent(periodKey)}`

const longDay = (iso: string) => new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${iso}T00:00:00Z`))
export const dueText = (p: Pick<GrantPeriod, 'due'>) => longDay(p.due.toISOString().slice(0, 10))

/**
 * The state grant report for one period as a draft PDF, in the year's report layout (annual-report-pdf.tsx renders it). The
 * same words and counts as the screen and the CSV: every count already passed the privacy rule in buildGrantProgram.
 */
export function grantDraftReport(r: GrantProgramReport, orgName: string, builtAt: Date): AnnualReport {
  const fig = (label: string, value: string, source: string) => ({ label, value, source })
  const sections: AnnualReport['sections'] = [
    {
      key: 'goals',
      title: 'Progress toward the goals, since the grant began',
      figures: [
        fig(`${r.goals.applications.label} (goal ${r.goals.applications.target.toLocaleString('en-US')})`, r.goals.applications.count.text, r.goals.applications.note),
        fig(`${r.goals.leads.label} (goal ${r.goals.leads.target.toLocaleString('en-US')})`, r.goals.leads.count.text, r.goals.leads.note),
      ],
    },
    { key: 'applications', title: 'Applications in this period', figures: r.applications.map((l) => fig(l.label, l.cell.text, l.note)) },
    {
      key: 'leads',
      title: `Qualified leads in this period: ${r.leads.total.text}`,
      figures: r.leads.bySource.map((s) => fig(s.label, s.cell.text, s.note)),
      note: r.leads.definition,
    },
    { key: 'totals', title: 'Clicks, form fills and hires', figures: r.lines.map((l) => fig(l.label, l.cell.text, l.note)) },
    {
      key: 'counties',
      title: 'By county: qualified leads and applications on the board',
      figures: r.counties.rows.map((c) => fig(
        `${c.name}${c.kind === 'grant' ? ' (grant county)' : ''}`,
        `${c.cells.leads.text} leads · ${c.cells.applications.text} applications`,
        `Job clicks ${c.cells.jobClicks.text}, Apply clicks ${c.cells.applyClicks.text}, confirmed hires ${c.cells.hires.text}.`,
      )),
      note: r.counties.note,
    },
  ]
  if (r.topMarkets.length) sections.push({ key: 'markets', title: 'Top markets people came from', figures: r.topMarkets.map((m) => fig(m.name, m.cell.text, 'Sign-ups, job alert sign-ups and imported leads in this period.')) })
  if (r.topTitles.length) sections.push({ key: 'titles', title: 'Top job titles clicked', figures: r.topTitles.map((m) => fig(m.name, m.cell.text, 'Job clicks and Apply clicks on your board in this period.')) })
  return {
    title: `${r.name}: draft report`,
    orgName,
    periodLabel: `${r.period.label}${r.period.due ? ` · due ${longDay(r.period.due)}` : ''}`,
    builtLabel: `${r.sample ? 'Sample figures, made up for this demo. ' : ''}Draft built ${builtAt.toISOString().slice(0, 10)} by NextChapter. Check it before you send it.`,
    privacyNote: 'Counts only: no person is named, and no count under 10 is shown.',
    sections,
  }
}
