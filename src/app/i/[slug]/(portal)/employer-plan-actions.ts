'use server'

// Employer hiring plans (src/lib/employer/hiring-plans.ts): a member company asks for a plan and works its applicant tracker; the
// organization's admin (or NextChapter staff) sets plans, member status, the member rate, sponsorships and the public directory.

import { revalidatePath } from 'next/cache'
import { captureServerEvent } from '@/lib/posthog/server'
import { employerRoleError, requireEmployerRole, requireWorkspace } from '@/lib/higher-ed/access'
import { employerProfileFor } from '@/lib/higher-ed/employers'
import { memberCompanyFor } from '@/lib/workforce/company-portal'
import { prisma } from '@/lib/prisma'
import { featuresOf, hiringPlan, upgradesFrom, isBilling, isHiringPlan, planAllows, cleanDiscount } from '@/lib/employer/hiring-plans'
import { cleanNote, isApplicantStage, parseAddedApplicant } from '@/lib/employer/applicant-tracker-rules'
import { orgPlanSettings, planOf, requestUpgrade, saveOrgPlanSettings, setChamberMember, setPlan, setSponsorship } from '@/lib/employer/hiring-plan-server'
import { addApplicant, saveApplicant } from '@/lib/employer/applicant-tracker-server'
import { parseSponsorUntil } from '@/lib/workforce/chamber-rules'

export type PlanResult = { ok?: boolean; error?: string; message?: string; id?: string } | undefined

const DEMO_NOTE = 'On a demo nothing is saved.'

/** The member company this login acts for, with its hiring account and plan. */
async function company(slug: string): Promise<{ error: string } | { ctx: Awaited<ReturnType<typeof requireEmployerRole>> & object; c: NonNullable<Awaited<ReturnType<typeof memberCompanyFor>>>; employerProfileId: string | null; plan: Awaited<ReturnType<typeof planOf>> }> {
  const ctx = await requireEmployerRole(slug, 'hiring')
  if (!ctx) return { error: employerRoleError('hiring') }
  const c = await memberCompanyFor(ctx)
  if (!c) return { error: 'Your login isn’t connected to a member company. Ask the organization for an invite.' }
  const employerProfileId = await employerProfileFor(ctx)
  const plan = await planOf(c.id, ctx.institution.isDemo)
  return { ctx, c, employerProfileId, plan }
}

export async function requestPlanUpgrade(slug: string, plan: string, billing: string): Promise<PlanResult> {
  const r = await company(slug)
  if ('error' in r) return { error: r.error }
  if (!isHiringPlan(plan) || plan === 'FREE' || !isBilling(billing)) return { error: 'Pick a paid plan: Hiring, Outplacement, Learning and development or Enterprise.' }
  if (r.plan.plan === plan) return { error: 'You are already on that plan.' }
  if (!upgradesFrom(r.plan.plan).some((u) => u.key === plan)) {
    const covered = featuresOf(plan).every((f) => planAllows(r.plan.plan, f))
    return { error: covered ? `Your plan already includes ${hiringPlan(plan).label}.` : `Moving to ${hiringPlan(plan).label} would end ${hiringPlan(r.plan.plan).label}. To have both, ask for Enterprise.` }
  }
  const settings = await orgPlanSettings(r.ctx.institution.id)
  const out = await requestUpgrade({
    institutionId: r.ctx.institution.id,
    orgName: r.ctx.institution.programBrandName ?? r.ctx.institution.name,
    orgSlug: slug,
    isDemo: r.ctx.institution.isDemo,
    company: { id: r.c.id, name: r.c.name },
    plan,
    billing,
    member: r.plan.chamberMember,
    memberDiscountPct: settings.memberDiscountPct,
    by: r.ctx.email ?? r.ctx.userId,
  })
  if ('error' in out) return { error: out.error }
  captureServerEvent(r.ctx.userId, 'employer_plan_upgrade_requested', { institutionId: r.ctx.institution.id, companyId: r.c.id, from: r.plan.plan, plan, pricing: hiringPlan(plan).pricing, billing, member: r.plan.chamberMember, demo: r.ctx.institution.isDemo })
  revalidatePath(`/i/${slug}`, 'layout')
  return { ok: true, message: out.message }
}

type Company = Exclude<Awaited<ReturnType<typeof company>>, { error: string }>
type Tracker = Company & { scope: { institutionId: string; employerProfileId: string; memberCompanyId: string; by: string } }

async function tracker(slug: string): Promise<Tracker | { error: string }> {
  const r = await company(slug)
  if ('error' in r && r.error) return { error: r.error }
  const ok = r as Company
  if (!ok.employerProfileId) return { error: 'Your company’s hiring login isn’t connected yet. Accept the organization’s invite first.' }
  if (!planAllows(ok.plan.plan, 'applicant_tracker')) return { error: 'The applicant tracker is part of Hiring. Ask for Hiring on Your plan.' }
  return { ...ok, scope: { institutionId: ok.ctx.institution.id, employerProfileId: ok.employerProfileId, memberCompanyId: ok.c.id, by: ok.ctx.email ?? ok.ctx.userId } }
}

export async function saveApplicantAction(slug: string, key: string, stage: string, note: string): Promise<PlanResult> {
  const r = await tracker(slug)
  if ('error' in r) return { error: r.error }
  if (!isApplicantStage(stage)) return { error: 'Pick a stage.' }
  if (key.startsWith('sample:') || r.ctx.institution.isDemo) return { ok: true, message: DEMO_NOTE }
  const out = await saveApplicant(r.scope, key, stage, cleanNote(note))
  if ('error' in out) return { error: out.error }
  captureServerEvent(r.ctx.userId, 'applicant_stage_saved', { institutionId: r.ctx.institution.id, companyId: r.c.id, applicant: key.split(':')[0], stage, hasNote: !!cleanNote(note) })
  revalidatePath(`/i/${slug}`, 'layout')
  return { ok: true, message: out.hired ? 'Saved. Counted as filled through the board.' : 'Saved.' }
}

export async function addApplicantAction(slug: string, _prev: PlanResult, f: FormData): Promise<PlanResult> {
  const r = await tracker(slug)
  if ('error' in r) return { error: r.error }
  const person = parseAddedApplicant({ name: f.get('name'), email: f.get('email') })
  if ('error' in person) return { error: person.error }
  const postingId = String(f.get('postingId') ?? '')
  if (r.ctx.institution.isDemo) return { ok: true, message: DEMO_NOTE }
  const out = await addApplicant(r.scope, postingId, person)
  if ('error' in out) return { error: out.error }
  captureServerEvent(r.ctx.userId, 'applicant_added', { institutionId: r.ctx.institution.id, companyId: r.c.id, jobId: postingId, hasEmail: !!person.email })
  revalidatePath(`/i/${slug}`, 'layout')
  return { ok: true, message: `${person.name} added as New.`, id: out.id }
}

// ── The organization's side (Talent Hub › Employer plans): its admin, or NextChapter staff viewing as it.

async function orgAdmin(slug: string) {
  const ctx = await requireWorkspace(slug, 'hub', { write: true })
  if (!ctx.isNcAdmin && !ctx.tokens.has('INSTITUTION_ADMIN')) return { error: 'Only your organization’s administrator can change employer plans.' }
  return { ctx }
}

async function ownCompany(institutionId: string, memberCompanyId: string) {
  return prisma.memberCompany.findFirst({ where: { id: memberCompanyId, institutionId }, select: { id: true, name: true } })
}

export async function setEmployerPlanAction(slug: string, memberCompanyId: string, plan: string, billing: string): Promise<PlanResult> {
  const r = await orgAdmin(slug)
  if ('error' in r) return { error: r.error }
  if (!isHiringPlan(plan) || !isBilling(billing)) return { error: 'Pick a plan and monthly or yearly.' }
  const c = await ownCompany(r.ctx.institution.id, memberCompanyId)
  if (!c) return { error: 'That company is gone. Reload the page.' }
  const out = await setPlan({ institutionId: r.ctx.institution.id, memberCompanyId, plan, billing, by: r.ctx.email ?? r.ctx.userId })
  if ('error' in out) return { error: out.error }
  captureServerEvent(r.ctx.userId, 'employer_plan_set', { institutionId: r.ctx.institution.id, companyId: memberCompanyId, plan, billing, by: r.ctx.isNcAdmin ? 'nextchapter' : 'org' })
  revalidatePath(`/i/${slug}`, 'layout')
  return { ok: true, message: `${c.name} is on ${hiringPlan(plan).label}.` }
}

export async function setChamberMemberAction(slug: string, memberCompanyId: string, member: boolean): Promise<PlanResult> {
  const r = await orgAdmin(slug)
  if ('error' in r) return { error: r.error }
  const c = await ownCompany(r.ctx.institution.id, memberCompanyId)
  if (!c) return { error: 'That company is gone. Reload the page.' }
  const out = await setChamberMember({ institutionId: r.ctx.institution.id, memberCompanyId, member, by: r.ctx.email ?? r.ctx.userId })
  if ('error' in out) return { error: out.error }
  captureServerEvent(r.ctx.userId, 'employer_member_flag_set', { institutionId: r.ctx.institution.id, companyId: memberCompanyId, member })
  revalidatePath(`/i/${slug}`, 'layout')
  return { ok: true, message: member ? `${c.name} gets the member rate.` : `${c.name} pays the list price and leaves the member directory.` }
}

export async function setSponsorshipAction(slug: string, memberCompanyId: string, until: string): Promise<PlanResult> {
  const r = await orgAdmin(slug)
  if ('error' in r) return { error: r.error }
  const d = parseSponsorUntil(until)
  if (d && 'error' in d) return { error: d.error }
  const out = await setSponsorship({ institutionId: r.ctx.institution.id, memberCompanyId, until: d })
  if ('error' in out) return { error: out.error }
  captureServerEvent(r.ctx.userId, 'employer_sponsorship_set', { institutionId: r.ctx.institution.id, companyId: memberCompanyId, until: d ? d.toISOString().slice(0, 10) : null })
  revalidatePath(`/i/${slug}`, 'layout')
  return { ok: true, message: d ? `Featured through ${d.toISOString().slice(0, 10)}.` : 'Sponsorship ended.' }
}

export async function saveOrgPlanSettingsAction(slug: string, discount: string, directory: boolean): Promise<PlanResult> {
  const r = await orgAdmin(slug)
  if ('error' in r) return { error: r.error }
  const pct = Number(discount)
  if (discount.trim() && (!Number.isFinite(pct) || pct < 0 || pct > 50)) return { error: 'The member discount is a percent from 0 to 50.' }
  const settings = { memberDiscountPct: cleanDiscount(pct), directory }
  await saveOrgPlanSettings(r.ctx.institution.id, settings)
  captureServerEvent(r.ctx.userId, 'employer_plan_settings_saved', { institutionId: r.ctx.institution.id, ...settings })
  revalidatePath(`/i/${slug}`, 'layout')
  return { ok: true, message: 'Saved.' }
}
