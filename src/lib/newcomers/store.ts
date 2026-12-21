import 'server-only'
import { prisma } from '@/lib/prisma'
import { readProfile, regionAreas } from '@/lib/higher-ed/profile'
import { readLocal } from '@/lib/workforce/local'
import { RELOCATE_PROGRAMS } from '@/lib/relocate/programs'
import { getStateBoards } from '@/lib/seo/workforce-pages'
import { buildSuggestions, byPosition, introTodo, type CatalogRow, type Kind, type Level, type NewcomerItem, type Region, type Suggestion } from './core'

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

const SELECT = { id: true, kind: true, level: true, title: true, whoQualifies: true, amount: true, url: true, verifiedOn: true, active: true, position: true, source: true, suggested: true } as const

type Row = { id: string; kind: string; level: string; title: string; whoQualifies: string | null; amount: string | null; url: string | null; verifiedOn: Date | null; active: boolean; position: number; source: string | null; suggested: boolean }
const toItem = (r: Row): NewcomerItem => ({ ...r, kind: r.kind as Kind, level: r.level as Level, verifiedOn: r.verifiedOn ? r.verifiedOn.toISOString().slice(0, 10) : null })

/** Every item, published or not, for staff. Empty when the table is not there yet. */
export async function listNewcomerItems(institutionId: string, opts: { activeOnly?: boolean } = {}): Promise<{ items: NewcomerItem[]; ready: boolean }> {
  try {
    const rows = await prisma.newcomerResource.findMany({
      where: { institutionId, ...(opts.activeOnly ? { active: true } : {}) },
      select: SELECT,
      orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
      take: 200,
    })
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

/** Open introduction requests, newest first (at most 50). Empty when the table is not there yet. */
export async function openIntroRequests(institutionId: string) {
  try {
    return await prisma.newcomerIntroRequest.findMany({
      where: { institutionId, status: 'OPEN' },
      select: { id: true, name: true, email: true, fromCbsa: true, fromName: true, note: true, createdAt: true },
      orderBy: { createdAt: 'desc' },
      take: 50,
    })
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

/** The feed item for a mover's "Talk to <org>" request: one per request, opening Talent Hub › Newcomer welcome where staff answer it. */
export interface NewcomerIntroEvent { institutionId: string; requestId: string; name: string; fromName: string | null }
export function newcomerIntroItem(e: NewcomerIntroEvent) {
  const name = e.name.trim() || 'Someone'
  return {
    kind: 'newcomer_intro' as const,
    title: `${name} asked to talk to you`,
    body: e.fromName ? `Moving from ${e.fromName}. They asked from your newcomer welcome page.` : 'They asked from your newcomer welcome page.',
    href: '/hub/newcomers#intro-requests',
    dedupeKey: `newcomer_intro:${e.requestId}`,
    meta: { requestId: e.requestId },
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
