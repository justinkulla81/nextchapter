// Employer hiring plans in the organization portal (src/lib/employer/hiring-plans.ts):
//   Employer view › Your plan      the member company's plan, its prices (member rate applied) and "Ask for" the next plan
//   Employer view › Applicants     the light applicant tracker (Hiring and up), with the hiring report and export
//   Talent Hub › Employer plans    the organization's admin sets plans, members, sponsorships, the member rate and the directory

import { Building2, Lock } from 'lucide-react'
import Link from 'next/link'
import type { WorkspaceContext } from '@/lib/higher-ed/access'
import { employerProfileFor } from '@/lib/higher-ed/employers'
import { memberCompanyFor } from '@/lib/workforce/company-portal'
import { prisma } from '@/lib/prisma'
import { mainOrigin } from '@/lib/org-hosts'
import { orgBasePath } from '@/lib/higher-ed/workspaces'
import { EmptyState } from '@/components/ui/empty-state'
import { StatTile } from './StatTile'
import { PlanChooser } from '@/components/employer-plans/PlanChooser'
import { ApplicantTracker } from '@/components/employer-plans/ApplicantTracker'
import { OrgEmployerPlans, type OrgPlanCompany } from '@/components/employer-plans/OrgEmployerPlans'
import { FEATURE_LABELS, hiringPlan, planAllows, planFor } from '@/lib/employer/hiring-plans'
import { defaultPlanRow, filledCounts, orgPlanSettings, planOf, planRows, sponsorships } from '@/lib/employer/hiring-plan-server'
import { trackerData } from '@/lib/employer/applicant-tracker-server'
import { stageCounts } from '@/lib/employer/applicant-tracker-rules'

type Props = { ctx: WorkspaceContext }

function NotConnected({ ctx }: Props) {
  return <EmptyState icon={Building2} title="Not connected to a company" description={`Ask ${ctx.institution.name} to invite your company to its portal.`} />
}

const orgName = (ctx: WorkspaceContext) => ctx.institution.programBrandName ?? ctx.institution.name

export async function CompanyPlan({ ctx }: Props) {
  const c = await memberCompanyFor(ctx)
  if (!c) return <NotConnected ctx={ctx} />
  const [plan, settings] = await Promise.all([planOf(c.id, ctx.institution.isDemo), orgPlanSettings(ctx.institution.id)])
  return (
    <div className="space-y-4">
      <p className="max-w-2xl text-sm text-muted-foreground">
        {c.name} is on <span className="font-medium text-foreground">{hiringPlan(plan.plan).label}</span> with {orgName(ctx)}.
        {plan.plan === 'FREE' ? ' Hiring adds an applicant tracker for each job, featured jobs, talent search and a hiring report.' : ''}
      </p>
      <PlanChooser
        slug={ctx.institution.slug}
        orgName={orgName(ctx)}
        plan={plan.plan}
        billing={plan.billing}
        requested={plan.requestedPlan && plan.requestedAt ? { plan: plan.requestedPlan, at: plan.requestedAt.toISOString() } : null}
        member={plan.chamberMember}
        discountPct={settings.memberDiscountPct}
        readOnly={ctx.readOnly}
      />
    </div>
  )
}

export async function CompanyApplicants({ ctx, base }: Props & { base?: string }) {
  const c = await memberCompanyFor(ctx)
  if (!c) return <NotConnected ctx={ctx} />
  const plan = await planOf(c.id, ctx.institution.isDemo)
  if (!planAllows(plan.plan, 'applicant_tracker')) {
    const need = hiringPlan(planFor('applicant_tracker'))
    return (
      <section aria-labelledby="tracker-locked" className="max-w-2xl space-y-3 rounded-lg border border-border bg-card p-6">
        <Lock className="size-5 text-muted-foreground" aria-hidden="true" />
        <h2 id="tracker-locked" className="text-lg font-semibold">
          The applicant tracker is part of {need.label}
        </h2>
        <p className="text-sm text-muted-foreground">
          On Free you see views and applications for each job. {need.label} adds: {need.adds.map((f) => FEATURE_LABELS[f].toLowerCase()).join('; ')}.
        </p>
        <Link href={`${base ?? `${orgBasePath(ctx.institution.slug, ctx.institution.orgType)}/employer`}/plan`} className="inline-flex h-10 items-center rounded-md bg-primary px-6 text-sm font-medium text-primary-foreground">
          See plans
        </Link>
      </section>
    )
  }
  const employerProfileId = await employerProfileFor(ctx)
  if (!employerProfileId) return <EmptyState icon={Building2} title="Your hiring login isn’t connected yet" description={`Accept ${ctx.institution.name}’s invite to post jobs; applicants to them appear here.`} />
  const d = await trackerData({ institutionId: ctx.institution.id, employerProfileId, isDemo: ctx.institution.isDemo })
  if (!d.jobs.length) return <EmptyState icon={Building2} title="No jobs yet" description="Post a job under Jobs you post. Its applicants appear here, each with a stage and your notes." />
  const counts = stageCounts(d.applicants)
  const hired = counts.find((s) => s.key === 'HIRED')!.count
  return (
    <div className="space-y-6">
      <section aria-label="Hiring report" className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatTile label="Open jobs" value={d.jobs.length} />
        <StatTile label="Applicants" value={d.applicants.length} />
        <StatTile label="Interviewing" value={counts.find((s) => s.key === 'INTERVIEW')!.count} />
        <StatTile label="Filled through the board" value={hired} note={`Hires you marked, counted for ${orgName(ctx)}`} />
      </section>
      <ApplicantTracker
        slug={ctx.institution.slug}
        companyName={c.name}
        jobs={d.jobs.map((j) => ({ id: j.id, title: j.title, location: j.location }))}
        applicants={d.applicants.map((a) => ({ ...a, appliedAt: a.appliedAt.toISOString() }))}
        readOnly={ctx.readOnly}
        sample={d.sample}
        notOn={d.notOn}
        exportHref={`/i/${ctx.institution.slug}/applicants-export`}
      />
    </div>
  )
}

export async function HubEmployerPlans({ ctx }: Props) {
  const id = ctx.institution.id
  const [companies, plans, settings, featured, filled] = await Promise.all([
    prisma.memberCompany.findMany({ where: { institutionId: id }, orderBy: { name: 'asc' }, take: 1000, select: { id: true, name: true, industry: true, employerProfileId: true } }),
    planRows(id),
    orgPlanSettings(id),
    sponsorships(id),
    filledCounts(id),
  ])
  const isAdmin = ctx.isNcAdmin || ctx.tokens.has('INSTITUTION_ADMIN')
  const canEdit = !ctx.readOnly && isAdmin
  const rows: OrgPlanCompany[] = companies.map((c) => {
    const p = plans.get(c.id) ?? defaultPlanRow(c.id, ctx.institution.isDemo)
    const until = c.employerProfileId ? featured.get(c.employerProfileId) : undefined
    return {
      id: c.id,
      name: c.name,
      industry: c.industry,
      connected: !!c.employerProfileId,
      plan: p.plan,
      billing: p.billing,
      member: p.chamberMember,
      sponsoredUntil: until ? until.toISOString() : null,
      requested: p.requestedPlan && p.requestedAt ? { plan: p.requestedPlan, billing: p.requestedBilling ?? 'MONTH', at: p.requestedAt.toISOString() } : null,
      filled: filled.byCompany.get(c.id) ?? 0,
    }
  })
  const paying = rows.filter((r) => r.plan !== 'FREE').length
  return (
    <div className="space-y-6">
      <section aria-label="Employer plans at a glance" className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatTile label="Member companies" value={rows.length} />
        <StatTile label="On Hiring or Hiring Pro" value={paying} />
        <StatTile label="Sponsors" value={rows.filter((r) => r.sponsoredUntil).length} />
        <StatTile label="Filled through the board" value={filled.total} note="Hires employers marked in their trackers" />
      </section>
      <OrgEmployerPlans
        slug={ctx.institution.slug}
        canEdit={canEdit}
        lockedWhy={ctx.readOnly ? 'Read-only: you can see plans but not change them.' : !isAdmin ? 'Only your organization’s administrator can change plans. Ask them, or NextChapter.' : null}
        discountPct={settings.memberDiscountPct}
        directory={settings.directory}
        directoryUrl={`${mainOrigin()}/i/${ctx.institution.slug}/members`}
        companies={rows}
      />
    </div>
  )
}
