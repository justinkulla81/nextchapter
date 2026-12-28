'use server'

// The three member loops of a workforce org (src/lib/workforce/member-loops.ts): a hiring member company's "Interested"
// in the talent exchange, the organization giving a mover coaching, and a participant's partner link.

import { revalidatePath } from 'next/cache'
import { captureServerEvent } from '@/lib/posthog/server'
import { employerRoleError, requireEmployerRole, requireWorkspace } from '@/lib/higher-ed/access'
import { employerProfileFor } from '@/lib/higher-ed/employers'
import { memberCompanyFor } from '@/lib/workforce/company-portal'
import { sendInterest } from '@/lib/workforce/talent-exchange'
import { giveCoaching } from '@/lib/workforce/mover-coaching'
import { ensureHouseholdLink } from '@/lib/workforce/household'
import { householdInviteUrl, householdMailto } from '@/lib/workforce/member-loops'
import { mainOrigin } from '@/lib/org-hosts'
import { prisma } from '@/lib/prisma'

type Result = { error?: string; message?: string; ok?: boolean }

export async function sendTalentInterest(slug: string, memberId: string, fieldMatch: boolean): Promise<Result> {
  const ctx = await requireEmployerRole(slug, 'hiring')
  if (!ctx) return { error: employerRoleError('hiring') }
  const [employerProfileId, company] = await Promise.all([employerProfileFor(ctx), memberCompanyFor(ctx)])
  if (!employerProfileId) return { error: `Connect your company's hiring login with ${ctx.institution.name} first.` }
  if (!company?.hiring) return { error: 'On Overview, answer “Yes, hiring” first.' }
  const r = await sendInterest({ institutionId: ctx.institution.id, employerProfileId, companyId: company.id, memberId, requestedBy: ctx.userId })
  if ('error' in r) return { error: r.error }
  captureServerEvent(ctx.userId, 'talent_exchange_interest_sent', { institutionId: ctx.institution.id, memberCompanyId: company.id, employerProfileId, requestId: r.id, fieldMatch })
  revalidatePath(`/i/${slug}/employer`)
  return { ok: true, message: 'Sent. They decide; you’ll see their name and email here if they say yes.' }
}

export async function giveMoverCoaching(slug: string, memberId: string, sessions: number, mover: boolean): Promise<Result> {
  const ctx = await requireWorkspace(slug, 'hub', { write: true })
  const r = await giveCoaching({ institutionId: ctx.institution.id, memberId, sessions, by: ctx.userId })
  if ('error' in r) return { error: r.error }
  captureServerEvent(ctx.userId, 'org_coaching_given', { institutionId: ctx.institution.id, memberId, awardId: r.id, sessions, mover })
  revalidatePath(`/i/${slug}`, 'layout')
  return { ok: true, message: `Given. We emailed them to choose a coach and book ${sessions === 1 ? 'their session' : 'their sessions'}.` }
}

export async function partnerLink(slug: string): Promise<Result & { url?: string; mailto?: string }> {
  const ctx = await requireWorkspace(slug, 'candidate', { write: true })
  if (!ctx.memberId) return { error: 'This is a preview: there’s no member record behind it, so there’s no link to make.' }
  const r = await ensureHouseholdLink(ctx.institution.id, ctx.memberId)
  if ('error' in r) return { error: r.error }
  const me = await prisma.institutionMember.findUnique({ where: { id: ctx.memberId }, select: { firstName: true } })
  const url = householdInviteUrl(mainOrigin(), slug, r.token)
  const orgName = ctx.institution.programBrandName ?? ctx.institution.name
  if (r.created) captureServerEvent(ctx.userId, 'household_link_created', { institutionId: ctx.institution.id })
  return { ok: true, url, mailto: householdMailto({ orgName, fromFirstName: me?.firstName ?? null, url }) }
}
