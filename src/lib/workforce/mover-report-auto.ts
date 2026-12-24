import 'server-only'
import type { InstitutionOrgType } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { captureServerEvent } from '@/lib/posthog/server'
import { sendOrgDraftEmail } from '@/lib/email/send-org-draft'
import { loadMoverMonth } from './edo-reports-data'
import { areaLabelFor, mayEmail } from './relocation-network-server'
import { moverReportDraft, moverReportMonth, type MoverInterestRow } from './relocation-network'
import { hiringPlan, planAllows, planFor } from '@/lib/employer/hiring-plans'
import { defaultPlanRow, planRows } from '@/lib/employer/hiring-plan-server'
import { talentCountLine } from '@/lib/employer/talent-count'
import { orgSharedCounts } from '@/lib/employer/talent-count-server'
import { orgAppUrl, orgCallbackOrigin } from '@/lib/org-hosts'
import { orgHostKindOf } from '@/lib/higher-ed/workspaces'
import { hireCheckQuestion } from '@/lib/regions/apply-confirm'
import { hireCheckLinks } from '@/lib/regions/apply-confirm-server'
import { valueSectionText } from './member-value-report'
import { VIA_MONTHLY, markValueSectionsSent, valueSectionForCompany, type ValueReportReader } from './member-value-report-server'

// The monthly mover-interest report, sent automatically (owner, 2026-12-21; it used to wait for staff to review and send each one).
// The first Tuesday employer digest of the month carries last month's section for each member company the employer is linked to; a
// member company whose employer gets no digest gets one plain email with the same counts (moverReportDraft), through the mailing rules
// (mayEmail: no shared mailbox, no suppressed address, nothing Hunter did not call deliverable). Every send is logged in
// EmployerMoverReportSend, one row per company and month, so a rerun never sends twice. Counts only, under 10 withheld and small
// markets folded (buildMoverInterestRow), the same figures the Employer report and its CSV show.
//
// Data use: once a month, per organization with member companies (2 today, 16 companies), loadMoverMonth (its movers, each
// company's recent job ids, their clicks, saves and applications: a few thousand narrow rows), plus one keyed read of the log.
// Well under 0.01 GB a month.

export const AUTO_SENDER = 'auto:monthly'

export interface MoverSection {
  memberCompanyId: string
  institutionId: string
  orgName: string
  areaLabel: string
  monthKey: string
  monthLabel: string
  row: MoverInterestRow
  /** The month's "Did you hire anyone through the board?" (src/lib/regions/apply-confirm.ts). */
  hireCheck: { question: string; yesUrl: string; noUrl: string } | null
}

type CompanyRow = {
  id: string
  name: string
  institutionId: string
  employerProfileId: string | null
  contactName: string | null
  contactEmail: string | null
  invitedEmail: string | null
  institution: { name: string; programBrandName: string | null; isDemo: boolean; slug: string; orgType: InstitutionOrgType | null }
}

const companySelect = {
  id: true, name: true, institutionId: true, employerProfileId: true, contactName: true, contactEmail: true, invitedEmail: true,
  institution: { select: { name: true, programBrandName: true, isDemo: true, slug: true, orgType: true } },
} as const

/** Which of these companies already have a report logged for the month. */
async function loggedFor(ids: string[], monthKey: string): Promise<Set<string>> {
  if (!ids.length) return new Set()
  const rows = await prisma.employerMoverReportSend
    .findMany({ where: { memberCompanyId: { in: ids }, month: monthKey }, take: 5000, select: { memberCompanyId: true } })
    .catch(() => [] as { memberCompanyId: string }[])
  return new Set(rows.map((r) => r.memberCompanyId))
}

/** One organization's month, read once per run and shared by its companies. */
function monthReader(period: ReturnType<typeof moverReportMonth>) {
  const rows = new Map<string, Promise<MoverInterestRow[]>>()
  const areas = new Map<string, Promise<string>>()
  const extras = new Map<string, Promise<{ plans: Awaited<ReturnType<typeof planRows>>; line: string }>>()
  return {
    /** For the plain monthly email (#2118): plan rows and the count of people who share, once per organization. */
    talent: (institutionId: string, areaLabel: string) => {
      if (!extras.has(institutionId)) {
        extras.set(institutionId, Promise.all([planRows(institutionId).catch(() => new Map()), orgSharedCounts(institutionId)]).then(([plans, shared]) => ({ plans, line: talentCountLine(shared, areaLabel) })))
      }
      return extras.get(institutionId)!
    },
    row: async (institutionId: string, memberCompanyId: string) => {
      if (!rows.has(institutionId)) rows.set(institutionId, loadMoverMonth(institutionId, period).catch(() => [] as MoverInterestRow[]))
      return (await rows.get(institutionId)!).find((r) => r.memberCompanyId === memberCompanyId) ?? null
    },
    area: (institutionId: string) => {
      if (!areas.has(institutionId)) areas.set(institutionId, areaLabelFor(institutionId).catch(() => 'the region'))
      return areas.get(institutionId)!
    },
  }
}

function sectionOf(c: CompanyRow, row: MoverInterestRow, areaLabel: string, period: ReturnType<typeof moverReportMonth>): MoverSection {
  const orgName = c.institution.programBrandName ?? c.institution.name
  const base = orgAppUrl(c.institution.slug, orgHostKindOf(c.institution.orgType))
  return {
    memberCompanyId: c.id,
    institutionId: c.institutionId,
    orgName,
    areaLabel,
    monthKey: period.key,
    monthLabel: period.label,
    row,
    hireCheck: { question: hireCheckQuestion(orgName, period.label), ...hireCheckLinks(base, c.id, period.key) },
  }
}

/**
 * Last month's sections for one employer's digest: each member company linked to its EmployerProfile, not a demo, not yet sent for the
 * month, where any mover looked at its jobs.
 */
export async function moverSectionsForEmployer(employerProfileId: string, now = new Date(), reader = monthReader(moverReportMonth(now))): Promise<MoverSection[]> {
  const period = moverReportMonth(now)
  const companies = await prisma.memberCompany
    .findMany({ where: { employerProfileId, institution: { isDemo: false } }, take: 50, select: companySelect })
    .catch(() => [] as CompanyRow[])
  const done = await loggedFor(companies.map((c) => c.id), period.key)
  const out: MoverSection[] = []
  for (const c of companies) {
    if (done.has(c.id)) continue
    const row = await reader.row(c.institutionId, c.id)
    if (!row?.active) continue
    out.push(sectionOf(c, row, await reader.area(c.institutionId), period))
  }
  return out
}

/** Log the sections a digest carried. */
export async function markMoverSectionsSent(sections: MoverSection[], sentTo: string): Promise<void> {
  if (!sections.length) return
  await prisma.employerMoverReportSend
    .createMany({ data: sections.map((s) => ({ institutionId: s.institutionId, memberCompanyId: s.memberCompanyId, month: s.monthKey, sentTo, sentBy: AUTO_SENDER })) })
    .catch(() => null)
  for (const s of sections) {
    captureServerEvent('cron', 'employer_mover_report_sent', { companyId: s.memberCompanyId, orgId: s.institutionId, month: s.monthKey, via: 'digest', emailed: true })
  }
}

/**
 * The plain monthly email for every member company the digest did not cover: no linked employer, or an employer whose digest did
 * not go out. Skips an employer that unsubscribed from our employer email (marketDigestOptedOut), demos, companies already logged for
 * the month, and companies no mover looked at. In a quarter's first month (`value`), a paid regional organization's member also gets
 * its member value report here (member-value-report-server.ts), with or without mover activity. Returns how many were sent.
 */
export async function sendMonthlyMoverReports(now = new Date(), reader = monthReader(moverReportMonth(now)), value: ValueReportReader | null = null): Promise<{ sent: number; skipped: number }> {
  const period = moverReportMonth(now)
  const companies = await prisma.memberCompany
    .findMany({ where: { institution: { isDemo: false } }, orderBy: { id: 'asc' }, take: 2000, select: companySelect })
    .catch(() => [] as CompanyRow[])
  const done = await loggedFor(companies.map((c) => c.id), period.key)
  const profileIds = [...new Set(companies.map((c) => c.employerProfileId).filter((x): x is string => !!x))]
  const optedOut = new Set(
    profileIds.length
      ? (await prisma.employerProfile.findMany({ where: { id: { in: profileIds }, marketDigestOptedOut: true }, select: { id: true } }).catch(() => [] as { id: string }[])).map((p) => p.id)
      : [],
  )
  let sent = 0
  let skipped = 0
  for (const c of companies) {
    if (done.has(c.id) && !value) continue
    if (c.employerProfileId && optedOut.has(c.employerProfileId)) { skipped += 1; continue }
    const to = (c.contactEmail ?? c.invitedEmail ?? '').trim().toLowerCase()
    if (!to) { skipped += 1; continue }
    const moverRow = done.has(c.id) ? null : await reader.row(c.institutionId, c.id)
    const row = moverRow?.active ? moverRow : null
    const val = value ? await valueSectionForCompany(c, value).catch(() => null) : null
    if (!row && !val) continue
    const ok = await mayEmail(to).catch(() => ({ ok: false as const, why: 'check failed' }))
    if (!ok.ok) { skipped += 1; continue }
    if (!row && val) {
      // A quarter's member value report with no mover activity to go with it: the same plain note, the report alone.
      const hi = c.contactName?.trim() ? `Hi ${c.contactName.trim().split(/\s+/)[0]},` : 'Hello,'
      const body = [hi, '', ...valueSectionText(val), '', 'Counts of people only, never names.', 'Reply to this email to stop these reports.', '', val.orgName].join('\n')
      const r = await sendOrgDraftEmail({ to, replyTo: null, orgName: val.orgName, subject: `What your ${val.orgName} membership brought ${c.name}, ${val.quarterLabel}`, body })
      if (!r.sent) { skipped += 1; continue }
      sent += 1
      await markValueSectionsSent([val], to, VIA_MONTHLY)
      continue
    }
    if (!row) continue
    const s = sectionOf(c, row, await reader.area(c.institutionId), period)
    // A Free member employer's note adds the count of people who share with hiring companies, and where to see who (#2118).
    const t = await reader.talent(c.institutionId, s.areaLabel).catch(() => null)
    const free = !!t && !planAllows((t.plans.get(c.id) ?? defaultPlanRow(c.id, false)).plan, 'shared_people')
    const talent = free && t?.line ? { line: t.line, planLabel: hiringPlan(planFor('shared_people')).label, portalUrl: `${orgCallbackOrigin('workforce')}/i/${c.institution.slug}/employer/plan` } : null
    const draft = moverReportDraft({ orgName: s.orgName, areaLabel: s.areaLabel, monthLabel: s.monthLabel, row, contactName: c.contactName, talent, hireCheck: s.hireCheck })
    // The quarter's member value report goes on top of the same note (no second email).
    const body = val ? draft.body.replace(/\n\n/, `\n\n${valueSectionText(val).join('\n')}\n\n`) : draft.body
    const r = await sendOrgDraftEmail({ to, replyTo: null, orgName: s.orgName, subject: draft.subject, body })
    if (!r.sent) { skipped += 1; continue }
    sent += 1
    if (val) await markValueSectionsSent([val], to, VIA_MONTHLY)
    await prisma.employerMoverReportSend
      .create({ data: { institutionId: c.institutionId, memberCompanyId: c.id, month: period.key, sentTo: to, sentBy: AUTO_SENDER } })
      .catch(() => null)
    captureServerEvent('cron', 'employer_mover_report_sent', { companyId: c.id, orgId: c.institutionId, month: period.key, via: 'monthly_email', emailed: true })
  }
  return { sent, skipped }
}

/** A reader both steps of one run share, so each organization's month is read once. */
export const moverMonthReader = (now = new Date()) => monthReader(moverReportMonth(now))
