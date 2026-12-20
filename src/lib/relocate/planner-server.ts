import 'server-only'
import { unstable_cache } from 'next/cache'
import { prisma } from '@/lib/prisma'
import { captureServerEvent } from '@/lib/posthog/server'
import { ROLES, detectSourceRole, roleForTitle } from '@/lib/pivots/pivot-map'
import { BANDS, memberBand, type Band } from '@/lib/pivots/scoring'
import { stateCode } from '@/lib/pivots/load'
import { MARKET_STATS_TAG, metroGeo } from '@/lib/pivots/market-stats'
import { METROS } from '@/lib/jobs/metro-region'
import { costsFor, pctDiff, shortName } from '@/lib/market/area-costs'
import { getAreaCatalog } from '@/lib/careers/local-pay-server'
import { resolveArea } from '@/lib/careers/area'
import { loadPartnership } from '@/lib/partner-search/partner'
import { readSearchExpansion, STATE_NEIGHBORS } from '@/lib/profile/search-expansion'
import { RELOCATE_PROGRAMS } from './programs'
import { metroTown, programsByMetro, type PlannerPlace } from './planner'

// The relocation planner's data: every covered metro area (metro-regions.json, 175) with the member's open roles there,
// what their pay buys against home, and the program a job seeker can use. Open roles come from the nightly market
// snapshot (PivotMarketStat, geography 'M:<cbsa>'), never from the job board itself: one read of one role's metro rows,
// at most 175 metros x 2 levels (~350 narrow rows, ~25 KB), held six hours in the shared data cache.

const CBSA_OF_COUNTY = new Map(METROS.flatMap((m) => m.counties.map((f) => [f, m.cbsa] as const)))
const PROGRAMS = programsByMetro(RELOCATE_PROGRAMS, (f) => CBSA_OF_COUNTY.get(f))
const METRO_GEOS = METROS.map((m) => metroGeo(m.cbsa))

const PROFILE_SELECT = {
  targetRoleType: true, resumeLatestJobTitle: true, primaryFunction: true, highestLevelReached: true,
  currentCity: true, currentState: true, searchExpansion: true,
} as const

type PlannerProfile = { targetRoleType: string | null; resumeLatestJobTitle: string | null; primaryFunction: string | null; highestLevelReached: string | null }

/** The role and levels a member is searching for: the role they named, else where they come from; their level and one below. */
export function searchRole(p: PlannerProfile): { roleKey: string; label: string; bands: Band[] } | null {
  const roleKey = (p.targetRoleType ? roleForTitle(p.targetRoleType) : null) ?? detectSourceRole({ title: p.resumeLatestJobTitle, primaryFunction: p.primaryFunction })
  const role = roleKey ? ROLES.get(roleKey) : null
  if (!role) return null
  const band = memberBand(p.highestLevelReached)
  const bands: Band[] = band ? [...new Set([band, BANDS[Math.max(0, BANDS.indexOf(band) - 1)]])] : ['IC', 'MANAGER']
  return { roleKey: role.key, label: role.label, bands }
}

/** Open roles by metro for one role and set of levels. Shared across server instances for six hours (nightly data). */
const openByMetro = unstable_cache(
  async (roleKey: string, bands: string[]): Promise<Record<string, number>> => {
    const rows = await prisma.pivotMarketStat.findMany({
      where: { roleKey, band: { in: bands }, geo: { in: METRO_GEOS } },
      select: { geo: true, openNow: true },
    })
    const out: Record<string, number> = {}
    for (const r of rows) out[r.geo.slice(2)] = (out[r.geo.slice(2)] ?? 0) + r.openNow
    return out
  },
  ['relocation-planner-open-v1'],
  // The nightly rebuild clears the tag (cron/pivot-market), so a new count shows the same morning.
  { revalidate: 6 * 3600, tags: [MARKET_STATS_TAG] },
)

export interface RelocationPlannerData {
  /** Where costs are compared from ("Boston, MA"), or null when we cannot place the member. */
  homeName: string | null
  roleLabel: string | null
  places: PlannerPlace[]
  partner: { name: string; joined: boolean; sharesWork: boolean; roleLabel: string | null } | null
}

export async function loadRelocationPlanner(candidateId: string): Promise<RelocationPlannerData> {
  const [profile, p] = await Promise.all([
    prisma.candidateProfile.findUniqueOrThrow({ where: { id: candidateId }, select: PROFILE_SELECT }),
    loadPartnership(candidateId),
  ])
  const otherId = p?.link.joined ? (p.role === 'owner' ? p.link.partnerId : p.link.ownerId) : null
  const sharesWork = !!otherId && !!p?.link.shareJobsPay
  const [catalog, other] = await Promise.all([
    getAreaCatalog(),
    sharesWork && otherId ? prisma.candidateProfile.findUnique({ where: { id: otherId }, select: PROFILE_SELECT }) : Promise.resolve(null),
  ])
  const area = resolveArea({ city: profile.currentCity, state: profile.currentState }, catalog)
  const home = area.metro || area.state ? costsFor({ metroCode: area.metro?.code, stateFips: area.state?.code }) : null
  const homeName = home && (area.metro || area.state) ? shortName(home.name) : null
  const mine = searchRole(profile)
  const theirs = other ? searchRole(other) : null
  const [you, them] = await Promise.all([
    mine ? openByMetro(mine.roleKey, mine.bands).catch(() => ({}) as Record<string, number>) : Promise.resolve({} as Record<string, number>),
    theirs ? openByMetro(theirs.roleKey, theirs.bands).catch(() => ({}) as Record<string, number>) : Promise.resolve(null),
  ])
  const homeSt = stateCode(profile.currentState)
  const nearStates = new Set(homeSt ? [homeSt, ...(STATE_NEIGHBORS[homeSt] ?? [])] : [])
  const added = new Set((readSearchExpansion(profile.searchExpansion).cities ?? []).map((c) => c.name))

  const places: PlannerPlace[] = METROS.filter((m) => m.cbsa !== area.metro?.code).map((m) => {
    const town = metroTown(m.name)
    const to = costsFor({ metroCode: m.cbsa })
    const toMetro = to && to.name !== 'United States' ? to : null
    const name = `${town.city}, ${town.st}`
    return {
      cbsa: m.cbsa,
      name,
      st: town.st,
      states: town.states,
      you: you[m.cbsa] ?? 0,
      them: them ? (them[m.cbsa] ?? 0) : null,
      buys: home?.rpp && toMetro?.rpp ? Math.round((home.rpp / toMetro.rpp - 1) * 100) : null,
      rentPct: home && toMetro ? pctDiff(home.rent, toMetro.rent) : null,
      homePct: home && toMetro ? pctDiff(home.home, toMetro.home) : null,
      program: PROGRAMS.get(m.cbsa) ?? null,
      near: town.states.some((s) => nearStates.has(s)),
      searchValue: `${name}|${town.st}`,
      added: added.has(name),
    }
  })

  const partnerName = p ? (p.role === 'owner' ? (p.partnerFirstName ?? p.link.partnerName) : p.ownerFirstName) : null
  captureServerEvent(candidateId, 'relocation_planner_viewed', {
    roleKey: mine?.roleKey ?? null,
    places: places.filter((x) => x.you > 0).length,
    partnered: !!p?.link.joined,
    partnerShares: sharesWork,
    hasHome: !!homeName,
  })
  return {
    homeName,
    roleLabel: mine?.label ?? null,
    places,
    partner: p && partnerName ? { name: partnerName, joined: p.link.joined, sharesWork, roleLabel: theirs?.label ?? null } : null,
  }
}
