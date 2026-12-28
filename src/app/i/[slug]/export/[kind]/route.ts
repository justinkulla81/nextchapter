import { NextResponse, type NextRequest } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireWorkspace } from '@/lib/higher-ed/access'
import { suppressionRows, updatesExportRows } from '@/lib/higher-ed/views'
import { csvContentHeaders, rowsToCsv } from '@/lib/admin/csv-export'
import { captureServerEvent } from '@/lib/posthog/server'
import { etplRows, wioaOn, wioaReport } from '@/lib/higher-ed/programs'
import { memberExport } from '@/lib/higher-ed/data-requests'
import { recordInstitutionAudit } from '@/lib/higher-ed/partner-audit'
import { blockedExport, lockedReason, PLAN_CONTACT_EMAIL } from '@/lib/plans/entitlements'
import type { WorkspaceContext } from '@/lib/higher-ed/access'
import { loadProgramsMarket } from '@/lib/higher-ed/programs-market-data'
import { handleWarnExport, orgRegion } from '@/lib/warn/region-export'
import { isOrgExportKind, ORG_EXPORT_COLUMNS, orgExportRows } from '@/lib/higher-ed/org-exports'
import { csvRows, halfPeriod, isReportKey, moveCsvRows, moveSection } from '@/lib/workforce/edo-reports'
import { loadMoveCounts } from '@/lib/workforce/move-verification-data'
import { moveSettingsFrom } from '@/lib/workforce/move-verification'
import { loadActivityQuarter, loadAnnualReportInput, loadEdoReport } from '@/lib/workforce/edo-reports-data'
import { completeItemForReport, completeMode } from '@/lib/regions/plan-items'
import { buildAnnualReport } from '@/lib/workforce/annual-report'
import { renderAnnualReportPdf } from '@/lib/workforce/annual-report-pdf'
import { grantProgramFor, pickGrantPeriod } from '@/lib/workforce/grant-config'
import { loadGrantProgram } from '@/lib/workforce/grant-program-data'
import { grantDraftReport, nextGrantReport } from '@/lib/workforce/grant-home'
import { orgKindOf } from '@/lib/higher-ed/workspaces'
import { BOARD_CSV_COLUMNS, boardCsvRows } from '@/lib/regions/board-owner'
import { loadBoardResults } from '@/lib/regions/board-owner-server'
import { loadNenPartnerData } from '@/lib/crucible/partners/cohort-data'
import { cohortCsv } from '@/lib/crucible/partners/cohort-report'
import { partnerBenefitsOn, partnerBenefitsPreview } from '@/lib/regions/partner-benefits'
import { buildReportFor, loadPartnerReport } from '@/lib/regions/partner-benefits-server'
import { editionMonth, isEditionMonth } from '@/lib/regions/partner-report'
import { renderPartnerReportPdf } from '@/lib/regions/partner-report-pdf'
import { regionForOrg } from '@/lib/regions/region-org'

const UPDATES_COLUMNS = ['external_id', 'email', 'employer', 'title', 'start_date', 'in_transition', 'do_not_solicit', 'prospect_flag', 'engagement_tier', 'last_active', 'email_status'] as const
const ETPL_COLUMNS = ['program', 'cip_code', 'credential_type', 'credential', 'hours', 'cost', 'modality', 'prerequisites', 'enrolled', 'completed', 'completion_rate', 'credential_rate', 'placement_rate_180d'] as const
const WIOA_COLUMNS = ['first_name', 'last_name', 'email', 'program', 'cohort', 'funding', 'status', 'enrolled', 'completed', 'credential', 'placed', 'employer'] as const
const PROGRAMS_COLUMNS = ['major', 'cip_series', 'degrees_2023_24', 'bachelors', 'masters', 'doctoral', 'degrees_2020_21', 'change_here_pct', 'share_of_us_graduates_pct', 'degree_field', 'field_standing', 'us_open_jobs', 'us_open_jobs_per_100_graduates', 'us_early_career_pay', 'us_mid_career_pay', 'us_late_career_pay', 'projected_growth_to_2035_pct', 'edition'] as const
const SUPPRESSION_COLUMNS = ['external_id', 'email', 'first_name', 'last_name', 'since', 'grace_ends'] as const

const day = (v: unknown) => (v instanceof Date ? v.toISOString().slice(0, 10) : v)
// A CRM opens these in a spreadsheet: a cell starting with = + - @ is text.
const safe = (v: unknown) => (typeof v === 'string' && /^[=+\-@]/.test(v) ? `'${v}` : v)

function csv(columns: readonly string[], rows: Record<string, unknown>[]): string {
  const header = columns.join(',')
  if (!rows.length) return header
  return rowsToCsv(rows.map((r) => Object.fromEntries(columns.map((c) => [c, safe(day(r[c]))]))))
}

// The free plan has no exports or CRM exchange: a plain-language 402, not a
// broken download. An alum's own data and a staff member-data request (privacy
// rights) are never gated.
function exportBlock(ctx: WorkspaceContext, kind: string): NextResponse | null {
  const feature = blockedExport(kind, ctx.institution.plan)
  if (!feature) return null
  captureServerEvent(ctx.userId, 'entitlement_export_blocked', { slug: ctx.institution.slug, kind, feature, plan: ctx.institution.plan })
  return NextResponse.json({ error: lockedReason(feature) }, { status: 402 })
}

// CRM exchange downloads (spec §9): the updates file Development imports
// into the CRM, and the do-not-solicit suppression list.
export async function GET(_request: NextRequest, { params }: { params: Promise<{ slug: string; kind: string }> }) {
  const { slug, kind } = await params
  const stamp = new Date().toISOString().slice(0, 10)

  // Talent Hub or Career Services › AI skills challenge: one row per participant (all groups, or ?group=<id>).
  if (kind === 'nen-cohort') {
    const sp = _request.nextUrl.searchParams
    const ctx = await requireWorkspace(slug, sp.get('ws') === 'career' ? 'career' : 'hub')
    const data = await loadNenPartnerData(ctx.institution.id, sp.get('group'))
    captureServerEvent(ctx.userId, 'nen_cohort_exported', { institutionId: ctx.institution.id, cohortId: sp.get('group'), participants: data.people.length })
    const names = new Map(data.cohorts.map((c) => [c.id, c.name]))
    return new NextResponse(cohortCsv(data.people, names), { headers: csvContentHeaders(`ai-skills-challenge-${stamp}.csv`) })
  }

  // Talent Hub › Board results: the region board's month-by-month results. Counts under 10 are always held back in the file.
  if (kind === 'board-results') {
    const ctx = await requireWorkspace(slug, 'hub')
    const data = await loadBoardResults(ctx.institution.id)
    captureServerEvent(ctx.userId, 'board_results_exported', { institutionId: ctx.institution.id, months: data.months.length })
    return new NextResponse(csv(BOARD_CSV_COLUMNS, boardCsvRows(data.months)), { headers: csvContentHeaders(`board-results-${stamp}.csv`) })
  }

  // FERPA: an alum's own record, or (admin) any member's, as JSON.
  if (kind === 'my-data' || kind === 'member-data') {
    const ctx = await requireWorkspace(slug, kind === 'my-data' ? 'candidate' : 'admin')
    const memberId = kind === 'my-data' ? ctx.memberId : _request.nextUrl.searchParams.get('memberId')
    if (!memberId) return NextResponse.json({ error: 'No member record.' }, { status: 404 })
    const data = await memberExport(ctx.institution.id, memberId)
    if (!data) return NextResponse.json({ error: 'Not found.' }, { status: 404 })
    if (kind === 'member-data' && !ctx.readOnly) {
      // Logged (already done) so the college can show what it disclosed and when.
      const by = ctx.email ?? ctx.userId
      await prisma.dataRequest.create({ data: { institutionId: ctx.institution.id, memberId, email: data.member.email, kind: 'EXPORT', status: 'DONE', note: 'Downloaded by staff.', requestedBy: by, completedBy: by, completedAt: new Date() } })
    }
    captureServerEvent(ctx.userId, kind === 'my-data' ? 'he_my_data_exported' : 'he_member_data_exported', { institutionId: ctx.institution.id, memberId })
    if (kind === 'member-data') await recordInstitutionAudit(ctx, 'export.member_data', { type: 'member', id: memberId })
    return new NextResponse(JSON.stringify(data, null, 2), {
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Content-Disposition': `attachment; filename="${slug}-${kind}-${stamp}.json"`, 'Cache-Control': 'no-store' },
    })
  }

  // Layoff data: WARN notices in the organization's region (Admin › Layoff data feed), CSV or JSON. Public records, so a
  // read-only seat can download them too. Without a region set, any states the admin types.
  if (kind === 'warn-notices') {
    const ctx = await requireWorkspace(slug, 'admin')
    if (ctx.units?.length) return NextResponse.json({ error: 'Ask your organization admin: this is a whole-organization download.' }, { status: 403 })
    const region = await orgRegion(ctx.institution.id)
    const res = await handleWarnExport({ params: _request.nextUrl.searchParams, allowed: region.length ? region : null, distinctId: ctx.userId, orgId: ctx.institution.id, fileBase: `${slug}-warn-notices` })
    if (res.ok) await recordInstitutionAudit(ctx, 'export.warn_notices', { type: 'export', detail: { rows: Number(res.headers.get('X-Row-Count') ?? 0) } })
    return res
  }

  if (kind === 'updates') {
    const ctx = await requireWorkspace(slug, 'development')
    const blocked = exportBlock(ctx, 'updates')
    if (blocked) return blocked
    const started = new Date()
    const rows = await updatesExportRows(ctx)
    // Approved signals in this file count as exported, and the run is logged
    // next to the imports. A read-only seat can download but changes nothing.
    const exported = ctx.readOnly
      ? { count: 0 }
      : await prisma.prospectFlag.updateMany({
          where: { institutionId: ctx.institution.id, approvedAt: { not: null }, dismissedAt: null, exportedAt: null },
          data: { exportedAt: started },
        })
    if (!ctx.readOnly) {
      await prisma.crmExchangeRun.create({
        data: { institutionId: ctx.institution.id, direction: 'EXPORT_UPDATES', fileName: `${slug}-updates-${stamp}.csv`, rowCount: rows.length, status: 'SUCCEEDED', createdBy: ctx.email ?? ctx.userId, startedAt: started, completedAt: new Date() },
      })
    }
    captureServerEvent(ctx.userId, 'he_crm_updates_exported', { institutionId: ctx.institution.id, rows: rows.length, signals: exported.count })
    await recordInstitutionAudit(ctx, 'export.updates', { type: 'export', detail: { rows: rows.length } })
    return new NextResponse(csv(UPDATES_COLUMNS, rows), { headers: csvContentHeaders(`${slug}-updates-${stamp}.csv`) })
  }

  if (kind === 'suppression') {
    const ctx = await requireWorkspace(slug, 'development')
    const blocked = exportBlock(ctx, 'suppression')
    if (blocked) return blocked
    const rows = await suppressionRows(ctx)
    captureServerEvent(ctx.userId, 'he_suppression_exported', { institutionId: ctx.institution.id, rows: rows.length })
    await recordInstitutionAudit(ctx, 'export.suppression', { type: 'export', detail: { rows: rows.length } })
    return new NextResponse(csv(SUPPRESSION_COLUMNS, rows), { headers: csvContentHeaders(`${slug}-do-not-solicit-${stamp}.csv`) })
  }

  if (kind === 'etpl') {
    const ctx = await requireWorkspace(slug, 'workforce')
    const blocked = exportBlock(ctx, 'etpl')
    if (blocked) return blocked
    const rows = (await etplRows(ctx.institution.id)).map((r) => ({
      program: r.name, cip_code: r.cipCode, credential_type: r.credentialType, credential: r.credential, hours: r.hours, cost: r.costCents / 100, modality: r.modality,
      prerequisites: r.prerequisites, enrolled: r.enrolled, completed: r.completed, completion_rate: r.completionRate === null ? null : Math.round(r.completionRate * 1000) / 10,
      credential_rate: r.credentialRate === null ? null : Math.round(r.credentialRate * 1000) / 10, placement_rate_180d: r.placementRate === null ? null : Math.round(r.placementRate * 1000) / 10,
    }))
    captureServerEvent(ctx.userId, 'he_etpl_exported', { institutionId: ctx.institution.id, programs: rows.length })
    await recordInstitutionAudit(ctx, 'export.etpl', { type: 'export', detail: { rows: rows.length } })
    return new NextResponse(csv(ETPL_COLUMNS, rows), { headers: csvContentHeaders(`${slug}-etpl-${stamp}.csv`) })
  }

  if (kind === 'wioa') {
    const ctx = await requireWorkspace(slug, 'workforce')
    const blocked = exportBlock(ctx, 'wioa')
    if (blocked) return blocked
    const inst = await prisma.institution.findUniqueOrThrow({ where: { id: ctx.institution.id }, select: { enabledFeatures: true } })
    if (!wioaOn(inst.enabledFeatures)) return NextResponse.json({ error: 'WIOA is off for this college' }, { status: 404 })
    const r = await wioaReport(ctx.institution.id)
    const rows = r.rows.map((x) => ({
      first_name: x.firstName, last_name: x.lastName, email: x.email, program: x.program, cohort: x.cohort, funding: x.payer.toLowerCase(),
      status: x.status.toLowerCase(), enrolled: x.enrolledAt, completed: x.completedAt, credential: x.credential, placed: x.placedAt, employer: x.employer,
    }))
    captureServerEvent(ctx.userId, 'he_wioa_exported', { institutionId: ctx.institution.id, rows: rows.length })
    await recordInstitutionAudit(ctx, 'export.wioa', { type: 'export', detail: { rows: rows.length } })
    return new NextResponse(csv(WIOA_COLUMNS, rows), { headers: csvContentHeaders(`${slug}-wioa-participants-${stamp}.csv`) })
  }

  if (kind === 'programs') {
    const ctx = await requireWorkspace(slug, 'academic')
    const blocked = exportBlock(ctx, 'programs')
    if (blocked) return blocked
    const inst = await prisma.institution.findUniqueOrThrow({ where: { id: ctx.institution.id }, select: { name: true, profile: true } })
    const result = await loadProgramsMarket(inst)
    if (!result.ok) return NextResponse.json({ error: 'No programs on record for this college.' }, { status: 404 })
    const d = result.data
    const r1 = (x: number | null | undefined) => (x == null ? null : Math.round(x * 10) / 10)
    const rows = d.rows.map((r) => ({
      major: r.major.title, cip_series: r.major.cip, degrees_2023_24: r.total, bachelors: r.bach, masters: r.master, doctoral: r.doctoral, degrees_2020_21: r.total0,
      change_here_pct: r1(r.hereChange), share_of_us_graduates_pct: r1(r.shareOfUs * 100), degree_field: r.major.field, field_standing: r.standing,
      us_open_jobs: r.field && r.field.covered !== false ? r.field.open : null, us_open_jobs_per_100_graduates: r.field?.perHundred ?? null,
      us_early_career_pay: r.field?.stages.early.pay ?? null, us_mid_career_pay: r.field?.stages.mid.pay ?? null, us_late_career_pay: r.field?.stages.late.pay ?? null,
      projected_growth_to_2035_pct: r1(r.field?.growth), edition: d.edition,
    }))
    captureServerEvent(ctx.userId, 'programs_market_export_downloaded', { institutionId: ctx.institution.id, rows: rows.length, edition: d.edition })
    await recordInstitutionAudit(ctx, 'export.programs', { type: 'export', detail: { rows: rows.length } })
    return new NextResponse(csv(PROGRAMS_COLUMNS, rows), { headers: csvContentHeaders(`${slug}-programs-vs-market-${stamp}.csv`) })
  }

  // Admin › Export your data: sign-ups, outreach campaigns, posted jobs, staff and partners (src/lib/higher-ed/org-exports.ts).
  // Whole-organization files, so an admin of one school or department is sent to the organization admin.
  if (isOrgExportKind(kind)) {
    const ctx = await requireWorkspace(slug, 'admin')
    if (ctx.units?.length) return NextResponse.json({ error: 'Ask your organization admin: this is a whole-organization download.' }, { status: 403 })
    const blocked = exportBlock(ctx, kind)
    if (blocked) return blocked
    const rows = await orgExportRows(kind, ctx)
    captureServerEvent(ctx.userId, 'org_export_downloaded', { kind, institutionId: ctx.institution.id, rows: rows.length })
    await recordInstitutionAudit(ctx, `export.${kind.replace(/-/g, '_')}`, { type: 'export', detail: { rows: rows.length } })
    return new NextResponse(csv(ORG_EXPORT_COLUMNS[kind], rows), { headers: csvContentHeaders(`${slug}-${kind}-${stamp}.csv`) })
  }

  // Workforce Hub › Reports: the report on screen as CSV. Counts under 10 are already withheld by the builder, so the file
  // carries the same words the screen shows. Same seat as the screen (Admin; the Reports tab is Admin's board report).
  if (kind === 'edo-report') {
    const ctx = await requireWorkspace(slug, 'admin')
    if (orgKindOf(ctx.institution.orgType) !== 'workforce') return NextResponse.json({ error: 'Reports are for workforce organizations.' }, { status: 404 })
    const blocked = exportBlock(ctx, 'edo-report')
    if (blocked) return blocked
    const r = _request.nextUrl.searchParams.get('r')
    if (!isReportKey(r)) return NextResponse.json({ error: 'Pick a report: activity, board, attraction, grant, campaign, market, employer or movers.' }, { status: 400 })
    const periodParam = _request.nextUrl.searchParams.get('period')
    const previous = periodParam === 'previous' || periodParam === 'quarter-previous'
    // The quarterly CSV for the state report (Monthly activity, Essentials reporting): this quarter so far, or the last one.
    const quarter = r === 'activity' && (periodParam === 'quarter' || periodParam === 'quarter-previous')
    // A Complete report is not exported for an economic development organization without Complete (src/lib/regions/plan-items.ts).
    const instRow = await prisma.institution.findUnique({ where: { id: ctx.institution.id }, select: { enabledFeatures: true } })
    const mode = completeMode({ plan: ctx.institution.plan, isDemo: ctx.institution.isDemo, orgType: ctx.institution.orgType, enabledFeatures: instRow?.enabledFeatures })
    if (mode === 'off' && completeItemForReport(r)) return NextResponse.json({ error: 'This report is part of Complete. Ask us at support@launchyournextchapter.com.' }, { status: 403 })
    const gp = _request.nextUrl.searchParams.get('gp')
    const loaded = quarter ? await loadActivityQuarter(ctx.institution.id, previous) : await loadEdoReport(ctx.institution.id, r, previous, gp && /^[a-z0-9-]{1,20}$/.test(gp) ? gp : null)
    const rows = csvRows(loaded.report, r)
    captureServerEvent(ctx.userId, 'report_exported', { institutionId: ctx.institution.id, report: r, previous, quarter, rows: rows.length })
    if (r === 'grant' || r === 'movers') captureServerEvent(ctx.userId, 'grant_outcomes_exported', { institutionId: ctx.institution.id, report: r, previous, rows: rows.length })
    await recordInstitutionAudit(ctx, 'export.report', { type: 'export', detail: { report: r, rows: rows.length } })
    const body = rows.length ? rowsToCsv(rows.map((x) => Object.fromEntries(Object.entries(x).map(([k, v]) => [k, safe(v)])))) : 'period'
    return new NextResponse(body, { headers: csvContentHeaders(`${slug}-${quarter ? 'quarterly-state' : r}-report-${stamp}.csv`) })
  }

  // Grant outcomes: the move and hire levels (counts only, each under the privacy rule, never a name), this half year and since
  // check-ins started, for the state grant file.
  if (kind === 'grant-outcomes') {
    const ctx = await requireWorkspace(slug, 'admin')
    if (orgKindOf(ctx.institution.orgType) !== 'workforce') return NextResponse.json({ error: 'Grant outcomes are for workforce organizations.' }, { status: 404 })
    const blocked = exportBlock(ctx, 'grant-outcomes')
    if (blocked) return blocked
    const inst = await prisma.institution.findUniqueOrThrow({ where: { id: ctx.institution.id }, select: { enabledFeatures: true } })
    if (completeMode({ plan: ctx.institution.plan, isDemo: ctx.institution.isDemo, orgType: ctx.institution.orgType, enabledFeatures: inst.enabledFeatures }) === 'off' && completeItemForReport('movers')) {
      return NextResponse.json({ error: 'Confirmed moves are part of Complete. Ask us at support@launchyournextchapter.com.' }, { status: 403 })
    }
    const settings = moveSettingsFrom(inst.enabledFeatures, ctx.institution.orgType)
    const half = halfPeriod(new Date())
    const [cur, all] = await Promise.all([loadMoveCounts(ctx.institution.id, settings, half), loadMoveCounts(ctx.institution.id, settings)])
    const rows = [...moveCsvRows(moveSection(cur.counts, settings.recruited), half.label), ...moveCsvRows(moveSection(all.counts, settings.recruited), 'Since check-ins started')]
    captureServerEvent(ctx.userId, 'grant_outcomes_exported', { institutionId: ctx.institution.id, rule: settings.recruited, rows: rows.length, available: cur.available })
    await recordInstitutionAudit(ctx, 'export.grant_outcomes', { type: 'export', detail: { rows: rows.length } })
    return new NextResponse(rowsToCsv(rows.map((x) => Object.fromEntries(Object.entries(x).map(([k, v]) => [k, safe(v)])))), { headers: csvContentHeaders(`${slug}-grant-outcomes-${stamp}.csv`) })
  }

  // The state grant report for one of the grant's periods as a draft PDF (?gp=<period key>; the next report due by default), for the
  // grant Home's "Download the draft (PDF)" and Reports. The same held read and the same words as the screen and the CSV: counts
  // only, none under 10, no names. A demo's file carries its sample figures, marked as such.
  if (kind === 'grant-report') {
    const ctx = await requireWorkspace(slug, 'admin')
    if (orgKindOf(ctx.institution.orgType) !== 'workforce') return NextResponse.json({ error: 'The state grant report is for workforce organizations.' }, { status: 404 })
    const blocked = exportBlock(ctx, 'grant-report')
    if (blocked) return blocked
    const inst = await prisma.institution.findUniqueOrThrow({ where: { id: ctx.institution.id }, select: { slug: true, orgType: true, enabledFeatures: true } })
    const cfg = grantProgramFor(inst)
    if (!cfg) return NextResponse.json({ error: 'No state grant is set up for your organization. Ask us at support@launchyournextchapter.com.' }, { status: 404 })
    const now = new Date()
    const gp = _request.nextUrl.searchParams.get('gp')
    const period = gp && /^[a-z0-9-]{1,20}$/.test(gp) ? pickGrantPeriod(cfg, gp, now) : nextGrantReport(cfg, now).period
    const program = await loadGrantProgram(ctx.institution, cfg, period, now)
    if (!program) return NextResponse.json({ error: 'The report could not be built just now. Try again in a minute.' }, { status: 503 })
    const pdf = await renderAnnualReportPdf(grantDraftReport(program, ctx.institution.name, now))
    captureServerEvent(ctx.userId, 'grant_report_pdf_downloaded', { institutionId: ctx.institution.id, period: period.key, sample: program.sample, bytes: pdf.length })
    await recordInstitutionAudit(ctx, 'export.grant_report', { type: 'export', detail: { period: period.key } })
    return new NextResponse(new Uint8Array(pdf), { headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="${slug}-state-grant-report-${period.key}-draft.pdf"`, 'Cache-Control': 'no-store' } })
  }

  // The year's report for funders and the state, as a PDF: counts only (people under 10 withheld), no names, a source on every
  // figure. ?year=2026 picks the calendar year (this year so far by default; up to five years back).
  if (kind === 'annual-report') {
    const ctx = await requireWorkspace(slug, 'admin')
    if (orgKindOf(ctx.institution.orgType) !== 'workforce') return NextResponse.json({ error: 'The year’s report is for workforce organizations.' }, { status: 404 })
    const blocked = exportBlock(ctx, 'annual-report')
    if (blocked) return blocked
    const thisYear = new Date().getUTCFullYear()
    const asked = Number(_request.nextUrl.searchParams.get('year') ?? thisYear)
    const back = Number.isInteger(asked) ? Math.min(5, Math.max(0, thisYear - asked)) : 0
    const report = buildAnnualReport(await loadAnnualReportInput(ctx.institution.id, back))
    const pdf = await renderAnnualReportPdf(report)
    const year = report.title.slice(0, 4)
    captureServerEvent(ctx.userId, 'annual_report_downloaded', { institutionId: ctx.institution.id, year: Number(year), back, sections: report.sections.length, bytes: pdf.length })
    await recordInstitutionAudit(ctx, 'export.annual_report', { type: 'export', detail: { year: Number(year) } })
    return new NextResponse(new Uint8Array(pdf), { headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="${slug}-report-${year}.pdf"`, 'Cache-Control': 'no-store' } })
  }

  // Reports › Partner benefits: a region partner's monthly jobs report under its name, as a PDF. A partner on the Complete package
  // downloads the stored edition (?month=YYYY-MM); a demo organization gets a preview built from today's figures, never stored.
  if (kind === 'partner-report') {
    const ctx = await requireWorkspace(slug, 'admin')
    if (orgKindOf(ctx.institution.orgType) !== 'workforce') return NextResponse.json({ error: 'The jobs report is for economic development organizations.' }, { status: 404 })
    const org = await prisma.institution.findUniqueOrThrow({ where: { id: ctx.institution.id }, select: { id: true, slug: true, name: true, plan: true, isDemo: true, orgType: true, logoUrl: true, enabledFeatures: true } })
    const on = partnerBenefitsOn(org)
    const preview = !on && partnerBenefitsPreview(org)
    if (!on && !preview) return NextResponse.json({ error: `The monthly jobs report is part of the Complete package. Ask us to switch it on at ${PLAN_CONTACT_EMAIL}.` }, { status: 402 })
    const region = regionForOrg(org.enabledFeatures)
    if (!region) return NextResponse.json({ error: 'Set your region first: the report covers your region board’s counties.' }, { status: 404 })
    const asked = _request.nextUrl.searchParams.get('month')
    const month = isEditionMonth(asked) ? asked : editionMonth(new Date())
    const report = on ? await loadPartnerReport(org.id, month) : await buildReportFor({ ...org, orgType: String(org.orgType) }, region, month)
    if (!report) return NextResponse.json({ error: 'That month’s report is not ready yet. Each one is built in the first days of the next month.' }, { status: 404 })
    const pdf = await renderPartnerReportPdf(report)
    captureServerEvent(ctx.userId, 'partner_report_downloaded', { institutionId: org.id, month, preview, bytes: pdf.length })
    if (!ctx.readOnly) await recordInstitutionAudit(ctx, 'export.partner_report', { type: 'export', detail: { month } })
    return new NextResponse(new Uint8Array(pdf), { headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="${slug}-jobs-report-${month}${preview ? '-preview' : ''}.pdf"`, 'Cache-Control': 'no-store' } })
  }

  return NextResponse.json({ error: 'Unknown export' }, { status: 404 })
}
