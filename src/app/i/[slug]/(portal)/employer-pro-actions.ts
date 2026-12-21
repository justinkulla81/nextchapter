'use server'

// Hiring Pro tools for a member company (src/lib/employer/pro-tools-server.ts): colleagues and locations, the careers page, the
// company's own job system. Each checks the company's plan (planAllows); a demo saves nothing.

import { revalidatePath } from 'next/cache'
import { captureServerEvent } from '@/lib/posthog/server'
import { employerRoleError, requireEmployerRole } from '@/lib/higher-ed/access'
import { employerProfileFor } from '@/lib/higher-ed/employers'
import { memberCompanyFor } from '@/lib/workforce/company-portal'
import { prisma } from '@/lib/prisma'
import { planAllows, hiringPlan, planFor, type HiringFeature } from '@/lib/employer/hiring-plans'
import { planOf } from '@/lib/employer/hiring-plan-server'
import { cleanBrandColor, cleanIntro, cleanLocations, LOCATION_MAX } from '@/lib/employer/pro-tools-rules'
import { careerSystemOf } from '@/lib/employer/career-system'
import { connectJobSystem, proSettings, saveCareersPage, saveLocations } from '@/lib/employer/pro-tools-server'
import { CONTACT_ROLE_LABELS, inviteCompanyContact, parseContactRoles, removeCompanyContact } from '@/lib/workforce/member-contacts'

export type ProResult = { ok?: boolean; error?: string; message?: string; path?: string | null } | undefined

const DEMO_NOTE = 'On a demo nothing is saved.'

type Company = NonNullable<Awaited<ReturnType<typeof memberCompanyFor>>>
type Ctx = NonNullable<Awaited<ReturnType<typeof requireEmployerRole>>>

/** The member company this login acts for, on a plan that has the feature. wholeCompany: the company's main login only. */
async function proCompany(slug: string, feature: HiringFeature, opts: { wholeCompany?: boolean } = {}): Promise<{ error: string } | { ctx: Ctx; c: Company }> {
  const ctx = await requireEmployerRole(slug, 'hiring')
  if (!ctx) return { error: employerRoleError('hiring') }
  if (opts.wholeCompany && !ctx.tokens.has('EMPLOYER') && !ctx.isNcAdmin) return { error: 'Only your company’s main login can add and remove colleagues. Ask them, or the organization.' }
  const c = await memberCompanyFor(ctx)
  if (!c) return { error: 'Your login isn’t connected to a member company. Ask the organization for an invite.' }
  const plan = await planOf(c.id, ctx.institution.isDemo)
  if (!planAllows(plan.plan, feature) && !ctx.institution.isDemo) return { error: `This is part of ${hiringPlan(planFor(feature)).label}. Ask for it under Your plan.` }
  return { ctx, c }
}

const portal = (slug: string) => revalidatePath(`/i/${slug}`, 'layout')

// ── Colleagues and locations ────────────────────────────────────────────────

export async function inviteColleagueAction(slug: string, _prev: ProResult, f: FormData): Promise<ProResult> {
  const r = await proCompany(slug, 'multi_location', { wholeCompany: true })
  if ('error' in r) return { error: r.error }
  if (r.ctx.institution.isDemo) return { ok: true, message: DEMO_NOTE }
  const email = String(f.get('email') ?? '')
  const roles = parseContactRoles(f.getAll('roles').map(String))
  const location = String(f.get('location') ?? '').slice(0, LOCATION_MAX)
  const out = await inviteCompanyContact({ institutionId: r.ctx.institution.id, companyId: r.c.id, email, roles, by: r.ctx.email ?? r.ctx.userId })
  if ('error' in out) return { error: out.error }
  const who = email.trim().toLowerCase()
  if (location) {
    const s = await proSettings(r.c.id)
    const contact = await prisma.memberCompanyContact.findUnique({ where: { memberCompanyId_email: { memberCompanyId: r.c.id, email: who } }, select: { id: true } })
    if (contact && s.locations.includes(location)) await saveLocations({ institutionId: r.ctx.institution.id, memberCompanyId: r.c.id, locations: s.locations, contactLocations: { ...s.contactLocations, [contact.id]: location }, by: r.ctx.userId })
  }
  captureServerEvent(r.ctx.userId, out.updated ? 'employer_colleague_roles_changed' : 'employer_colleague_invited', { institutionId: r.ctx.institution.id, memberCompanyId: r.c.id, roles, emailed: out.sent, hasLocation: !!location })
  portal(slug)
  return {
    ok: true,
    path: out.path,
    message: out.updated ? `Saved. ${who} now works on ${roles.map((x) => CONTACT_ROLE_LABELS[x].toLowerCase()).join(' and ')}.` : out.sent ? `Invite sent to ${who}. They sign in from the email.` : 'The invite wasn’t emailed. Copy the link and send it yourself.',
  }
}

export async function removeColleagueAction(slug: string, contactId: string): Promise<ProResult> {
  const r = await proCompany(slug, 'multi_location', { wholeCompany: true })
  if ('error' in r) return { error: r.error }
  if (r.ctx.institution.isDemo) return { ok: true, message: DEMO_NOTE }
  // Only a colleague at this company.
  const mine = await prisma.memberCompanyContact.findFirst({ where: { id: contactId, memberCompanyId: r.c.id }, select: { id: true } })
  if (!mine) return { error: 'That colleague is already gone. Reload the page.' }
  const out = await removeCompanyContact(r.ctx.institution.id, contactId)
  if ('error' in out) return { error: out.error }
  captureServerEvent(r.ctx.userId, 'employer_colleague_removed', { institutionId: r.ctx.institution.id, memberCompanyId: r.c.id, contactId })
  portal(slug)
  return { ok: true, message: 'Removed. Their login stays, but they no longer see your company here.' }
}

export async function saveLocationsAction(slug: string, text: string): Promise<ProResult> {
  const r = await proCompany(slug, 'multi_location', { wholeCompany: true })
  if ('error' in r) return { error: r.error }
  if (r.ctx.institution.isDemo) return { ok: true, message: DEMO_NOTE }
  const locations = cleanLocations(text)
  const s = await proSettings(r.c.id)
  const kept = Object.fromEntries(Object.entries(s.contactLocations).filter(([, v]) => locations.includes(v)))
  const out = await saveLocations({ institutionId: r.ctx.institution.id, memberCompanyId: r.c.id, locations, contactLocations: kept, by: r.ctx.userId })
  if ('error' in out) return { error: out.error }
  captureServerEvent(r.ctx.userId, 'employer_locations_saved', { institutionId: r.ctx.institution.id, memberCompanyId: r.c.id, locations: locations.length })
  portal(slug)
  return { ok: true, message: locations.length ? `Saved ${locations.length} location${locations.length === 1 ? '' : 's'}.` : 'Saved. No locations listed.' }
}

export async function setColleagueLocationAction(slug: string, contactId: string, location: string): Promise<ProResult> {
  const r = await proCompany(slug, 'multi_location', { wholeCompany: true })
  if ('error' in r) return { error: r.error }
  if (r.ctx.institution.isDemo) return { ok: true, message: DEMO_NOTE }
  const s = await proSettings(r.c.id)
  if (location && !s.locations.includes(location)) return { error: 'That location isn’t on your list. Add it under Locations first.' }
  const mine = await prisma.memberCompanyContact.findFirst({ where: { id: contactId, memberCompanyId: r.c.id }, select: { id: true } })
  if (!mine) return { error: 'That colleague is gone. Reload the page.' }
  const next = { ...s.contactLocations }
  if (location) next[contactId] = location
  else delete next[contactId]
  const out = await saveLocations({ institutionId: r.ctx.institution.id, memberCompanyId: r.c.id, locations: s.locations, contactLocations: next, by: r.ctx.userId })
  if ('error' in out) return { error: out.error }
  captureServerEvent(r.ctx.userId, 'employer_colleague_location_set', { institutionId: r.ctx.institution.id, memberCompanyId: r.c.id, contactId, cleared: !location })
  portal(slug)
  return { ok: true, message: location ? `Saved: ${location}.` : 'Saved: no location.' }
}

// ── Careers page and job system ─────────────────────────────────────────────

export async function saveCareersPageAction(slug: string, color: string, intro: string, published: boolean): Promise<ProResult> {
  const r = await proCompany(slug, 'branded_careers')
  if ('error' in r) return { error: r.error }
  if (r.ctx.institution.isDemo) return { ok: true, message: DEMO_NOTE }
  const brandColor = color.trim() ? cleanBrandColor(color) : null
  if (color.trim() && !brandColor) return { error: 'Use a colour code like #1f4e79.' }
  const out = await saveCareersPage({ institutionId: r.ctx.institution.id, memberCompanyId: r.c.id, brandColor, intro: cleanIntro(intro), published, by: r.ctx.userId })
  if ('error' in out) return { error: out.error }
  captureServerEvent(r.ctx.userId, 'employer_careers_page_saved', { institutionId: r.ctx.institution.id, memberCompanyId: r.c.id, published, hasColor: !!brandColor, hasIntro: !!intro.trim() })
  portal(slug)
  revalidatePath(`/i/${slug}/members/${r.c.id}`)
  return { ok: true, message: published ? 'Saved. Your careers page is live; changes show within ten minutes.' : 'Saved. Your careers page is hidden until you publish it.' }
}

export async function connectJobSystemAction(slug: string, link: string): Promise<ProResult> {
  const r = await proCompany(slug, 'ats_feed')
  if ('error' in r) return { error: r.error }
  const sys = careerSystemOf(link)
  if ('error' in sys) return { error: sys.error }
  if (r.ctx.institution.isDemo) return { ok: true, message: `${DEMO_NOTE} A real link would be read as ${sys.system === 'other' ? 'a careers site NextChapter reads for you' : sys.system}.` }
  if (!(await employerProfileFor(r.ctx))) return { error: 'Accept the organization’s invite first; your jobs come in under that login.' }
  const out = await connectJobSystem({
    institutionId: r.ctx.institution.id,
    orgName: r.ctx.institution.programBrandName ?? r.ctx.institution.name,
    orgSlug: r.ctx.institution.slug,
    company: { id: r.c.id, name: r.c.name, city: r.c.city },
    sys,
    by: r.ctx.email ?? r.ctx.userId,
  })
  if ('error' in out) return { error: out.error }
  captureServerEvent(r.ctx.userId, 'employer_job_system_connected', { institutionId: r.ctx.institution.id, memberCompanyId: r.c.id, system: sys.system, kind: sys.kind })
  portal(slug)
  return { ok: true, message: out.message }
}
