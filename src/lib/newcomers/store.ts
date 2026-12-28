import 'server-only'
import { prisma } from '@/lib/prisma'
import { readProfile, regionAreas } from '@/lib/higher-ed/profile'
import { readLocal } from '@/lib/workforce/local'
import { RELOCATE_PROGRAMS } from '@/lib/relocate/programs'
import { getStateBoards } from '@/lib/seo/workforce-pages'
import { FIELDS, buildSuggestions, byPosition, introTodo, type CatalogRow, type Field, type Housing, type Kind, type Level, type NewcomerItem, type Region, type Suggestion, type WorkTrack } from './core'

// Newcomer welcome, the database side. Both tables come from prisma/manual/2026-12-21_newcomer-welcome.sql; until it is applied
// every read here returns empty and every write says the feature is being switched on (fail-soft).
//
// Data use (Data budget rule): an organization's list is at most 200 rows of ~400 B (~80 KB) per staff view or welcome-page render,
// one indexed read. Open requests: at most 50 rows of ~300 B. Suggestions read the bundled catalog and programs (no database) and
// the region's workforce boards through the day-long shared cache (~20 narrow rows a state). A few hundred page views a day is
// well under 0.05 GB a day.

export const NEWCOMERS_OFF_MESSAGE = 'Newcomer welcome is being switched on for your organization. Try again in a few minutes.'

export function isMissingTable(err: unknown): boolean {
  const code = (err as { code?: string } | null)?.code
  const message = (err as { message?: string } | null)?.message ?? ''
  return code === 'P2021' || code === 'P2022' || /does not exist/i.test(message)
}

const BASE_SELECT = { id: true, kind: true, level: true, title: true, whoQualifies: true, amount: true, url: true, verifiedOn: true, active: true, position: true, source: true, suggested: true } as const
// Columns from prisma/manual/2026-12-21_newcomer-eligibility.sql. Until it runs, reads fall back to BASE_SELECT and every item
// reads as open to anyone with no applications.
const SELECT = { ...BASE_SELECT, acceptsApplications: true, workTrack: true, housing: true, fields: true } as const

type Row = { id: string; kind: string; level: string; title: string; whoQualifies: string | null; amount: string | null; url: string | null; verifiedOn: Date | null; active: boolean; position: number; source: string | null; suggested: boolean; acceptsApplications?: boolean; workTrack?: string | null; housing?: string | null; fields?: string[] }
const toItem = (r: Row): NewcomerItem => ({
  ...r,
  kind: r.kind as Kind,
  level: r.level as Level,
  verifiedOn: r.verifiedOn ? r.verifiedOn.toISOString().slice(0, 10) : null,
  acceptsApplications: !!r.acceptsApplications,
  workTrack: r.workTrack === 'remote' || r.workTrack === 'local_job' ? (r.workTrack as WorkTrack) : null,
  housing: r.housing === 'buy' || r.housing === 'rent' ? (r.housing as Housing) : null,
  fields: (r.fields ?? []).filter((f): f is Field => (FIELDS as readonly string[]).includes(f)),
})

/** A missing column (P2022) rather than a missing table: the part-2 SQL has not run yet. */
export const isMissingColumn = (err: unknown) => (err as { code?: string } | null)?.code === 'P2022' || /column .* does not exist/i.test((err as { message?: string } | null)?.message ?? '')

/** Every item, published or not, for staff. Empty when the table is not there yet. */
export async function listNewcomerItems(institutionId: string, opts: { activeOnly?: boolean } = {}): Promise<{ items: NewcomerItem[]; ready: boolean }> {
  const read = (select: typeof SELECT | typeof BASE_SELECT) =>
    prisma.newcomerResource.findMany({
      where: { institutionId, ...(opts.activeOnly ? { active: true } : {}) },
      select,
      orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
      take: 200,
    }) as Promise<Row[]>
  try {
    const rows = await read(SELECT).catch((err) => (isMissingColumn(err) ? read(BASE_SELECT) : Promise.reject(err)))
    return { items: rows.map(toItem).sort(byPosition), ready: true }
  } catch (err) {
    if (isMissingTable(err)) return { items: [], ready: false }
    throw err
  }
}

/** The region as the suggestions read it: the organization's counties, its states and its anchor city. */
export function regionOf(inst: { profile: unknown; enabledFeatures: unknown }): Region {
  const areas = regionAreas(readProfile(inst.profile).region)
  const local = readLocal(inst.enabledFeatures)
  const states = [...new Set([...areas.map((a) => a.state), ...(local ? [local.anchorState] : [])])]
  return {
    states,
    counties: areas.flatMap((a) => a.counties.map((name) => ({ state: a.state, name }))),
    cities: local ? [local.anchorCity.toLowerCase()] : [],
  }
}

/** Suggestions for the region that are not on the list yet (matched by where they came from). */
export async function newcomerSuggestions(inst: { id: string; profile: unknown; enabledFeatures: unknown }, have: { source: string | null }[]): Promise<Suggestion[]> {
  const region = regionOf(inst)
  if (!region.states.length) return []
  const [catalog, boards] = await Promise.all([
    import('@/lib/benefits/catalog.json').then((m) => (m.default as unknown as { rows: CatalogRow[] }).rows),
    Promise.all(region.states.map((s) => getStateBoards(s).catch(() => []))).then((x) => x.flat()),
  ])
  const taken = new Set(have.map((h) => h.source).filter(Boolean))
  return buildSuggestions(region, { programs: RELOCATE_PROGRAMS, catalog, boards }).filter((s) => !taken.has(s.source))
}

/**
 * A demo organization with nothing stored shows its region's suggestions as if published, so the welcome page matches what
 * setup lists (never saved; read-only like the rest of the demo). Ids start with "demo-", so "Apply through" never finds them.
 */
export async function demoNewcomerItems(inst: { id: string; profile: unknown; enabledFeatures: unknown }): Promise<NewcomerItem[]> {
  const suggestions = await newcomerSuggestions(inst, []).catch(() => [] as Suggestion[])
  return suggestions.slice(0, 24).map((s, i) => ({ ...s, id: `demo-${i}`, active: true, position: i, suggested: false, acceptsApplications: false }))
}

/** Open introduction requests, newest first (at most 50). Empty when the table is not there yet. */
export async function openIntroRequests(institutionId: string) {
  const base = { id: true, name: true, email: true, fromCbsa: true, fromName: true, note: true, createdAt: true } as const
  const full = { ...base, kind: true, resourceId: true, resourceTitle: true, answers: true, track: true, replyBy: true } as const
  type Req = { id: string; name: string; email: string; fromCbsa: string | null; fromName: string | null; note: string | null; createdAt: Date; kind?: string; resourceId?: string | null; resourceTitle?: string | null; answers?: unknown; track?: string | null; replyBy?: Date | null }
  const read = (select: typeof full | typeof base) => prisma.newcomerIntroRequest.findMany({ where: { institutionId, status: 'OPEN' }, select, orderBy: { createdAt: 'desc' }, take: 50 }) as Promise<Req[]>
  try {
    const rows = await read(full).catch((err) => (isMissingColumn(err) ? read(base) : Promise.reject(err)))
    // Overdue first, then the soonest reply target, then newest.
    return rows.sort((a, b) => (a.replyBy?.getTime() ?? Infinity) - (b.replyBy?.getTime() ?? Infinity) || b.createdAt.getTime() - a.createdAt.getTime())
  } catch (err) {
    if (isMissingTable(err)) return []
    throw err
  }
}

/**
 * For the to-do and wizard builds: one to-do per open introduction request, `{ title, why, href }` with a full URL, like
 * openRelocatorTodos and regionLayoffTodos.
 */
export async function openNewcomerIntroTodos(institutionId: string, screenUrl: string) {
  const open = await openIntroRequests(institutionId)
  return open.map((r) => introTodo(r, `${screenUrl}#intro-requests`))
}

/**
 * The feed item for a mover's request from the welcome page ("Talk to <org>", or an application for an incentive through the
 * organization): one per request, opening Talent Hub › Newcomer welcome where staff answer it. Never the mover's email.
 */
export interface NewcomerIntroEvent { institutionId: string; requestId: string; name: string; fromName: string | null; kind?: 'intro' | 'application'; resourceTitle?: string | null; track?: string | null }
export function newcomerIntroItem(e: NewcomerIntroEvent) {
  const name = e.name.trim() || 'Someone'
  const applied = e.kind === 'application'
  const from = e.fromName ? `Moving from ${e.fromName}` : null
  const remote = e.track === 'remote' ? 'keeping their remote job' : null
  const lead = [from, remote].filter(Boolean).join(', ')
  return {
    kind: 'newcomer_intro' as const,
    title: applied ? `${name} applied${e.resourceTitle ? ` for ${e.resourceTitle}` : ''} through you` : `${name} asked to talk to you`,
    body: `${lead ? `${lead.charAt(0).toUpperCase()}${lead.slice(1)}. ` : ''}${applied ? 'They applied from your newcomer welcome page.' : 'They asked from your newcomer welcome page.'}`,
    href: '/region/benefits#intro-requests',
    dedupeKey: `newcomer_${applied ? 'application' : 'intro'}:${e.requestId}`,
    meta: { requestId: e.requestId, request: applied ? 'application' : 'intro', ...(e.track ? { track: e.track } : {}) },
  }
}

/** Posts the request to the organization's feed (and bell). Never throws; the request also stays a to-do on the screen. */
export async function notifyOrgOfIntro(event: NewcomerIntroEvent): Promise<void> {
  try {
    const { notifyOrg } = await import('@/lib/notifications/org-notifications')
    await notifyOrg(event.institutionId, newcomerIntroItem(event))
  } catch (e) {
    console.error('[newcomers] feed notice failed', e instanceof Error ? e.message : e)
  }
}

/**
 * Members on the remote-worker track: their welcome-page request said they are moving and keeping their remote job, matched to
 * the organization's roster by the request's email or signed-in user. Move verification plugs this in (with
 * remoteCountsAsRecruited) so a remote worker who moves counts as a recruited household. Empty until the part-2 SQL runs.
 * Data use: at most 2,000 narrow request rows (~100 B) and the matching roster rows, once per report build.
 */
export async function remoteWorkerMemberIds(institutionId: string): Promise<Set<string>> {
  try {
    const reqs = await prisma.newcomerIntroRequest.findMany({ where: { institutionId, track: 'remote' }, select: { email: true, userId: true }, orderBy: { createdAt: 'desc' }, take: 2000 })
    if (!reqs.length) return new Set()
    const emails = [...new Set(reqs.map((r) => r.email.toLowerCase()))]
    const userIds = [...new Set(reqs.map((r) => r.userId).filter((u): u is string => !!u))]
    const members = await prisma.institutionMember.findMany({
      where: { institutionId, OR: [{ email: { in: emails, mode: 'insensitive' } }, ...(userIds.length ? [{ candidate: { userId: { in: userIds } } }] : [])] },
      select: { id: true },
      take: 2000,
    })
    return new Set(members.map((m) => m.id))
  } catch (err) {
    if (isMissingTable(err)) return new Set()
    throw err
  }
}
