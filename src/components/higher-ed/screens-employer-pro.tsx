// Hiring and Hiring Pro tools in a member company's Employer view (src/lib/employer/pro-tools-server.ts), each gated by planAllows:
//   Talent search          (Hiring)      people who share their profile with hiring companies; filter by field, level, place, moving here
//   Colleagues and sites   (Hiring Pro)  invite colleagues with the existing contact invite, and set each one's location
//   Careers page           (Hiring Pro)  logo, colour and intro on the organization's site. The company's own job system link
//                          is free on every plan (owner, 2026-12-21: we read every employer's jobs for free)
//   Pay and new hires      (Hiring Pro)  each role against posted pay, who else is hiring those roles, and incentives for hires who move here
// A demo shows each tool with its own data and a "preview" note; its saves change nothing.

import { Building2, Lock } from 'lucide-react'
import Link from 'next/link'
import type { WorkspaceContext } from '@/lib/higher-ed/access'
import { employerProfileFor } from '@/lib/higher-ed/employers'
import { memberCompanyFor } from '@/lib/workforce/company-portal'
import { prisma } from '@/lib/prisma'
import { heldFeatureOn } from '@/lib/workforce/held-features'
import { mainOrigin } from '@/lib/org-hosts'
import { orgBasePath } from '@/lib/higher-ed/workspaces'
import { EmptyState } from '@/components/ui/empty-state'
import { FEATURE_LABELS, hiringPlan, lowerFirst, planFor, type HiringFeature } from '@/lib/employer/hiring-plans'
import { planOf } from '@/lib/employer/hiring-plan-server'
import { toolAccess, type ToolAccess } from '@/lib/employer/pro-tools-rules'
import { JOB_SYSTEM_LABEL } from '@/lib/employer/career-system'
import { jobSystemState, newHireIncentives, payAndMarket, proSettings } from '@/lib/employer/pro-tools-server'
import { talentPool } from '@/lib/employer/talent-search-server'
import { parseContactRoles } from '@/lib/workforce/contact-roles'
import { TalentSearch } from '@/components/employer-plans/TalentSearch'
import { CareersPageForm, JobSystemForm, TeamManager } from '@/components/employer-plans/ProTools'
import { MarketView } from '@/components/employer-plans/MarketView'

type Props = { ctx: WorkspaceContext }

const orgName = (ctx: WorkspaceContext) => ctx.institution.programBrandName ?? ctx.institution.name
const employerBase = (ctx: WorkspaceContext) => `${orgBasePath(ctx.institution.slug, ctx.institution.orgType)}/employer`

function NotConnected({ ctx }: Props) {
  return <EmptyState icon={Building2} title="Not connected to a company" description={`Ask ${ctx.institution.name} to invite your company to its portal.`} />
}

/** What a company on a plan without the tool sees: what it is, which plan has it, and the way to ask. */
function Locked({ ctx, feature, what }: Props & { feature: HiringFeature; what: string }) {
  const need = hiringPlan(planFor(feature))
  return (
    <section aria-labelledby="tool-locked" className="max-w-2xl space-y-3 rounded-lg border border-border bg-card p-6">
      <Lock className="size-5 text-muted-foreground" aria-hidden="true" />
      <h2 id="tool-locked" className="text-lg font-semibold">
        {FEATURE_LABELS[feature]} is part of {need.label}
      </h2>
      <p className="text-sm text-muted-foreground">{what}</p>
      <p className="text-sm text-muted-foreground">
        {need.label} adds: {need.adds.map((f) => lowerFirst(FEATURE_LABELS[f])).join('; ')}.
      </p>
      <Link href={`${employerBase(ctx)}/plan`} className="inline-flex h-10 items-center rounded-md bg-primary px-6 text-sm font-medium text-primary-foreground">
        See plans
      </Link>
    </section>
  )
}

function PreviewNote({ feature }: { feature: HiringFeature }) {
  return (
    <p role="note" className="rounded-md bg-muted px-3 py-2 text-sm">
      Demo preview of {hiringPlan(planFor(feature)).label}. Nothing you change here is saved.
    </p>
  )
}

async function gate(ctx: WorkspaceContext, feature: HiringFeature) {
  const c = await memberCompanyFor(ctx)
  if (!c) return null
  const plan = await planOf(c.id, ctx.institution.isDemo)
  const access: ToolAccess = toolAccess(plan.plan, feature, ctx.institution.isDemo)
  return { c, access }
}

// ── Talent search (Hiring) ──────────────────────────────────────────────────

export async function CompanyTalent({ ctx }: Props) {
  const g = await gate(ctx, 'talent_search')
  if (!g) return <NotConnected ctx={ctx} />
  if (g.access === 'locked')
    return <Locked ctx={ctx} feature="talent_search" what={`Search the people ${orgName(ctx)} works with who chose to be found by hiring companies, including people planning to move here, by field, level and place.`} />
  const employerProfileId = await employerProfileFor(ctx)
  const people = await talentPool(ctx, employerProfileId)
  return (
    <div className="space-y-4">
      {g.access === 'preview' && <PreviewNote feature="talent_search" />}
      {people.length === 0 ? (
        <EmptyState icon={Building2} title="No one is sharing with hiring companies yet" description={`People ${orgName(ctx)} works with choose whether hiring companies can find them. They appear here as they do.`} />
      ) : (
        <TalentSearch slug={ctx.institution.slug} orgName={orgName(ctx)} people={people} canAsk={!ctx.readOnly && !!employerProfileId} />
      )}
    </div>
  )
}

// ── Colleagues and locations (Hiring Pro) ───────────────────────────────────

export async function CompanyTeam({ ctx }: Props) {
  const g = await gate(ctx, 'multi_location')
  if (!g) return <NotConnected ctx={ctx} />
  if (g.access === 'locked') return <Locked ctx={ctx} feature="multi_location" what="Invite the people who hire at each of your sites, give each one a location, and let them work on the jobs and applicants for it." />
  const [settings, contacts, employerProfileId] = await Promise.all([
    proSettings(g.c.id),
    prisma.memberCompanyContact.findMany({ where: { memberCompanyId: g.c.id }, orderBy: { createdAt: 'asc' }, take: 100, select: { id: true, email: true, roles: true, acceptedAt: true } }),
    employerProfileFor(ctx),
  ])
  return (
    <div className="space-y-4">
      {g.access === 'preview' && <PreviewNote feature="multi_location" />}
      <TeamManager
        slug={ctx.institution.slug}
        companyName={g.c.name}
        locations={settings.locations}
        colleagues={contacts.map((x) => ({ id: x.id, email: x.email, roles: parseContactRoles(x.roles), accepted: !!x.acceptedAt, location: settings.contactLocations[x.id] ?? null }))}
        canManage={!ctx.readOnly && (ctx.tokens.has('EMPLOYER') || ctx.isNcAdmin)}
        hiringConnected={!!employerProfileId}
      />
    </div>
  )
}

// ── Careers page (Hiring Pro) and job system (every plan) ──────────────────

export async function CompanyCareers({ ctx }: Props) {
  const c = await memberCompanyFor(ctx)
  if (!c) return <NotConnected ctx={ctx} />
  const plan = await planOf(c.id, ctx.institution.isDemo)
  const page = toolAccess(plan.plan, 'branded_careers', ctx.institution.isDemo)
  const feed = toolAccess(plan.plan, 'career_site_jobs', ctx.institution.isDemo)
  if (page === 'locked' && feed === 'locked')
    return <Locked ctx={ctx} feature="branded_careers" what={`A careers page in your own colours on ${orgName(ctx)}’s site.`} />
  const [settings, inst] = await Promise.all([proSettings(c.id), prisma.institution.findUnique({ where: { id: ctx.institution.id }, select: { enabledFeatures: true } })])
  const status = await jobSystemState(settings)
  // The careers page is on hold (src/lib/workforce/held-features.ts); the job system link stays.
  const careersOn = heldFeatureOn(inst?.enabledFeatures, 'proCareersPage')
  return (
    <div className="space-y-8">
      {(page === 'preview' || feed === 'preview') && <PreviewNote feature="branded_careers" />}
      {careersOn && <CareersPageForm
        slug={ctx.institution.slug}
        pageUrl={`${mainOrigin()}/i/${ctx.institution.slug}/members/${c.id}`}
        color={settings.brandColor}
        intro={settings.careersIntro}
        published={settings.careersPublished}
        canEdit={!ctx.readOnly}
      />}
      <JobSystemForm slug={ctx.institution.slug} current={{ url: settings.careersUrl, label: settings.jobSystem ? JOB_SYSTEM_LABEL[settings.jobSystem] : null, status }} canEdit={!ctx.readOnly} />
    </div>
  )
}

// ── Pay, who else is hiring, and help for new hires moving here (Hiring Pro) ─

export async function CompanyMarket({ ctx }: Props) {
  const c = await memberCompanyFor(ctx)
  if (!c) return <NotConnected ctx={ctx} />
  const plan = await planOf(c.id, ctx.institution.isDemo)
  const pay = toolAccess(plan.plan, 'pay_data', ctx.institution.isDemo)
  const help = toolAccess(plan.plan, 'relocation_incentives', ctx.institution.isDemo)
  if (pay === 'locked' && help === 'locked')
    return <Locked ctx={ctx} feature="pay_data" what="See what each of your roles pays against posted pay for the same work, which companies are hiring the same roles in your state, and the incentives you can hand a new hire who moves here." />
  const employerProfileId = await employerProfileFor(ctx)
  const [market, incentives] = await Promise.all([
    employerProfileId ? payAndMarket({ institutionId: ctx.institution.id, employerProfileId, companyName: c.name, fallbackState: c.state }) : Promise.resolve({ roles: [], markets: [] }),
    newHireIncentives(ctx.institution.id),
  ])
  return (
    <MarketView
      slug={ctx.institution.slug}
      orgName={orgName(ctx)}
      welcomeUrl={`${mainOrigin()}/i/${ctx.institution.slug}/newcomers`}
      roles={market.roles}
      markets={market.markets}
      incentives={incentives.items}
      preview={pay === 'preview' || help === 'preview' ? <PreviewNote feature="pay_data" /> : null}
    />
  )
}
