'use server'

// Release 4 (HE-09, HE-11, HE-13): mentors, employers and intro requests.

import { revalidatePath } from 'next/cache'
import type { InstitutionEmployerPackageTier } from '@prisma/client'
import { captureServerEvent } from '@/lib/posthog/server'
import { requireWorkspace, employerRoleError, requireEmployerRole } from '@/lib/higher-ed/access'
import { inviteMentors } from '@/lib/higher-ed/mentor-network'
import { sendStudentInvites } from '@/lib/higher-ed/students'
import { ORG_PENDING } from '@/lib/workforce/employer-jobs'
import { isExchangeMember } from '@/lib/workforce/talent-exchange'
import { memberCompanyFor } from '@/lib/workforce/company-portal'
import { hiringPlan, planAllows, planFor } from '@/lib/employer/hiring-plans'
import { planOf } from '@/lib/employer/hiring-plan-server'
import { prisma } from '@/lib/prisma'
import { orgKindOf } from '@/lib/higher-ed/workspaces'
import { cityState } from '@/lib/workforce/local'
import { linkPostingToCompany } from '@/lib/companies/posting-company'
import { publicBlocked } from '@/lib/workforce/public-org-jobs'
import { findSamePublicJob, screenPosting } from '@/lib/workforce/public-org-jobs-server'
import { employerProfileFor, postEmployerRole, requestIntro, respondToIntro, setEmployerPackage, setEmployerStatus } from '@/lib/higher-ed/employers'

type Result = { error?: string; message?: string; ok?: boolean }

async function member(slug: string) {
  const ctx = await requireWorkspace(slug, 'candidate', { write: true })
  return ctx.memberId ? { ctx, memberId: ctx.memberId } : null
}
const PREVIEW = 'You’re previewing as an alum; there’s no member record to act as.'

// ── Members ────────────────────────────────────────────────────────────────

export async function answerIntro(slug: string, requestId: string, accept: boolean): Promise<Result> {
  const m = await member(slug)
  if (!m) return { error: PREVIEW }
  const ok = await respondToIntro(m.memberId, requestId, accept)
  captureServerEvent(m.ctx.userId, 'he_intro_answered', { institutionId: m.ctx.institution.id, requestId, accept })
  // A yes from someone in the talent exchange (laid off by a member company, sharing with member companies).
  if (ok && accept && m.ctx.institution.orgType !== 'COLLEGE' && (await isExchangeMember(m.memberId))) {
    captureServerEvent(m.ctx.userId, 'talent_exchange_interest_accepted', { institutionId: m.ctx.institution.id, memberId: m.memberId, requestId })
  }
  revalidatePath(`/i/${slug}/candidate`)
  return ok ? { ok: true, message: accept ? (m.ctx.institution.orgType !== 'COLLEGE' ? 'Accepted. They see your email, and who to contact there is on your Home page.' : 'Accepted. They’ll see your email and reach out.') : 'Declined. They won’t ask again.' } : { error: 'Already answered.' }
}

// ── Alumni Relations ───────────────────────────────────────────────────────

export async function sendMentorInvites(slug: string): Promise<Result> {
  const ctx = await requireWorkspace(slug, 'alumni', { write: true })
  if (!ctx.tokens.has('ALUMNI_RELATIONS') && !ctx.tokens.has('INSTITUTION_ADMIN')) return { error: 'Only Alumni Relations or a college admin can invite mentors.' }
  const r = await inviteMentors({ institutionId: ctx.institution.id, createdBy: ctx.email ?? ctx.userId })
  captureServerEvent(ctx.userId, 'he_mentor_invites_sent', { institutionId: ctx.institution.id, sent: r.sent, demo: r.demo })
  revalidatePath(`/i/${slug}`, 'layout')
  return { message: `${r.sent} mentor invitations ${r.demo ? 'recorded in the demo outbox (no email sent)' : 'sent'}.` }
}

// ── Career Services › Employers ────────────────────────────────────────────

async function career(slug: string) {
  const ctx = await requireWorkspace(slug, 'career', { write: true })
  return ['CAREER_SERVICES', 'EMPLOYER_RELATIONS', 'INSTITUTION_ADMIN'].some((r) => ctx.tokens.has(r as 'CAREER_SERVICES')) ? ctx : null
}

export async function decideEmployer(slug: string, id: string, status: 'APPROVED' | 'REJECTED'): Promise<Result> {
  const ctx = await career(slug)
  if (!ctx) return { error: 'Only Career Services or Employer Relations can approve employers.' }
  const r = await setEmployerStatus(ctx.institution.id, id, status, ctx.userId)
  captureServerEvent(ctx.userId, 'he_employer_decided', { institutionId: ctx.institution.id, institutionEmployerId: id, status })
  revalidatePath(`/i/${slug}`, 'layout')
  return r.count ? { ok: true } : { error: 'That employer is gone. Reload the page.' }
}

export async function saveEmployerPackage(slug: string, id: string, tier: InstitutionEmployerPackageTier, featuredUntil: string | null): Promise<Result> {
  const ctx = await career(slug)
  if (!ctx) return { error: 'Only Career Services or Employer Relations can change packages.' }
  const until = featuredUntil ? new Date(`${featuredUntil}T23:59:59Z`) : null
  if (tier === 'FEATURED' && (!until || Number.isNaN(until.getTime()) || until < new Date())) return { error: 'Pick a future date for the feature to end.' }
  await setEmployerPackage(ctx.institution.id, id, tier, until)
  captureServerEvent(ctx.userId, 'he_employer_package_set', { institutionId: ctx.institution.id, institutionEmployerId: id, tier })
  revalidatePath(`/i/${slug}`, 'layout')
  return { ok: true, message: 'Saved.' }
}

// ── Employer ───────────────────────────────────────────────────────────────

export async function postRoleForCollege(slug: string, _prev: Result | undefined, formData: FormData): Promise<Result> {
  const ctx = await requireEmployerRole(slug, 'hiring')
  if (!ctx) return { error: employerRoleError('hiring') }
  const employerProfileId = await employerProfileFor(ctx)
  if (!employerProfileId) return { error: 'Your company isn’t approved at this college.' }
  const get = (k: string) => String(formData.get(k) ?? '').trim()
  const title = get('title')
  const url = get('url')
  if (!title) return { error: 'Job title is required.' }
  try {
    const u = new URL(url)
    if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new Error('protocol')
  } catch {
    return { error: 'A real link to the posting is required.' }
  }
  const location = get('location').slice(0, 160) || null
  const description = get('description').slice(0, 20000) || null
  // A workforce organization's employer can send the job to the public board too (src/lib/workforce/public-org-jobs.ts).
  const wantsPublic = formData.get('public') === 'on' && orgKindOf(ctx.institution.orgType) === 'workforce'
  let publicBoard: { city: string | null; state: string } | undefined
  const companyName = (await prisma.employerProfile.findUnique({ where: { id: employerProfileId }, select: { companyName: true } }))?.companyName ?? ''
  if (wantsPublic) {
    const place = cityState(location)
    if (!place) return { error: 'Add the city and state, like Louisville, KY, so the job shows on its city’s page.' }
    const blocked = publicBlocked({ title, description, state: place.state, employmentType: null })
    if (blocked) return { error: blocked }
    publicBoard = { city: place.city, state: place.state }
    const companyId = companyName ? await linkPostingToCompany(companyName) : null
    const same = await findSamePublicJob({ companyId, companyName, title, city: place.city }).catch(() => null)
    if (same) {
      captureServerEvent(ctx.userId, 'he_employer_role_duplicate_linked', { institutionId: ctx.institution.id, employerProfileId, existingPostingId: same.id })
      return { ok: true, message: `${title} is already on the public board from your career site, so there is nothing to add. ${ctx.institution.name} can feature it.` }
    }
  }
  const p = await postEmployerRole({ institutionId: ctx.institution.id, employerProfileId, title, url, location, description, publicBoard })
  const scam = screenPosting(ctx.userId, p.id, { title, companyName, url, contactEmail: null, description, salaryMax: null }, 'institution_employer')
  captureServerEvent(ctx.userId, 'he_employer_role_posted', { institutionId: ctx.institution.id, employerProfileId, postingId: p.id, isPublic: !!publicBoard, scamLevel: scam, skippedOrgReview: p.skippedOrgReview })
  revalidatePath(`/i/${slug}/employer/page`)
  if (p.status === ORG_PENDING) return { ok: true, message: publicBoard ? `Posted. ${ctx.institution.name} reviews it first, then NextChapter. After that it is on the public board, marked “Posted through ${ctx.institution.name}”.` : `Posted. ${ctx.institution.name} reviews it first, then NextChapter. After that, people in their group see it.` }
  if (p.skippedOrgReview) return { ok: true, message: publicBoard ? `Posted. As a ${ctx.institution.name} member, it skips their review. Once NextChapter checks it, it is on the public board, marked “Posted through ${ctx.institution.name}”.` : `Posted. As a ${ctx.institution.name} member, it skips their review. Once NextChapter checks it, people in their group see it.` }
  return { ok: true, message: `Posted. Once NextChapter reviews it, only ${ctx.institution.name} alumni will see it.` }
}

export async function askForIntro(slug: string, memberId: string, note: string): Promise<Result> {
  const ctx = await requireEmployerRole(slug, 'hiring')
  if (!ctx) return { error: employerRoleError('hiring') }
  const employerProfileId = await employerProfileFor(ctx)
  if (!employerProfileId) return { error: 'Your company isn’t approved at this college.' }
  // A workforce organization's member employer asks by name only on Hiring and up (owner decision 2026-12-21, planAllows).
  if (ctx.institution.orgType !== 'COLLEGE') {
    const company = await memberCompanyFor(ctx)
    const plan = company ? await planOf(company.id, ctx.institution.isDemo) : null
    if (!plan || !planAllows(plan.plan, 'shared_people')) return { error: `Asking people by name is part of ${hiringPlan(planFor('shared_people')).label}. Ask for it under Your plan.` }
  }
  const r = await requestIntro({ institutionId: ctx.institution.id, employerProfileId, memberId, requestedBy: ctx.userId, note: note.trim() })
  if ('error' in r) return { error: r.error }
  captureServerEvent(ctx.userId, 'he_intro_requested', { institutionId: ctx.institution.id, employerProfileId, requestId: r.id })
  revalidatePath(`/i/${slug}/employer`)
  return { ok: true, message: 'Requested. They’ll decide; you’ll see their email here if they accept.' }
}

// ── Career Services › Student tools ────────────────────────────────────────

export async function inviteStudents(slug: string): Promise<Result> {
  const ctx = await requireWorkspace(slug, 'career', { write: true })
  if (!ctx.tokens.has('CAREER_SERVICES') && !ctx.tokens.has('INSTITUTION_ADMIN')) return { error: 'Only Career Services or a college admin can invite students.' }
  const r = await sendStudentInvites({ institutionId: ctx.institution.id, createdBy: ctx.email ?? ctx.userId })
  captureServerEvent(ctx.userId, 'he_student_invites_sent', { institutionId: ctx.institution.id, sent: r.sent, demo: r.demo })
  revalidatePath(`/i/${slug}`, 'layout')
  return { message: `${r.sent} invitations ${r.demo ? 'recorded in the demo outbox (no email sent)' : 'sent'}.` }
}
