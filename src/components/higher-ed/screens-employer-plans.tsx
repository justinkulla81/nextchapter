// Employer hiring plans in the organization portal (src/lib/employer/hiring-plans.ts):
//   Employer view › Your plan      the member company's plan, its prices (member rate applied) and "Ask for" the next plan
//   Employer view › Applicants     the light applicant tracker (Hiring, Enterprise), with the hiring report and export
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
import { FEATURE_LABELS, hiringPlan, lowerFirst, planAllows, planFor } from '@/lib/employer/hiring-plans'
import { defaultPlanRow, filledCounts, orgPlanSettings, planOf, planRows, sponsorships } from '@/lib/employer/hiring-plan-server'
import { trackerData } from '@/lib/employer/applicant-tracker-server'
import { stageCounts } from '@/lib/employer/applicant-tracker-rules'
import { flagDigestChoice } from '@/lib/get-noticed/server'
import { flagDigestOn } from '@/lib/get-noticed/rules'
import { listWebhooks } from '@/lib/warn/webhooks'
import { displayUrl, MAX_SUBSCRIPTIONS_PER_ORG } from '@/lib/warn/webhook-rules'
import type { WebhookRow } from '@/components/warn/WarnWebhooksPanel'
import { GetNoticedPanel } from '@/components/employer-plans/GetNoticedPanel'
import { createEmployerWebhookAction, deleteEmployerWebhookAction, setEmployerWebhookActiveAction, testEmployerWebhookAction } from '@/app/i/[slug]/(portal)/get-noticed-actions'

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
        {plan.plan === 'FREE' ? ' Hiring adds an applicant tracker for each job, featured jobs, talent search, pay data and a hiring report. Outplacement and Learning and development are plans of their own; Enterprise has all three.' : ''}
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
      <EmployerSideLinks plan={plan.plan} />
    </div>
  )
}

/**
 * Outplacement and Learning and development run on NextChapter's employer side (src/lib/employer/sections.ts), not in the
 * organization's portal. A company whose plan has them gets their sign-in there once NextChapter sets them up: outplacement seats
 * go on an outplacement contract (src/lib/admin/outplacement-contracts.ts), which invites the company's first administrator.
 */
function EmployerSideLinks({ plan }: { plan: Parameters<typeof planAllows>[0] }) {
  const links = [
    planAllows(plan, 'outplacement_seats') && { label: 'Outplacement', what: 'seats, the roster, the outcomes scorecard and the compliance pack', href: `${mainOrigin()}/employer/login` },
    planAllows(plan, 'ai_skills_training') && { label: 'Learning and development', what: 'AI skills training, the skills gap, promotion preparation and internal roles', href: `${mainOrigin()}/employer/login?next=/employer/learning` },
  ].filter((x): x is { label: string; what: string; href: string } => !!x)
  if (!links.length) return null
  return (
    <section aria-labelledby="employer-side" className="max-w-2xl space-y-2 rounded-lg bg-muted/40 p-4">
      <h2 id="employer-side" className="text-sm font-semibold">
        Where to use the rest of your plan
      </h2>
      <ul className="space-y-1.5 text-sm">
        {links.map((l) => (
          <li key={l.label}>
            <a href={l.href} className="font-medium text-primary hover:underline">
              {l.label}
            </a>
            <span className="text-muted-foreground">: {l.what}. NextChapter sends your sign-in when it is set up.</span>
          </li>
        ))}
      </ul>
    </section>
  )
}

export async function CompanyApplicants({ ctx, base }: Props & { base?: string }) {
  const c = await memberCompanyFor(ctx)
  if (!c) return <NotConnected ctx={ctx} />
  const plan = await planOf(c.id, ctx.institution.isDemo)
  if (!planAllows(plan.plan, 'applicant_tracker')) {
    const need = hiringPlan(planFor('applicant_tracker'))
    const locked = (
      <section aria-labelledby="tracker-locked" className="max-w-2xl space-y-3 rounded-lg border border-border bg-card p-6">
        <Lock className="size-5 text-muted-foreground" aria-hidden="true" />
        <h2 id="tracker-locked" className="text-lg font-semibold">
          The applicant tracker is part of {need.label}
        </h2>
        <p className="text-sm text-muted-foreground">
          On Free you see views and applications for each job. {need.label} adds: {need.adds.map((f) => lowerFirst(FEATURE_LABELS[f])).join('; ')}.
        </p>
        <Link href={`${base ?? `${orgBasePath(ctx.institution.slug, ctx.institution.orgType)}/employer`}/plan`} className="inline-flex h-10 items-center rounded-md bg-primary px-6 text-sm font-medium text-primary-foreground">
          See plans
        </Link>
      </section>
    )
    // Free: no tracker, but the company can still choose to hear about people from the board (in its Tuesday email and webhook).
    return (
      <div className="space-y-6">
        {locked}
        {await GetNoticedSettings({ ctx, memberCompanyId: c.id, plan: plan.plan })}
      </div>
    )
  }
  const employerProfileId = await employerProfileFor(ctx)
  if (!employerProfileId) return <EmptyState icon={Building2} title="Your hiring login isn’t connected yet" description={`Accept ${ctx.institution.name}’s invite to post jobs; applicants to them appear here.`} />
  const [d, noticed] = await Promise.all([
    trackerData({ institutionId: ctx.institution.id, employerProfileId, isDemo: ctx.institution.isDemo, flagged: { memberCompanyId: c.id, slug: ctx.institution.slug, orgType: ctx.institution.orgType } }),
    GetNoticedSettings({ ctx, memberCompanyId: c.id, plan: plan.plan }),
  ])
  if (!d.jobs.length) {
    return (
      <div className="space-y-6">
        <EmptyState icon={Building2} title="No jobs yet" description="Post a job under Jobs you post. Its applicants appear here, each with a stage and your notes." />
        {noticed}
      </div>
    )
  }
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
      {noticed}
    </div>
  )
}

/**
 * Get noticed (src/lib/get-noticed/), under the tracker: "Tell me when someone from the board applies" (on by default for Hiring
 * and up) and the company's own webhook for those people, for its ATS or Zapier. Collapsed: set once, rarely changed.
 */
async function GetNoticedSettings({ ctx, memberCompanyId, plan }: Props & { memberCompanyId: string; plan: Parameters<typeof flagDigestOn>[0] }) {
  const [choice, hooks] = await Promise.all([flagDigestChoice(memberCompanyId), listWebhooks(ctx.institution.id, memberCompanyId).catch(() => null)])
  const rows: WebhookRow[] = (hooks ?? []).map((w) => ({
    id: w.id, url: displayUrl(w.url), region: '', events: w.events, active: w.active, createdAt: w.createdAt.toISOString(),
    deliveries: w.deliveries.map((x) => ({ ...x, createdAt: x.createdAt.toISOString(), nextAttemptAt: x.nextAttemptAt?.toISOString() ?? null })),
  }))
  const slug = ctx.institution.slug
  return (
    <GetNoticedPanel
      slug={slug}
      orgName={orgName(ctx)}
      on={flagDigestOn(plan, choice)}
      planDefault={flagDigestOn(plan, null)}
      readOnly={ctx.readOnly}
      webhooks={hooks === null ? null : rows}
      max={MAX_SUBSCRIPTIONS_PER_ORG}
      actions={{
        create: createEmployerWebhookAction.bind(null, slug),
        test: testEmployerWebhookAction.bind(null, slug),
        setActive: setEmployerWebhookActiveAction.bind(null, slug),
        remove: deleteEmployerWebhookAction.bind(null, slug),
      }}
    />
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
        <StatTile label="On a paid plan" value={paying} />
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
