'use server'

// The program builder (src/lib/workforce/program-builder.ts): saves each step's choices, starts the program, and runs the
// one-click to-dos. Admins only. A demo is read-only: the wizard changes its preview in the browser and never calls these.
// Lists she pastes (team, partners, member companies) are kept in enabledFeatures.setupDrafts and sent only when she presses
// Send on the to-do, through the setup's own senders (setup-actions.ts). Nothing here uses anyone's Google account.

import { revalidatePath } from 'next/cache'
import { prisma } from '@/lib/prisma'
import { requireWorkspace } from '@/lib/higher-ed/access'
import { captureServerEvent } from '@/lib/posthog/server'
import { updateInstitutionBranding, uploadInstitutionImage } from '@/lib/institution/admin'
import { bulkInvitePartners, bulkInviteStaff, importMemberCompanies } from './setup-actions'
import { MAX_TRACKED_MARKETS } from '@/lib/workforce/setup-sequence'
import { CAMPAIGN_LINK_LIMIT, linkKey, readCampaignLinks } from '@/lib/workforce/edo-reports'
import { campaignUrl, landingTarget } from '@/lib/campaigns/campaign-links'
import { comparePath, metroSlug } from '@/lib/places/compare-cities'
import { homeMetro } from '@/lib/places/home-metro'
import { loadMetros } from '@/lib/workforce/metro-compare-data'
import { LOUISVILLE } from '@/lib/demo/louisville-talent'
import { isDraftKind, isTrackKey, readDismissed, readDrafts, readProgram, readRules, type ProgramState, type StepKey, type TrackKey } from '@/lib/workforce/program-builder'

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
    const color = clip(f.get('accentColor'), 7)
    await updateInstitutionBranding(id, { programBrandName: clip(f.get('programName'), 120) || null, tagline: clip(f.get('tagline'), 200) || undefined, ...(logoUrl ? { logoUrl } : {}), ...(/^#[0-9a-f]{6}$/i.test(color) ? { accentColor: color } : {}) } as Parameters<typeof updateInstitutionBranding>[1])
    await markStep(id, 'org', 'done')
    captureServerEvent(ctx.userId, 'program_org_saved', { orgId: id, orgType, logo: !!logoUrl })
    return { ok: true }
  })
}

async function markStep(institutionId: string, step: StepKey, status: 'done', mutate?: (s: ProgramState) => void, extra: Record<string, unknown> = {}) {
  const { state } = await load(institutionId)
  mutate?.(state)
  state.steps[step] = { status, at: now() }
  await writeFeatures(institutionId, { programBuilder: state, ...extra })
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
  return markets.filter((m) => /^\d{5}$/.test(m.cbsa) && !seen.has(m.cbsa) && seen.add(m.cbsa)).slice(0, MAX_TRACKED_MARKETS).map((m) => ({ cbsa: m.cbsa, tracks: m.tracks.filter(isTrackKey) as TrackKey[] }))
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
        .map((c) => ({ id: c.id, cbsa: c.cbsa, headline: clip(c.headline, 120) || 'Your next job is here', createdAt: old.get(c.id)?.createdAt ?? now(), ...(old.get(c.id)?.link ? { link: old.get(c.id)!.link } : {}) }))
    })
    captureServerEvent(ctx.userId, 'program_campaigns_saved', { orgId: ctx.institution.id, campaigns: campaigns.length })
    return { ok: true }
  })
}

/**
 * Start a campaign for one market: one of the organization's campaign links (enabledFeatures.campaignLinks, the same links the
 * Campaign report lists and counts; /i/<slug>/c/<key> counts each visit). It lands on the Louisville landing page with her
 * headline when her region is Louisville, else on "<her city> vs <their city>", else on her region's jobs.
 */
export async function startCampaign(slug: string, cbsa: string, headline: string): Promise<BuilderResult & { campaign?: { id: string; cbsa: string; headline: string; createdAt: string; link: string }; url?: string }> {
  try {
    const ctx = await admin(slug)
    if (!/^\d{5}$/.test(cbsa)) return { error: 'Pick one of your markets.' }
    const { ef, state } = await load(ctx.institution.id)
    const links = readCampaignLinks(ef)
    if (links.length >= CAMPAIGN_LINK_LIMIT) return { error: `An organization holds up to ${CAMPAIGN_LINK_LIMIT} campaign links. Remove one in Reports › Campaign report first.` }
    const [home, metros] = await Promise.all([homeMetro(ef), loadMetros()])
    const m = metros.find((x) => x.cbsa === cbsa)
    const city = m ? m.name.split(/[-,]/)[0].trim() : 'market'
    const base = linkKey(`${city} campaign`) || 'campaign'
    let key = base
    for (let i = 2; links.some((l) => l.key === key); i++) key = `${base.slice(0, 36)}-${i}`
    const id = `pb-${Math.random().toString(36).slice(2, 10)}`
    let target: string | null
    if (home?.cbsa === LOUISVILLE.cbsa) {
      target = `/demo/louisville-talent?${new URLSearchParams({ market: cbsa, utm_source: cbsa, utm_medium: 'campaign', utm_campaign: id, pb: slug }).toString()}#landing`
    } else {
      const compare = landingTarget({ lands: 'compare', slug, key, home, market: cbsa, marketSlug: m ? metroSlug(m.name) : null, custom: null, comparePath })
      const jobs = landingTarget({ lands: 'jobs', slug, key, home, market: cbsa, marketSlug: null, custom: null, comparePath })
      target = 'target' in compare ? compare.target : 'target' in jobs ? jobs.target : null
    }
    const campaign = { id, cbsa, headline: clip(headline, 120) || 'Your next job is here', createdAt: now(), link: key }
    const program: ProgramState = { ...state, campaigns: [...state.campaigns, campaign] }
    await writeFeatures(ctx.institution.id, { programBuilder: program, campaignLinks: [...links, { key, label: `${city} campaign`, market: cbsa, target }] })
    captureServerEvent(ctx.userId, 'program_campaign_started', { orgId: ctx.institution.id, cbsa, campaignId: id, campaignLink: key })
    captureServerEvent(ctx.userId, 'campaign_link_added', { institutionId: ctx.institution.id, campaignLink: key, market: cbsa, hasTarget: !!target, lands: home?.cbsa === LOUISVILLE.cbsa ? 'page' : 'compare', family: null, isEvent: false, from: 'program_builder' })
    revalidatePath(`/i/${slug}`, 'layout')
    return { ok: true, campaign, url: campaignUrl(slug, key) }
  } catch (err) {
    if (err instanceof Error && err.message === 'demo') return { error: 'This is a demo: your choices change the preview but are not saved.' }
    console.error('startCampaign failed:', err)
    return { error: 'The campaign did not start. Try again in a moment.' }
  }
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

/** A one-click draft she opened: it leaves the list. */
export async function markTodoDone(slug: string, key: string, kind: string): Promise<BuilderResult> {
  return wrap(slug, async () => {
    const ctx = await admin(slug)
    const { state } = await load(ctx.institution.id)
    state.todos[key.slice(0, 200)] = { state: 'done', at: now() }
    // Keep the newest 300 so the JSON stays small.
    state.todos = Object.fromEntries(Object.entries(state.todos).sort((a, b) => b[1].at.localeCompare(a[1].at)).slice(0, 300))
    await writeFeatures(ctx.institution.id, { programBuilder: state })
    captureServerEvent(ctx.userId, 'setup_todo_completed', { orgId: ctx.institution.id, kind, key, via: 'click' })
    return { ok: true }
  })
}

/** Dismiss a setup to-do, or bring it back ("Show dismissed"). Undoable, so no confirmation. */
export async function setTodoDismissed(slug: string, key: string, kind: string, dismissed: boolean): Promise<BuilderResult> {
  return wrap(slug, async () => {
    const ctx = await admin(slug)
    const { ef } = await load(ctx.institution.id)
    const list = readDismissed(ef).filter((k) => k !== key)
    await writeFeatures(ctx.institution.id, { setupDismissed: dismissed ? [...list, key.slice(0, 200)].slice(-500) : list })
    captureServerEvent(ctx.userId, dismissed ? 'setup_todo_dismissed' : 'setup_todo_restored', { orgId: ctx.institution.id, kind, key })
    return { ok: true }
  })
}

/** Keep a pasted list (team, partners or member companies) to send later. Nothing is sent. */
export async function saveSetupDraft(slug: string, kind: string, text: string, option: string, rows: number): Promise<BuilderResult> {
  return wrap(slug, async () => {
    if (!isDraftKind(kind)) return { error: 'Unknown list.' }
    const ctx = await admin(slug)
    const { ef } = await load(ctx.institution.id)
    const drafts = readDrafts(ef)
    if (text.trim()) drafts[kind] = { text: text.slice(0, 200_000), option: clip(option, 40), rows: Math.max(0, Math.min(5000, Math.round(rows))), at: now() }
    else delete drafts[kind]
    await writeFeatures(ctx.institution.id, { setupDrafts: drafts })
    captureServerEvent(ctx.userId, 'setup_draft_saved', { orgId: ctx.institution.id, kind, rows })
    return { ok: true, message: text.trim() ? 'Kept for later. Nothing is sent until you press Send on your to-do list.' : 'List cleared.' }
  })
}

/**
 * The to-do "Send": sends a kept list through the setup's own senders (the same parse, preview rules, plan limits and emails as
 * sending from the step), then clears it. What does not send stays listed in the reply.
 */
export async function sendSetupDraft(slug: string, kind: string): Promise<BuilderResult & { failed?: { label: string; reason: string }[]; links?: { org: string; url: string }[] }> {
  try {
    if (!isDraftKind(kind)) return { error: 'Unknown list.' }
    const ctx = await admin(slug)
    const { ef } = await load(ctx.institution.id)
    const drafts = readDrafts(ef)
    const d = drafts[kind]
    if (!d) return { error: 'That list was already sent.' }
    const run = kind === 'staff' ? bulkInviteStaff : kind === 'partners' ? bulkInvitePartners : importMemberCompanies
    const r = await run(slug, d.text, d.option)
    if (r?.ok) {
      delete drafts[kind]
      await writeFeatures(ctx.institution.id, { setupDrafts: drafts })
      captureServerEvent(ctx.userId, 'setup_todo_completed', { orgId: ctx.institution.id, kind: `send_${kind}`, via: 'send' })
    }
    revalidatePath(`/i/${slug}`, 'layout')
    return { ok: !!r?.ok, error: r?.error, message: r?.message, failed: r?.failed, links: (r as { links?: { org: string; url: string }[] } | undefined)?.links }
  } catch (err) {
    if (err instanceof Error && err.message === 'demo') return { error: 'This is a demo: nothing is sent.' }
    console.error('sendSetupDraft failed:', err)
    return { error: 'That did not send. Try again in a moment; your list is kept.' }
  }
}
