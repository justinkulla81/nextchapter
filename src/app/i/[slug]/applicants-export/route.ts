import { NextResponse, type NextRequest } from 'next/server'
import { requireEmployerRole, employerRoleError } from '@/lib/higher-ed/access'
import { employerProfileFor } from '@/lib/higher-ed/employers'
import { memberCompanyFor } from '@/lib/workforce/company-portal'
import { csvContentHeaders, rowsToCsv } from '@/lib/admin/csv-export'
import { captureServerEvent } from '@/lib/posthog/server'
import { planAllows } from '@/lib/employer/hiring-plans'
import { planOf } from '@/lib/employer/hiring-plan-server'
import { trackerData } from '@/lib/employer/applicant-tracker-server'
import { APPLICANT_EXPORT_COLUMNS, stageLabel } from '@/lib/employer/applicant-tracker-rules'

// A member company's applicant tracker as a CSV (Hiring and up): its own jobs and applicants, only what each person sent.
// A spreadsheet treats a cell that starts with = + - @ as a formula, so those are written as text.
const safe = (v: string | null) => (v && /^[=+\-@]/.test(v) ? `'${v}` : (v ?? ''))
const day = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : '')

export async function GET(_request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const ctx = await requireEmployerRole(slug, 'hiring')
  if (!ctx) return NextResponse.json({ error: employerRoleError('hiring') }, { status: 403 })
  const [c, employerProfileId] = await Promise.all([memberCompanyFor(ctx), employerProfileFor(ctx)])
  if (!c || !employerProfileId) return NextResponse.json({ error: 'Your login isn’t connected to a member company.' }, { status: 403 })
  const plan = await planOf(c.id, ctx.institution.isDemo)
  if (!planAllows(plan.plan, 'hiring_report')) return NextResponse.json({ error: 'The export is part of Hiring. Ask for Hiring on Your plan.' }, { status: 402 })
  const d = await trackerData({ institutionId: ctx.institution.id, employerProfileId, isDemo: ctx.institution.isDemo, flagged: { memberCompanyId: c.id, slug, orgType: ctx.institution.orgType } })
  const title = new Map(d.jobs.map((j) => [j.id, j.title]))
  const rows = d.applicants.map((a) => ({
    job: safe(title.get(a.postingId) ?? ''),
    name: safe(a.name),
    email: safe(a.email),
    phone: safe(a.phone),
    location: safe(a.location),
    stage: stageLabel(a.stage),
    applied: day(a.appliedAt),
    hired: day(a.hiredAt),
    source: a.source === 'APPLIED' ? 'Applied on NextChapter' : a.source === 'FLAGGED' ? 'From the board, applied in your system' : 'Added by you',
    note: safe(a.note),
  }))
  captureServerEvent(ctx.userId, 'applicants_exported', { institutionId: ctx.institution.id, companyId: c.id, rows: rows.length, sample: d.sample })
  const body = rows.length ? rowsToCsv(rows) : APPLICANT_EXPORT_COLUMNS.join(',')
  return new NextResponse(body, { headers: csvContentHeaders(`applicants-${new Date().toISOString().slice(0, 10)}.csv`) })
}
