'use server'

// Saves for an invited person's short setup (src/lib/workforce/invite-setup.ts). Who it is for comes from the signed-in person's own
// access (their staff seat, ctx.partnerIds, their member company), never from the form. Progress is merged into the inviting
// organization's enabledFeatures.inviteSetup under that key, so other features' keys and other people's setups stay as they are.
// A demo saves nothing. Invites reuse the senders that exist (partner access, member company contacts) and their limits.

import { revalidatePath } from 'next/cache'
import { prisma } from '@/lib/prisma'
import { requireWorkspace, type WorkspaceContext } from '@/lib/higher-ed/access'
import { captureServerEvent } from '@/lib/posthog/server'
import { memberCompanyFor } from '@/lib/workforce/company-portal'
import { giveAccess } from '@/lib/workforce/partner-access'
import { inviteCompanyContact, parseContactRoles } from '@/lib/workforce/member-contacts'
import { normalizeCommitments } from '@/lib/workforce/ecosystem'
import {
  INVITE_SETUPS, finishedLine, inviteWho, isInviteKind, isNotifyChoice, readInviteSetup,
  type InviteKind, type InviteSetupState, type InviteStepKey,
} from '@/lib/workforce/invite-setup'

export type InviteSetupResult = { ok?: boolean; error?: string; message?: string; path?: string | null }

const DEMO = 'This is a demo: your choices change the screen but are not saved.'
const WORKSPACE: Record<InviteKind, 'hub' | 'partnerview' | 'employer'> = { staff: 'hub', rapid_response: 'hub', partner: 'partnerview', employer: 'employer' }

class Stop extends Error {}

async function who(slug: string, kind: InviteKind): Promise<{ ctx: WorkspaceContext; key: string; partnerId: string | null; company: { id: string; name: string } | null }> {
  const ctx = await requireWorkspace(slug, WORKSPACE[kind])
  if (ctx.institution.isDemo || ctx.mode === 'demo-guest') throw new Stop(DEMO)
  let partnerId: string | null = null
  let company: { id: string; name: string } | null = null
  if (kind === 'partner') partnerId = ctx.partnerIds?.[0] ?? null
  if (kind === 'employer') company = await memberCompanyFor(ctx)
  if ((kind === 'staff' || kind === 'rapid_response') && !ctx.staffUsers.length) throw new Stop('This setup is for staff seats.')
  const key = inviteWho(kind, { userId: ctx.userId, partnerId, companyId: company?.id })
  if (!key) throw new Stop('We could not find who this setup is for. Ask the person who invited you.')
  return { ctx, key, partnerId, company }
}

/** Merges one person's setup state into the inviting organization's enabledFeatures.inviteSetup. */
async function write(institutionId: string, key: string, state: InviteSetupState) {
  await prisma.$executeRaw`update "Institution" set "enabledFeatures" = jsonb_set(coalesce("enabledFeatures"::jsonb, '{}'::jsonb), '{inviteSetup}',
    coalesce("enabledFeatures"::jsonb -> 'inviteSetup', '{}'::jsonb) || jsonb_build_object(${key}::text, ${JSON.stringify(state)}::jsonb)) where id = ${institutionId}`
}

async function current(institutionId: string, key: string): Promise<InviteSetupState> {
  const row = await prisma.institution.findUnique({ where: { id: institutionId }, select: { enabledFeatures: true } })
  return readInviteSetup(row?.enabledFeatures, key)
}

async function run(slug: string, fn: () => Promise<InviteSetupResult>): Promise<InviteSetupResult> {
  try {
    const r = await fn()
    revalidatePath(`/i/${slug}`, 'layout')
    return r
  } catch (err) {
    if (err instanceof Stop) return { error: err.message }
    console.error('invite setup action failed:', err)
    return { error: 'That did not save. Try again in a moment; your choices are still on the screen.' }
  }
}

const now = () => new Date().toISOString()
const isStep = (kind: InviteKind, step: string): step is InviteStepKey => INVITE_SETUPS[kind].some((d) => d.key === step)

/** Marks the setup started (the first time it is shown to them). */
export async function startInviteSetup(slug: string, kind: string): Promise<InviteSetupResult> {
  if (!isInviteKind(kind)) return { error: 'Unknown setup.' }
  return run(slug, async () => {
    const { ctx, key } = await who(slug, kind)
    const s = await current(ctx.institution.id, key)
    if (s.startedAt) return { ok: true }
    await write(ctx.institution.id, key, { ...s, kind, startedAt: now() })
    captureServerEvent(ctx.userId, 'invite_setup_started', { kind, orgId: ctx.institution.id })
    return { ok: true }
  })
}

/** A step seen through ("Got it") or skipped. */
export async function markInviteStep(slug: string, kind: string, step: string, status: 'done' | 'skipped'): Promise<InviteSetupResult> {
  if (!isInviteKind(kind) || !isStep(kind, step)) return { error: 'Unknown step.' }
  return run(slug, async () => {
    const { ctx, key } = await who(slug, kind)
    const s = await current(ctx.institution.id, key)
    await write(ctx.institution.id, key, { ...s, kind, steps: { ...s.steps, [step]: { status, at: now() } } })
    captureServerEvent(ctx.userId, status === 'done' ? 'invite_setup_step_completed' : 'invite_setup_skipped', { kind, step, orgId: ctx.institution.id })
    return { ok: true }
  })
}

/** A staff seat's choice of what to be told about. */
export async function setNotifyChoice(slug: string, kind: string, choice: string): Promise<InviteSetupResult> {
  if ((kind !== 'staff' && kind !== 'rapid_response') || !isNotifyChoice(choice)) return { error: 'Pick one of the choices.' }
  return run(slug, async () => {
    const { ctx, key } = await who(slug, kind)
    const s = await current(ctx.institution.id, key)
    await write(ctx.institution.id, key, { ...s, kind, notify: choice, steps: { ...s.steps, notify: { status: 'done', at: now() } } })
    captureServerEvent(ctx.userId, 'invite_setup_step_completed', { kind, step: 'notify', choice, orgId: ctx.institution.id })
    return { ok: true, message: 'Saved.' }
  })
}

/** A partner's name and website on its partner page. */
export async function savePartnerOrg(slug: string, name: string, website: string): Promise<InviteSetupResult> {
  return run(slug, async () => {
    const { ctx, key, partnerId } = await who(slug, 'partner')
    const n = name.trim().slice(0, 160)
    if (!n) return { error: 'Add your organization’s name.' }
    const w = website.trim().slice(0, 300)
    if (w && !/^https?:\/\/[^\s]+\.[^\s]+$/i.test(w)) return { error: 'Add the website as a full address, like https://example.org.' }
    await prisma.ecosystemPartner.updateMany({ where: { id: partnerId!, institutionId: ctx.institution.id }, data: { name: n, website: w || null } })
    const s = await current(ctx.institution.id, key)
    await write(ctx.institution.id, key, { ...s, kind: 'partner', steps: { ...s.steps, org: { status: 'done', at: now() } } })
    captureServerEvent(ctx.userId, 'invite_setup_step_completed', { kind: 'partner', step: 'org', partnerId, orgId: ctx.institution.id })
    return { ok: true }
  })
}

/** A partner's area: counties from the inviting organization's region. */
export async function savePartnerArea(slug: string, counties: string[]): Promise<InviteSetupResult> {
  return run(slug, async () => {
    const { ctx, key, partnerId } = await who(slug, 'partner')
    const area = [...new Set(counties.filter((c) => /^\d{5}$/.test(c)))].slice(0, 60)
    if (!area.length) return { error: 'Pick at least one county, or skip this step.' }
    const s = await current(ctx.institution.id, key)
    await write(ctx.institution.id, key, { ...s, kind: 'partner', area, steps: { ...s.steps, area: { status: 'done', at: now() } } })
    captureServerEvent(ctx.userId, 'invite_setup_step_completed', { kind: 'partner', step: 'area', partnerId, counties: area.length, orgId: ctx.institution.id })
    return { ok: true }
  })
}

/** A person at a partner invites a colleague: the same partner access the steward gives (its plan limits apply). */
export async function invitePartnerColleague(slug: string, email: string): Promise<InviteSetupResult> {
  return run(slug, async () => {
    const { ctx, partnerId } = await who(slug, 'partner')
    const r = await giveAccess({ institutionId: ctx.institution.id, partnerId: partnerId!, email, by: ctx.userId })
    if ('error' in r) return { error: r.error }
    captureServerEvent(ctx.userId, 'invite_setup_colleague_invited', { kind: 'partner', partnerId, emailed: r.sent, orgId: ctx.institution.id })
    return { ok: true, path: r.path, message: r.already ? 'They already have access.' : r.sent ? `Invite sent to ${email.trim().toLowerCase()}.` : 'Saved. Copy the link and send it to them.' }
  })
}

/** What a partner will take part in (EcosystemPartner.commitments), shown on the inviting organization's partner screen. */
export async function savePartnerShare(slug: string, commitments: string[]): Promise<InviteSetupResult> {
  return run(slug, async () => {
    const { ctx, key, partnerId } = await who(slug, 'partner')
    const list = normalizeCommitments(commitments)
    if (!list.length) return { error: 'Pick at least one, or skip this step.' }
    await prisma.ecosystemPartner.updateMany({ where: { id: partnerId!, institutionId: ctx.institution.id }, data: { commitments: list } })
    const s = await current(ctx.institution.id, key)
    await write(ctx.institution.id, key, { ...s, kind: 'partner', steps: { ...s.steps, share: { status: 'done', at: now() } } })
    captureServerEvent(ctx.userId, 'partner_commitments_updated', { institutionId: ctx.institution.id, partnerId, commitments: list, count: list.length, from: 'invite_setup' })
    return { ok: true }
  })
}

/** A member employer's main login invites a colleague (hiring when the company's hiring login is connected, else outplacement). */
export async function inviteCompanyColleague(slug: string, email: string, roles: string[]): Promise<InviteSetupResult> {
  return run(slug, async () => {
    const { ctx, company } = await who(slug, 'employer')
    if (!ctx.tokens.has('EMPLOYER')) return { error: `Only ${company!.name}’s main contact can add people. Ask them to add you.` }
    const r = await inviteCompanyContact({ institutionId: ctx.institution.id, companyId: company!.id, email, roles: parseContactRoles(roles), by: ctx.email ?? ctx.userId })
    if ('error' in r) return { error: r.error }
    captureServerEvent(ctx.userId, 'invite_setup_colleague_invited', { kind: 'employer', companyId: company!.id, roles, emailed: r.sent, orgId: ctx.institution.id })
    return { ok: true, path: r.path, message: r.updated ? 'Saved their roles.' : r.sent ? `Invite sent to ${email.trim().toLowerCase()}.` : 'Saved. Copy the link and send it to them.' }
  })
}

/** The setup is through: kept as finished, counted, and told to the inviting organization. */
export async function finishInviteSetup(slug: string, kind: string): Promise<InviteSetupResult> {
  if (!isInviteKind(kind)) return { error: 'Unknown setup.' }
  return run(slug, async () => {
    const { ctx, key, partnerId, company } = await who(slug, kind)
    const s = await current(ctx.institution.id, key)
    if (s.finishedAt) return { ok: true }
    await write(ctx.institution.id, key, { ...s, kind, finishedAt: now() })
    let name = ctx.email ?? 'A colleague'
    if (kind === 'partner' && partnerId) name = (await prisma.ecosystemPartner.findUnique({ where: { id: partnerId }, select: { name: true } }))?.name ?? name
    if (kind === 'employer' && company) name = company.name
    captureServerEvent(ctx.userId, 'invite_setup_finished', { kind, orgId: ctx.institution.id, partnerId, companyId: company?.id ?? null })
    // The inviter's feed line ("<Org> finished setup"). The org feed (notifyOrg) is not on main yet: until it lands the line is kept as
    // a server event on the organization, the same pattern as rapid-feed-hook.ts, so the feed can be backfilled from it.
    // TODO(org notifications feed): replace with notifyOrg(ctx.institution.id, { kind: 'invite_setup_finished', text }).
    captureServerEvent(`org:${ctx.institution.id}`, 'org_feed_invite_setup_finished', { institutionId: ctx.institution.id, kind, text: finishedLine(kind, name) })
    return { ok: true }
  })
}
