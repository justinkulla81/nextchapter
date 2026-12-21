import 'server-only'
import { prisma } from '@/lib/prisma'
import { createResend } from '@/lib/email/resend-client'
import { emailDocument, escapeHtml } from '@/lib/help/email-layout'
import { captureServerEvent } from '@/lib/posthog/server'
import { TOP_EMPLOYERS, topEmployerKey } from '@/lib/companies/top-employers'

// The weekly large-employer coverage report (Mondays, in bundle-monday). Reads EmployerCoverage (one row per job site our large-employer
// feeds read, a few hundred rows) and emails the owner: how many of the sites' own jobs our board shows, the employers we show less than
// half of (largest gap first), and the well-known employers (top-employers.ts) none of these feeds reads. Database reads: the whole
// EmployerCoverage table (~400 rows x ~100 B), once a week.

const ADMIN_TO = process.env.HELP_FORWARD_TO || process.env.CONTACT_FORWARD_TO || 'justin@launchyournextchapter.com'
const SUPPORT = 'support@launchyournextchapter.com'
const UNDER = 0.5
const fmt = (n: number) => n.toLocaleString('en-US')

export interface EmployerCoverageSummary { sites: number; siteJobs: number; shown: number; under: { employer: string; siteJobs: number; shown: number }[]; unread: string[] }

/** Pure: the report's figures from the tracker rows. */
export function summarizeCoverage(rows: readonly { employer: string; siteJobs: number; heldOpen: number }[], knownNames: readonly string[]): EmployerCoverageSummary {
  const by = new Map<string, { employer: string; siteJobs: number; shown: number }>()
  for (const r of rows) {
    const k = topEmployerKey(r.employer)
    const e = by.get(k) ?? { employer: r.employer, siteJobs: 0, shown: 0 }
    e.siteJobs += r.siteJobs
    e.shown += Math.min(r.heldOpen, r.siteJobs)
    by.set(k, e)
  }
  const all = [...by.values()]
  const under = all.filter((e) => e.siteJobs >= 20 && e.shown < e.siteJobs * UNDER).sort((a, b) => (b.siteJobs - b.shown) - (a.siteJobs - a.shown))
  const unread = knownNames.filter((n) => !by.has(topEmployerKey(n)))
  return { sites: rows.length, siteJobs: all.reduce((s, e) => s + e.siteJobs, 0), shown: all.reduce((s, e) => s + e.shown, 0), under, unread }
}

export async function runEmployerCoverageReport(): Promise<EmployerCoverageSummary & { sent: boolean }> {
  const rows = await prisma.employerCoverage.findMany({ select: { employer: true, siteJobs: true, heldOpen: true } })
  const s = summarizeCoverage(rows, TOP_EMPLOYERS.map((e) => e.name))
  if (!rows.length) return { ...s, sent: false }
  const pct = s.siteJobs ? Math.round((s.shown / s.siteJobs) * 100) : 0
  const headline = `Our board shows ${pct}% of ${fmt(s.siteJobs)} jobs on ${fmt(s.sites)} large-employer sites`
  const top = s.under.slice(0, 40)
  const tableRows = top.map((e) => `<tr><td style="padding:5px 12px 5px 0">${escapeHtml(e.employer)}</td><td style="padding:5px 12px 5px 0;text-align:right">${fmt(e.shown)} of ${fmt(e.siteJobs)}</td><td style="padding:5px 0;text-align:right">${Math.round((e.shown / e.siteJobs) * 100)}%</td></tr>`).join('')
  const html = emailDocument({
    preheader: `${s.under.length} employers under half; ${s.unread.length} well-known employers no feed reads.`,
    label: 'Employer coverage',
    footer: 'From the Phenom, Eightfold, Workday, Amazon and employer-sitemap feeds. "Shown" is jobs open and confirmed in the last 14 days, the board\'s own rule. A Workday site with no country facet counts its non-US jobs too, and a sitemap lists every job.',
    bodyHtml: `
      <p style="margin:0 0 6px;font-size:20px;font-weight:700;line-height:1.3">${escapeHtml(headline)}</p>
      <p style="margin:0 0 14px;font-size:14px;color:#55606e">${fmt(s.under.length)} employers show under half of their jobs with us. Largest gaps first:</p>
      <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="font-size:14px">${tableRows}</table>
      <p style="margin:18px 0 6px;font-size:16px;font-weight:700">Well-known employers no large-employer feed reads (${fmt(s.unread.length)})</p>
      <p style="margin:0 0 14px;font-size:14px;color:#55606e">${escapeHtml(s.unread.slice(0, 80).join(', '))}${s.unread.length > 80 ? ' ...' : ''}</p>`,
  })
  const text = `${headline}.\n\nUnder half (largest gap first):\n` + top.map((e) => `- ${e.employer}: ${fmt(e.shown)} of ${fmt(e.siteJobs)}`).join('\n') +
    `\n\nWell-known employers no large-employer feed reads (${s.unread.length}): ${s.unread.slice(0, 80).join(', ')}`
  const { error } = await createResend(process.env.RESEND_API_KEY, 'admin').emails.send({ from: `NextChapter Support <${SUPPORT}>`, to: ADMIN_TO, subject: `Employer coverage: ${pct}% of large-employer jobs shown`, html, text })
  if (error) console.error('Employer coverage email failed:', error)
  captureServerEvent('system', 'employer_coverage_report_sent', { sites: s.sites, siteJobs: s.siteJobs, shown: s.shown, under: s.under.length, unread: s.unread.length, sent: !error })
  return { ...s, sent: !error }
}
