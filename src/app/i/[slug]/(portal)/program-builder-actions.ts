'use server'

// The program builder (src/lib/workforce/program-builder.ts): saves each step's choices, starts the program, and runs the
// one-click to-dos. Admins only. A demo is read-only: the wizard changes its preview in the browser and never calls these.
// Nothing here sends mail from anyone's Google account: team invites are NextChapter's own sign-in email, sent only when she
// clicks "Send the invites"; partner invites are links she sends herself.

import { randomBytes } from 'crypto'
import { revalidatePath } from 'next/cache'
import { prisma } from '@/lib/prisma'
import { requireWorkspace } from '@/lib/higher-ed/access'
import { captureServerEvent } from '@/lib/posthog/server'
import { mainOrigin } from '@/lib/org-hosts'
import { inviteMessage, inviteUrl } from '@/lib/workforce/ecosystem'
import { updateInstitutionBranding, uploadInstitutionImage } from '@/lib/institution/admin'
import { inviteStaff } from './staff-actions'
import {
  PARTNER_KINDS, isStepKey, isTrackKey, readProgram, readRules,
  type ProgramState, type QueuedPartner, type QueuedPerson, type StepKey, type TrackKey, isEmail, isTeamRole, isPartnerKind,
} from '@/lib/workforce/program-builder'

export type BuilderResult = { ok?: boolean; error?: string; message?: string; links?: { name: string; link: string; message: string }[] }

async function admin(slug: string) {
  const ctx = await requireWorkspace(slug, 'admin', { write: true })
  if (ctx.institution.isDemo) throw new Error('demo')
  return ctx
}

/** Writes the program and (optionally) other top-level keys, merging into enabledFeatures so other features' keys stay. */
async function writeFeatures(institutionId: string, patch: Record<string, unknown>) {
  await prisma.$executeRaw`update "Institution" set "enabledFeatures" = coalesce("enabledFeatures"::jsonb, '{}'::jsonb) || ${JSON.stringify(patch)}::jsonb where id = ${institutionId}`
}

async function load(institutionId: string) {
  const row = await prisma.institution.findUniqueOrThrow({ where: { id: institutionId }, select: { enabledFeatures: true } })
  return { ef: (row.enabledFeatures ?? {}) as Record<string, unknown>, state: readProgram(row.enabledFeatures) }
}

const now = () => new Date().toISOString()
const clip = (v: unknown, n: number) => (typeof v === 'string' ? v.trim().slice(0, n) : '')
const wrap = async (slug: string, fn: () => Promise<BuilderResult>): Promise<BuilderResult> => {
  try {
    const r = await fn()
    revalidatePath(`/i/${slug}`, 'layout')
    return r
  } catch (err) {
    if (err instanceof Error && err.message === 'demo') return { error: 'This is a demo: your choices change the preview but are not saved.' }
    console.error('program builder action failed:', err)
    return { error: 'That did not save. Try again in a moment; your choices are still on the screen.' }
  }
}

/** Step 1: name, program name, what you do, kind of organization and logo. */
export async function saveOrgStep(slug: string, f: FormData): Promise<BuilderResult> {
  return wrap(slug, async () => {
    const ctx = await admin(slug)
    const id = ctx.institution.id
    const name = clip(f.get('name'), 160)
    if (!name) return { error: 'Add your organization’s name.' }
    const orgType = String(f.get('orgType') ?? '')
    const logo = f.get('logo')
    const logoUrl = logo instanceof File && logo.size > 0 ? await uploadInstitutionImage(id, logo, 'logo') : null
    if (logoUrl && typeof logoUrl === 'object') return { error: logoUrl.error }
    await prisma.institution.update({
      where: { id },
      data: { name, ...(['ECONOMIC_DEVELOPMENT', 'CHAMBER', 'WORKFORCE_BOARD'].includes(orgType) ? { orgType: orgType as 'ECONOMIC_DEVELOPMENT' } : {}) },
    })
    await updateInstitutionBranding(id, { programBrandName: clip(f.get('programName'), 120) || null, tagline: clip(f.get('tagline'), 200) || undefined, ...(logoUrl ? { logoUrl } : {}) } as Parameters<typeof updateInstitutionBranding>[1])
    await markStep(id, 'org', 'done')
    captureServerEvent(ctx.userId, 'program_org_saved', { orgId: id, orgType, logo: !!logoUrl })
    return { ok: true }
  })
}

async function markStep(institutionId: string, step: StepKey, status: 'done' | 'skipped', mutate?: (s: ProgramState) => void, extra: Record<string, unknown> = {}) {
  const { state } = await load(institutionId)
  mutate?.(state)
  // Skipping never undoes a step she already finished.
  if (!(status === 'skipped' && state.steps[step]?.status === 'done')) state.steps[step] = { status, at: now() }
  await writeFeatures(institutionId, { programBuilder: state, ...extra })
}

/** Skip a step, or come back to it later: nothing is lost. */
export async function skipStep(slug: string, step: string): Promise<BuilderResult> {
  return wrap(slug, async () => {
    if (!isStepKey(step)) return { error: 'Unknown step.' }
    const ctx = await admin(slug)
    await markStep(ctx.institution.id, step, 'skipped')
    return { ok: true }
  })
}

/** Step 2: team members, queued. Nothing is sent here. */
export async function savePeopleStep(slug: string, people: QueuedPerson[]): Promise<BuilderResult> {
  return wrap(slug, async () => {
    const ctx = await admin(slug)
    const clean = people.filter((p) => isEmail(p.email) && isTeamRole(p.role)).slice(0, 500)
    await markStep(ctx.institution.id, 'people', 'done', (s) => {
      const sent = new Map(s.people.filter((p) => p.sentAt).map((p) => [p.email.toLowerCase(), p]))
      s.people = [...sent.values(), ...clean.filter((p) => !sent.has(p.email.toLowerCase())).map((p) => ({ id: clip(p.id, 40), name: clip(p.name, 120), email: p.email.trim().toLowerCase(), role: p.role, queuedAt: p.queuedAt || now() }))]
    })
    captureServerEvent(ctx.userId, 'program_people_queued', { orgId: ctx.institution.id, queued: clean.length })
    return { ok: true }
  })
}

/**
 * Step 3: counties, kinds of jobs and flagged employers. The counties also become the organization's region
 * (profile.region.areas), so layoff notices and region pages follow her choice.
 */
export async function saveRegionStep(slug: string, region: { counties: string[]; jobKinds: string[]; flaggedEmployers: string[] }): Promise<BuilderResult> {
  return wrap(slug, async () => {
    const ctx = await admin(slug)
    const id = ctx.institution.id
    const counties = (region.counties ?? []).filter((c) => /^\d{5}$/.test(c)).slice(0, 60)
    const geo = counties.length ? await prisma.geoArea.findMany({ where: { id: { in: counties } }, select: { state: true, name: true } }) : []
    const byState = new Map<string, string[]>()
    for (const g of geo) byState.set(g.state, [...(byState.get(g.state) ?? []), g.name.replace(/\s+(County|Parish|Borough)$/i, '').toLowerCase()])
    const areas = [...byState].map(([state, cs]) => ({ state, counties: cs }))
    await markStep(id, 'region', 'done', (s) => {
      s.region = { counties, jobKinds: (region.jobKinds ?? []).filter((k) => /^\d{2}$/.test(k)).slice(0, 20), flaggedEmployers: (region.flaggedEmployers ?? []).map((e) => clip(e, 120)).filter(Boolean).slice(0, 50) }
    })
    if (areas.length) {
      await prisma.$executeRaw`update "Institution" set profile = coalesce(profile::jsonb, '{}'::jsonb) || jsonb_build_object('region', coalesce(profile::jsonb -> 'region', '{}'::jsonb) || jsonb_build_object('areas', ${JSON.stringify(areas)}::jsonb)) where id = ${id}`
    }
    captureServerEvent(ctx.userId, 'program_region_saved', { orgId: id, counties: counties.length, flagged: region.flaggedEmployers?.length ?? 0 })
    return { ok: true }
  })
}

function cleanMarkets(markets: { cbsa: string; tracks: string[] }[]) {
  const seen = new Set<string>()
  return markets.filter((m) => /^\d{5}$/.test(m.cbsa) && !seen.has(m.cbsa) && seen.add(m.cbsa)).slice(0, 25).map((m) => ({ cbsa: m.cbsa, tracks: m.tracks.filter(isTrackKey) as TrackKey[] }))
}

/** Step 4 and the home screen's switches: her markets and the tracks on in each. */
export async function saveMarkets(slug: string, markets: { cbsa: string; tracks: string[] }[], opts: { completeStep?: boolean } = {}): Promise<BuilderResult> {
  return wrap(slug, async () => {
    const ctx = await admin(slug)
    const clean = cleanMarkets(markets)
    const extra = { trackedMarkets: clean.map((m) => m.cbsa), marketTracks: Object.fromEntries(clean.map((m) => [m.cbsa, m.tracks])) }
    if (opts.completeStep) await markStep(ctx.institution.id, 'markets', 'done', undefined, extra)
    else await writeFeatures(ctx.institution.id, extra)
    return { ok: true }
  })
}

/** Step 5: campaigns (one per market she chose), with her headline. */
export async function saveCampaignStep(slug: string, campaigns: { id: string; cbsa: string; headline: string; createdAt?: string }[]): Promise<BuilderResult> {
  return wrap(slug, async () => {
    const ctx = await admin(slug)
    await markStep(ctx.institution.id, 'campaign', 'done', (s) => {
      const old = new Map(s.campaigns.map((c) => [c.id, c]))
      s.campaigns = campaigns
        .filter((c) => /^pb-[a-z0-9-]{1,40}$/.test(c.id) && /^\d{5}$/.test(c.cbsa))
        .slice(0, 50)
        .map((c) => ({ id: c.id, cbsa: c.cbsa, headline: clip(c.headline, 120) || 'Your next job is here', createdAt: old.get(c.id)?.createdAt ?? now() }))
    })
    captureServerEvent(ctx.userId, 'program_campaigns_saved', { orgId: ctx.institution.id, campaigns: campaigns.length })
    return { ok: true }
  })
}

/** Step 6: the rules. */
export async function saveRulesStep(slug: string, rules: unknown): Promise<BuilderResult> {
  return wrap(slug, async () => {
    const ctx = await admin(slug)
    const r = readRules(rules)
    await markStep(ctx.institution.id, 'rules', 'done', (s) => { s.rules = r })
    captureServerEvent(ctx.userId, 'program_rules_saved', { orgId: ctx.institution.id, ...r })
    return { ok: true }
  })
}

/** Step 7: partner organizations, queued. Their links are made when she clicks the to-do. */
export async function savePartnersStep(slug: string, partners: QueuedPartner[]): Promise<BuilderResult> {
  return wrap(slug, async () => {
    const ctx = await admin(slug)
    const clean = partners.filter((p) => clip(p.name, 160) && isPartnerKind(p.kind)).slice(0, 500)
    await markStep(ctx.institution.id, 'partners', 'done', (s) => {
      const sent = s.partners.filter((p) => p.sentAt)
      const sentIds = new Set(sent.map((p) => p.id))
      s.partners = [...sent, ...clean.filter((p) => !sentIds.has(p.id)).map((p) => ({ id: clip(p.id, 40), name: clip(p.name, 160), kind: p.kind, ...(p.email && isEmail(p.email) ? { email: p.email.trim().toLowerCase() } : {}), queuedAt: p.queuedAt || now() }))]
    })
    captureServerEvent(ctx.userId, 'program_partners_queued', { orgId: ctx.institution.id, queued: clean.length })
    return { ok: true }
  })
}

/** "Start my program". */
export async function startProgram(slug: string): Promise<BuilderResult> {
  return wrap(slug, async () => {
    const ctx = await admin(slug)
    const { state } = await load(ctx.institution.id)
    if (!state.startedAt) {
      state.startedAt = now()
      await writeFeatures(ctx.institution.id, { programBuilder: state })
    }
    captureServerEvent(ctx.userId, 'wizard_started_program', { orgId: ctx.institution.id, done: Object.values(state.steps).filter((s) => s?.status === 'done').length })
    return { ok: true }
  })
}

/** A to-do she did or dismissed. */
export async function setTodoState(slug: string, key: string, kind: string, value: 'done' | 'dismissed'): Promise<BuilderResult> {
  return wrap(slug, async () => {
    const ctx = await admin(slug)
    const { state } = await load(ctx.institution.id)
    state.todos[key.slice(0, 200)] = { state: value === 'dismissed' ? 'dismissed' : 'done', at: now() }
    // Keep the newest 300 so the JSON stays small.
    state.todos = Object.fromEntries(Object.entries(state.todos).sort((a, b) => b[1].at.localeCompare(a[1].at)).slice(0, 300))
    await writeFeatures(ctx.institution.id, { programBuilder: state })
    captureServerEvent(ctx.userId, value === 'dismissed' ? 'todo_dismissed' : 'todo_completed', { orgId: ctx.institution.id, kind, key, via: 'server' })
    return { ok: true }
  })
}

/** The to-do "Send the invites": each queued team member gets NextChapter's sign-in invite, through Admin › Staff's own path. */
export async function sendQueuedInvites(slug: string): Promise<BuilderResult> {
  return wrap(slug, async () => {
    const ctx = await admin(slug)
    const { state } = await load(ctx.institution.id)
    const errors: string[] = []
    let sent = 0
    for (const p of state.people.filter((x) => !x.sentAt)) {
      const fd = new FormData()
      fd.set('email', p.email)
      fd.set('role', p.role)
      fd.set('fullName', p.name)
      const r = await inviteStaff(slug, undefined, fd)
      if (r?.error) errors.push(`${p.email}: ${r.error}`)
      else { p.sentAt = now(); sent++ }
    }
    await writeFeatures(ctx.institution.id, { programBuilder: state })
    captureServerEvent(ctx.userId, 'program_invites_sent', { orgId: ctx.institution.id, sent, failed: errors.length })
    if (errors.length) return { error: `${sent} sent. Not sent: ${errors.slice(0, 3).join('; ')}`, ok: sent > 0 }
    return { ok: true, message: `${sent} invite${sent === 1 ? '' : 's'} sent.` }
  })
}

/** The to-do "Make the links": each queued partner becomes a directory entry with its own invite link, for her to send. */
export async function makePartnerInvites(slug: string): Promise<BuilderResult> {
  return wrap(slug, async () => {
    const ctx = await admin(slug)
    const id = ctx.institution.id
    const inst = await prisma.institution.findUniqueOrThrow({ where: { id }, select: { name: true, profile: true } })
    const region = ((inst.profile ?? {}) as { region?: { name?: string } }).region?.name ?? null
    const { state } = await load(id)
    const links: NonNullable<BuilderResult['links']> = []
    for (const p of state.partners.filter((x) => !x.sentAt)) {
      const kind = PARTNER_KINDS.find((k) => k.value === p.kind)?.eco ?? 'OTHER'
      const token = randomBytes(24).toString('base64url')
      const existing = await prisma.ecosystemPartner.findFirst({ where: { institutionId: id, name: p.name }, select: { id: true, inviteToken: true, status: true } })
      const row = existing
        ? await prisma.ecosystemPartner.update({ where: { id: existing.id }, data: existing.status === 'CONFIRMED' ? {} : { inviteToken: existing.inviteToken ?? token, status: 'INVITED', invitedAt: new Date() }, select: { id: true, inviteToken: true } })
        : await prisma.ecosystemPartner.create({ data: { institutionId: id, name: p.name, kind, source: 'MANUAL', createdBy: ctx.userId, inviteToken: token, status: 'INVITED', invitedAt: new Date() }, select: { id: true, inviteToken: true } })
      p.partnerId = row.id
      p.sentAt = now()
      if (row.inviteToken) {
        const link = inviteUrl(mainOrigin(), slug, row.inviteToken)
        links.push({ name: p.name, link, message: inviteMessage({ partner: p.name, org: inst.name, region, link }) })
      }
    }
    await writeFeatures(id, { programBuilder: state })
    captureServerEvent(ctx.userId, 'program_partner_links_made', { orgId: id, made: links.length })
    return { ok: true, links, message: links.length ? 'Links made. Send each message from your own email.' : 'Nothing waiting.' }
  })
}
