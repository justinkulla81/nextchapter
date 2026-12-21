'use server'

// A member company's public profile (shown on its employer page): saved by the company itself (Your company › Overview, hiring
// role) or by its organization (Talent Hub › Member companies).

import { revalidatePath } from 'next/cache'
import { prisma } from '@/lib/prisma'
import { captureServerEvent } from '@/lib/posthog/server'
import { employerRoleError, requireEmployerRole, requireWorkspace } from '@/lib/higher-ed/access'
import { memberCompanyFor } from '@/lib/workforce/company-portal'
import { readProfileInput } from '@/lib/workforce/member-profile-rules'
import { saveMemberProfile } from '@/lib/workforce/member-profile'
import { fileJobSourceLink, type JobSourceResult } from '@/lib/employer/job-source-ask-server'

export type ProfileFormState = { ok?: boolean; error?: string; message?: string } | undefined

async function memberFor(slug: string, as: 'company' | 'org', memberCompanyId: string) {
  if (as === 'company') {
    const ctx = await requireEmployerRole(slug, 'hiring')
    if (!ctx) return { error: employerRoleError('hiring') }
    if (ctx.readOnly) return { error: 'This is a read-only view. Sign in as the company to edit its profile.' }
    const c = await memberCompanyFor(ctx)
    if (!c) return { error: 'Your login isn’t connected to a member company. Ask the organization for an invite.' }
    return { ctx, member: { id: c.id, name: c.name, institutionId: ctx.institution.id } }
  }
  const ctx = await requireWorkspace(slug, 'hub', { write: true })
  const m = await prisma.memberCompany.findFirst({ where: { id: memberCompanyId, institutionId: ctx.institution.id }, select: { id: true, name: true, institutionId: true } })
  if (!m) return { error: 'That company is gone. Reload the page.' }
  return { ctx, member: m }
}

export async function saveMemberProfileAction(slug: string, as: 'company' | 'org', memberCompanyId: string, _prev: ProfileFormState, f: FormData): Promise<ProfileFormState> {
  const who = await memberFor(slug, as, memberCompanyId)
  if ('error' in who) return { error: who.error }
  const input = readProfileInput(f)
  if (!input.ok) return { error: input.error }
  const r = await saveMemberProfile(who.member, input.value, who.ctx.email ?? who.ctx.userId)
  if (!r.ok) return { error: r.error }
  captureServerEvent(who.ctx.userId, 'employer_profile_edited', {
    orgId: who.ctx.institution.id,
    memberCompanyId: who.member.id,
    editedBy: as,
    published: input.value.published,
    considersRelocation: input.value.considersRelocation,
    benefits: input.value.benefits.length,
    hasWhy: !!input.value.whyWorkHere,
    hasLogo: !!input.value.logoUrl,
    companyMatched: r.companyMatched,
  })
  revalidatePath(`/i/${slug}`, 'layout')
  const where = r.employerPath ? `It shows on https://launchyournextchapter.com${r.employerPath} after the next site update, within 12 hours.` : 'We could not find this company’s employer page yet, so it shows here until we do.'
  return { ok: true, message: input.value.published ? `Saved and published. ${where}` : 'Saved. It stays hidden until you publish it.' }
}

/** "Where do you post jobs?" on the company's own profile, asked once when we read no jobs for it (src/lib/employer/job-source-ask.ts). */
export async function memberJobSourceAction(slug: string, link: string): Promise<JobSourceResult> {
  const who = await memberFor(slug, 'company', '')
  if ('error' in who) return { ok: false, error: who.error ?? 'Sign in as the company to answer this.' }
  return fileJobSourceLink({ employerName: who.member.name, raw: link, via: 'member_profile', distinctId: who.ctx.userId, institutionId: who.ctx.institution.id })
}
