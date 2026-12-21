'use server'

// First-login setup for a workforce organization (Admin › Overview), its bulk invites and the staff two-step setting
// (owner brief, 2026-12-21). Every list is parsed again here from the text the admin previewed (src/lib/workforce/bulk-invite.ts),
// so what is sent is exactly what the preview showed. Settings live in Institution.enabledFeatures: no new columns.

import { randomBytes } from 'crypto'
import type { Prisma } from '@prisma/client'
import { revalidatePath } from 'next/cache'
import { prisma } from '@/lib/prisma'
import { captureServerEvent } from '@/lib/posthog/server'
import { requireWorkspace, type WorkspaceContext } from '@/lib/higher-ed/access'
import { getSessionAal } from '@/lib/supabase/get-current-user'
import { orgCallbackOrigin } from '@/lib/org-hosts'
import { recordInstitutionAudit } from '@/lib/higher-ed/partner-audit'
import { canInvite, inviteUrl } from '@/lib/workforce/ecosystem'
import { inviteMemberCompany } from '@/lib/workforce/member-access'
import { addRelatedOrg, searchClaimableOrgs } from '@/lib/org-claims/related-orgs'
import { sendPartnerNetworkInviteEmail } from '@/lib/email/send-partner-network-invite'
import { metroChoices, trackedMarketSnapshot } from '@/lib/workforce/metro-compare-data'
import { EMPLOYER_POSTER, orgPreset, personPreset, DEFAULT_ORG_PRESET, type OrgPresetKey, type PersonPresetKey } from '@/lib/workforce/access-presets'
import { MAX_COMPANIES_PER_IMPORT, MAX_PARTNERS_PER_SEND, MAX_STAFF_PER_SEND, orgKey, parseCompanyList, parsePartnerList, parseStaffList } from '@/lib/workforce/bulk-invite'
import { MAX_TRACKED_MARKETS, isSetupStepKey, readSkipped, readTrackedMarkets, type SetupStepKey } from '@/lib/workforce/setup-sequence'
import { inviteStaff } from './staff-actions'

export type SetupResult = { ok?: boolean; error?: string; message?: string; failed?: { label: string; reason: string }[] } | undefined

const BULK_SOURCE = 'BULK_INVITE'

async function features(institutionId: string): Promise<Record<string, unknown>> {
  const row = await prisma.institution.findUnique({ where: { id: institutionId }, select: { enabledFeatures: true } })
  return (row?.enabledFeatures ?? {}) as Record<string, unknown>
}

async function saveFeatures(institutionId: string, patch: Record<string, unknown>) {
  const ef = await features(institutionId)
  await prisma.institution.update({ where: { id: institutionId }, data: { enabledFeatures: { ...ef, ...patch } as Prisma.InputJsonValue } })
}

function stepDone(ctx: WorkspaceContext, step: SetupStepKey, extra: Record<string, unknown> = {}) {
  captureServerEvent(ctx.userId, 'setup_step_completed', { institutionId: ctx.institution.id, step, ...extra })
}

// ── The sequence ────────────────────────────────────────────────────────────

/** Skip a step for now. It stays in the checklist and opens again from there. */
export async function skipSetupStep(slug: string, step: string): Promise<SetupResult> {
  const ctx = await requireWorkspace(slug, 'admin', { write: true })
  if (!isSetupStepKey(step)) return { error: 'That step was not found. Reload the page.' }
  const ef = await features(ctx.institution.id)
  const skipped = readSkipped(ef.setupSkipped)
  if (!skipped.includes(step)) await saveFeatures(ctx.institution.id, { setupSkipped: [...skipped, step] })
  captureServerEvent(ctx.userId, 'setup_step_skipped', { institutionId: ctx.institution.id, step })
  revalidatePath(`/i/${slug}`, 'layout')
  return { ok: true }
}

/** The metros the organization tracks, as CBSA codes. Returns their first numbers so the step shows its payoff at once. */
export async function saveTrackedMarkets(slug: string, cbsas: string[]): Promise<SetupResult & { markets?: Awaited<ReturnType<typeof trackedMarketSnapshot>> }> {
  const ctx = await requireWorkspace(slug, 'admin', { write: true })
  const known = new Set((await metroChoices()).map((m) => m.cbsa))
  const clean = readTrackedMarkets(cbsas).filter((c) => known.has(c))
  if (!clean.length) return { error: 'Pick at least one market from the list.' }
  if (cbsas.length > MAX_TRACKED_MARKETS) return { error: `You can track up to ${MAX_TRACKED_MARKETS} markets. Remove one first.` }
  const before = readTrackedMarkets((await features(ctx.institution.id)).trackedMarkets)
  await saveFeatures(ctx.institution.id, { trackedMarkets: clean })
  captureServerEvent(ctx.userId, 'tracked_markets_saved', { institutionId: ctx.institution.id, cbsas: clean, count: clean.length, previousCount: before.length })
  if (!before.length) stepDone(ctx, 'markets', { count: clean.length })
  revalidatePath(`/i/${slug}`, 'layout')
  return { ok: true, markets: await trackedMarketSnapshot(clean) }
}

// ── Colleagues ──────────────────────────────────────────────────────────────

/**
 * Invite a list of colleagues, each with an access preset. Each invite goes through inviteStaff, the same gate, plan limits,
 * email and audit as one typed into Admin › Staff. At most MAX_STAFF_PER_SEND a send.
 */
export async function bulkInviteStaff(slug: string, text: string, defaultPreset: string): Promise<SetupResult> {
  const ctx = await requireWorkspace(slug, 'admin', { write: true })
  if (ctx.institution.isDemo) return { error: 'Invites are off on demo organizations: their staff are fictional.' }
  const preset = personPreset(defaultPreset)?.key ?? 'colleague_full'
  const rows = parseStaffList(text, preset as PersonPresetKey).filter((r) => r.status === 'ok')
  if (!rows.length) return { error: 'No one in the list can be invited. Check the preview for why.' }
  if (rows.length > MAX_STAFF_PER_SEND) return { error: `Send up to ${MAX_STAFF_PER_SEND} invites at a time. Split the list and send the rest next.` }
  let sent = 0
  const failed: { label: string; reason: string }[] = []
  for (const r of rows) {
    const p = personPreset(r.preset)!
    const f = new FormData()
    f.set('email', r.email)
    f.set('role', p.role)
    if (r.name) f.set('fullName', r.name)
    if (p.workspace) f.set('workspace', p.workspace)
    const res = await inviteStaff(slug, undefined, f)
    if (res?.ok) sent++
    else failed.push({ label: r.email, reason: res?.error ?? 'Not sent.' })
  }
  const presets = [...new Set(rows.map((r) => r.preset))]
  captureServerEvent(ctx.userId, 'staff_bulk_invited', { institutionId: ctx.institution.id, rows: rows.length, sent, failed: failed.length, presets })
  if (sent) stepDone(ctx, 'people', { sent })
  revalidatePath(`/i/${slug}`, 'layout')
  return { ok: sent > 0, message: sent ? `Sent ${sent} invite${sent === 1 ? '' : 's'}. Each person gets a sign-in link by email.` : undefined, error: sent ? undefined : failed[0]?.reason, failed }
}

// ── Partner organizations ──────────────────────────────────────────────────

/**
 * Invite a list of partner organizations into the network. An organization with its own public page on NextChapter gets that
 * page's claim link (claiming it opens its own free portal, connected to yours); any other gets your network's invitation page.
 * The listed contact is emailed the link; a row with no contact gets a link to copy. Idempotent: the same list sent twice
 * reuses each organization's row and link.
 */
export async function bulkInvitePartners(slug: string, text: string, defaultPreset: string): Promise<SetupResult & { links?: { org: string; url: string }[] }> {
  const ctx = await requireWorkspace(slug, 'hub', { write: true })
  const preset = (orgPreset(defaultPreset)?.key ?? DEFAULT_ORG_PRESET) as OrgPresetKey
  const rows = parsePartnerList(text, preset).filter((r) => r.status === 'ok')
  if (!rows.length) return { error: 'No organization in the list can be invited. Check the preview for why.' }
  if (rows.length > MAX_PARTNERS_PER_SEND) return { error: `Send up to ${MAX_PARTNERS_PER_SEND} organizations at a time. Split the list and send the rest next.` }
  const inst = await prisma.institution.findUnique({ where: { id: ctx.institution.id }, select: { crmOrganizationId: true } })
  const orgName = ctx.institution.programBrandName ?? ctx.institution.name
  const origin = orgCallbackOrigin('workforce')
  let emailed = 0
  let alreadyOn = 0
  let invited = 0
  const links: { org: string; url: string }[] = []
  const failed: { label: string; reason: string }[] = []
  for (const r of rows) {
    let url: string | null = null
    let partnerId: string | null = null
    let path: 'own_page' | 'network_page' = 'network_page'
    // An organization with its own page on NextChapter: the claim link, so claiming it opens its own portal (the viral loop).
    const match = (await searchClaimableOrgs(r.org, inst?.crmOrganizationId ?? null).catch(() => [])).find((m) => orgKey(m.name) === orgKey(r.org))
    if (match) {
      const added = await addRelatedOrg({ institutionId: ctx.institution.id, institutionCrmOrgId: inst?.crmOrganizationId ?? null, crmOrgId: match.crmOrgId, createdBy: ctx.userId })
      if (added.ok) {
        partnerId = added.partnerId
        path = 'own_page'
        if (added.alreadyOnNextChapter) {
          alreadyOn++
          invited++
          captureServerEvent(ctx.userId, 'org_invite_sent', { institutionId: ctx.institution.id, partnerId, kind: r.kind, preset: r.preset, path, emailed: false, alreadyOnNextChapter: true })
          continue
        }
        url = added.inviteUrl
      }
    }
    if (!url) {
      const existing = await prisma.ecosystemPartner.findUnique({ where: { institutionId_source_refId: { institutionId: ctx.institution.id, source: BULK_SOURCE, refId: orgKey(r.org) } }, select: { id: true, status: true, inviteToken: true } })
      if (existing && !canInvite(existing.status)) {
        failed.push({ label: r.org, reason: existing.status === 'CLAIMED' ? 'Already asked to join: confirm it in Partner Hub.' : 'Already in your network.' })
        continue
      }
      const token = existing?.inviteToken ?? randomBytes(24).toString('base64url')
      const row = existing
        ? await prisma.ecosystemPartner.update({ where: { id: existing.id }, data: { inviteToken: token, status: 'INVITED', invitedAt: new Date(), kind: r.kind }, select: { id: true } })
        : await prisma.ecosystemPartner.create({ data: { institutionId: ctx.institution.id, name: r.org, kind: r.kind, source: BULK_SOURCE, refId: orgKey(r.org), status: 'INVITED', inviteToken: token, invitedAt: new Date(), createdBy: ctx.userId }, select: { id: true } })
      partnerId = row.id
      url = inviteUrl(origin, slug, token)
    }
    invited++
    let sent = false
    if (r.email && !ctx.institution.isDemo) {
      const sees = (r.preset ? orgPreset(r.preset)?.sees : null) ?? orgPreset(DEFAULT_ORG_PRESET)!.sees
      sent = (await sendPartnerNetworkInviteEmail({ to: r.email, replyTo: ctx.email, orgName, partnerName: r.org, contactName: r.contactName, inviteUrl: url, sees })).sent
      if (sent) emailed++
      else failed.push({ label: r.org, reason: 'The email did not send. Copy the link below and send it yourself.' })
    }
    if (!sent) links.push({ org: r.org, url })
    captureServerEvent(ctx.userId, 'org_invite_sent', { institutionId: ctx.institution.id, partnerId, kind: r.kind, preset: r.preset, path, emailed: sent })
  }
  captureServerEvent(ctx.userId, 'partners_bulk_invited', { institutionId: ctx.institution.id, rows: rows.length, invited, emailed, alreadyOnNextChapter: alreadyOn, linksToCopy: links.length })
  if (invited) stepDone(ctx, 'partners', { invited })
  await recordInstitutionAudit(ctx, 'partners.bulk_invited', { type: 'ecosystem', detail: { rows: rows.length, emailed } })
  revalidatePath(`/i/${slug}`, 'layout')
  const parts = [
    emailed ? `Emailed ${emailed} organization${emailed === 1 ? '' : 's'}` : null,
    alreadyOn ? `${alreadyOn} already on NextChapter, connected now` : null,
    links.length ? `${links.length} link${links.length === 1 ? '' : 's'} to copy below` : null,
  ].filter(Boolean)
  return { ok: invited > 0, message: parts.length ? `${parts.join('. ')}.` : undefined, error: invited ? undefined : failed[0]?.reason, failed, links }
}

// ── Member companies ───────────────────────────────────────────────────────

/**
 * Import member companies from a member list. A company already on the list is left as it is. With option "invite", each new
 * company with a contact email is invited to post jobs (the member company invite), at most MAX_STAFF_PER_SEND a send.
 */
export async function importMemberCompanies(slug: string, text: string, option: string): Promise<SetupResult> {
  const invitePosters = option === 'invite'
  const ctx = await requireWorkspace(slug, 'hub', { write: true })
  const rows = parseCompanyList(text).filter((r) => r.status === 'ok')
  if (!rows.length) return { error: 'No company in the list has a name. Check the preview.' }
  if (rows.length > MAX_COMPANIES_PER_IMPORT) return { error: `Import up to ${MAX_COMPANIES_PER_IMPORT.toLocaleString()} companies at a time. Split the file.` }
  const r = await prisma.memberCompany.createMany({
    data: rows.map((c) => ({ institutionId: ctx.institution.id, name: c.name, industry: c.industry, city: c.city, state: c.state, contactName: c.contactName, contactEmail: c.contactEmail })),
    skipDuplicates: true,
  })
  let invited = 0
  const failed: { label: string; reason: string }[] = []
  if (invitePosters) {
    const withEmail = rows.filter((c) => c.contactEmail).slice(0, MAX_STAFF_PER_SEND)
    const companies = withEmail.length
      ? await prisma.memberCompany.findMany({ where: { institutionId: ctx.institution.id, name: { in: withEmail.map((c) => c.name) }, employerProfileId: null, invitedAt: null }, select: { id: true, name: true, contactEmail: true }, take: MAX_STAFF_PER_SEND })
      : []
    for (const c of companies) {
      if (!c.contactEmail) continue
      const res = await inviteMemberCompany({ institutionId: ctx.institution.id, companyId: c.id, email: c.contactEmail })
      if ('ok' in res && res.ok) invited++
      else failed.push({ label: c.name, reason: ('error' in res && res.error) || 'Not sent.' })
    }
  }
  captureServerEvent(ctx.userId, 'member_companies_imported', { institutionId: ctx.institution.id, rows: rows.length, added: r.count, alreadyListed: rows.length - r.count, invitePosters, postersInvited: invited })
  if (r.count) stepDone(ctx, 'partners', { added: r.count, what: 'members' })
  revalidatePath(`/i/${slug}`, 'layout')
  const msg = [`Added ${r.count.toLocaleString()} compan${r.count === 1 ? 'y' : 'ies'}`, rows.length - r.count ? `${(rows.length - r.count).toLocaleString()} already on your list` : null, invited ? `invited ${invited} to post jobs (${EMPLOYER_POSTER.does.toLowerCase()})` : null].filter(Boolean).join(', ')
  return { ok: true, message: `${msg}.`, failed }
}

// ── Two-step login for staff ───────────────────────────────────────────────

/**
 * Require two-step login (an authenticator-app code after the email link or password) for everyone with a staff seat. Only an
 * administrator signed in with two-step login can turn it on, so turning it on never locks out the person doing it.
 */
export async function setStaffMfaRequired(slug: string, on: boolean): Promise<SetupResult> {
  const ctx = await requireWorkspace(slug, 'admin', { write: true })
  if (!ctx.tokens.has('INSTITUTION_ADMIN')) return { error: 'Only an administrator can change this.' }
  if (on && (await getSessionAal('org')) !== 'aal2') return { error: 'Set up two-step login for yourself first (Security below), then turn this on.' }
  await saveFeatures(ctx.institution.id, { requireStaffMfa: on })
  captureServerEvent(ctx.userId, 'staff_mfa_requirement_set', { institutionId: ctx.institution.id, required: on })
  await recordInstitutionAudit(ctx, on ? 'security.staff_mfa_required' : 'security.staff_mfa_optional', { type: 'institution', id: ctx.institution.id })
  revalidatePath(`/i/${slug}`, 'layout')
  return { ok: true, message: on ? 'On. Staff are asked for a code from their phone on their next page.' : 'Off. Staff sign in with their email link alone.' }
}
