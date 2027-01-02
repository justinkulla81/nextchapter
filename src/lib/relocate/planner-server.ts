import 'server-only'
import { unstable_cache } from 'next/cache'
import { prisma } from '@/lib/prisma'
import { captureServerEvent } from '@/lib/posthog/server'
import { ROLES, detectSourceRole, roleForTitle, titleVariants } from '@/lib/pivots/pivot-map'
import { boardListingFitBucketScorer } from '@/lib/jobs/job-fit-bucket'
import { loadMemberMarketRows, type BoardRankRow } from '@/lib/jobs/board-shortlist'
import { metroPlace } from '@/lib/jobs/metro-region'
import { resolveCandidateOccupation } from '@/lib/careers/candidate-occupation'
import { BANDS, memberBand, type Band } from '@/lib/pivots/scoring'
import { stateCode } from '@/lib/pivots/load'
import { metroGeo } from '@/lib/pivots/market-stats'
import { METROS } from '@/lib/jobs/metro-region'
import { costsFor, pctDiff } from '@/lib/market/area-costs'
import { getAreaCatalog } from '@/lib/careers/local-pay-server'
import { resolveArea } from '@/lib/careers/area'
import { loadPartnership } from '@/lib/partner-search/partner'
import { readSearchExpansion, STATE_NEIGHBORS } from '@/lib/profile/search-expansion'
import { RELOCATE_PROGRAMS } from './programs'
import { MIN_OPEN, homeLabel, metroTown, newestByMetro, programsByMetro, standOutOf, type PlannerPlace } from './planner'

// The relocation planner's data: every covered metro area (metro-regions.json, 175) with the member's open roles there,
// what their pay buys against home, and the program a job seeker can use. Open roles come from the nightly market
// snapshot (PivotMarketStat, geography 'M:<cbsa>'), never from the job board itself: one read of one role's metro rows,
// at most 175 metros x 2 levels (~350 narrow rows, ~25 KB), held six hours in the shared data cache.
// Where you'd stand out: the member's résumé against the 25 newest openings for their role in each metro, scored in memory
// on the shared board (loadMemberMarketRows: no database read of its own), and BLS employment for their occupation per
// metro (OccupationWage, at most 175 narrow rows per occupation, held a day).

const CBSA_OF_COUNTY = new Map(METROS.flatMap((m) => m.counties.map((f) => [f, m.cbsa] as const)))
const PROGRAMS = programsByMetro(RELOCATE_PROGRAMS, (f) => CBSA_OF_COUNTY.get(f))
const METRO_GEOS = METROS.map((m) => metroGeo(m.cbsa))

const PROFILE_SELECT = {
  targetRoleType: true, resumeLatestJobTitle: true, primaryFunction: true, highestLevelReached: true,
  currentCity: true, currentState: true, searchExpansion: true,
} as const

// The fit score's inputs (FitCandidate) and the level window's (StageMember), for "Where you'd stand out".
const FIT_SELECT = {
  ...PROFILE_SELECT,
  secondaryFunction: true, levelRankScore: true, remotePreference: true, openToRelocation: true, targetCompMin: true,
  compFlexible: true, targetFunction: true, resumeKeywords: true, confirmedSkillsHave: true, certifications: true,
  skillLevels: true, yearsExperience: true, industryContext: true, secondaryIndustryContext: true, targetIndustries: true,
  hasJD: true, hasMD: true, hasDO: true, targetCompanySize: true, priorityMaxComp: true, priorityWorkLife: true,
  priorityBrandName: true, priorityMission: true, isPivoting: true,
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
export const openByMetro = unstable_cache(
  async (roleKey: string, bands: string[]): Promise<Record<string, number>> => {
    const rows = await prisma.pivotMarketStat.findMany({
      where: { roleKey, band: { in: bands }, geo: { in: METRO_GEOS } },
      select: { geo: true, openNow: true },
    })
    // Nothing counted yet (no metro rows) is not held: throwing keeps it out of the cache, and the caller reads it as none.
    if (rows.length === 0) throw new Error('No metro counts for this role yet')
    const out: Record<string, number> = {}
    for (const r of rows) out[r.geo.slice(2)] = (out[r.geo.slice(2)] ?? 0) + r.openNow
    return out
  },
  ['relocation-planner-open-v2'],
  // Nightly data; an hour keeps a new count to the same morning without the cron clearing a tag.
  { revalidate: 3600 },
)

/** People employed in an occupation (6-digit SOC) by metro, from BLS OEWS. Shared a day (yearly data). */
const employmentByMetro = unstable_cache(
  async (soc6: string): Promise<Record<string, number>> => {
    const rows = await prisma.occupationWage.findMany({
      where: { soc6, areaType: 'METRO', areaCode: { in: METROS.map((m) => m.cbsa) } },
      select: { areaCode: true, employment: true },
    })
    return Object.fromEntries(rows.filter((r) => r.employment).map((r) => [r.areaCode, r.employment!]))
  },
  ['relocation-planner-employment-v1'],
  { revalidate: 24 * 3600 },
)

// The newest openings per metro for a role, worked out once per board snapshot (the shared rows array) and role.
const samples = new WeakMap<BoardRankRow[], Map<string, Map<string, BoardRankRow[]>>>()
function roleSamples(rows: BoardRankRow[], roleKey: string): Map<string, BoardRankRow[]> {
  let byRole = samples.get(rows)
  if (!byRole) samples.set(rows, (byRole = new Map()))
  const hit = byRole.get(roleKey)
  if (hit) return hit
  const re = ROLES.get(roleKey)?.titles
  const out = re ? newestByMetro(rows, (t) => titleVariants(t).some((v) => re.test(v)), (loc) => metroPlace(loc)?.cbsa ?? null) : new Map()
  byRole.set(roleKey, out)
  return out
}

type FitProfile = Awaited<ReturnType<typeof loadFitProfile>>
const loadFitProfile = (id: string) => prisma.candidateProfile.findUniqueOrThrow({ where: { id }, select: FIT_SELECT })

/**
 * For each metro, how many of the newest openings for the member's role fit them strongly, scored as if they lived
 * there (so the place gate does not count against a move), and the employer with the most of them.
 */
async function standOutByMetro(profile: FitProfile, roleKey: string): Promise<Map<string, ReturnType<typeof standOutOf>>> {
  const rows = await loadMemberMarketRows(profile)
  const out = new Map<string, ReturnType<typeof standOutOf>>()
  for (const [cbsa, sample] of roleSamples(rows, roleKey)) {
    const m = METROS.find((x) => x.cbsa === cbsa)
    if (!m) continue
    const town = metroTown(m.name)
    const fit = boardListingFitBucketScorer({
      ...profile,
      currentCity: town.city,
      currentState: town.st,
      remotePreference: profile.remotePreference === 'remote' ? null : profile.remotePreference,
    })
    out.set(cbsa, standOutOf(sample, (r) => fit(r) === 'strong'))
  }
  return out
}

/** A read that gives up after `ms`, so a cold board never holds the page: the planner shows without stand-out. */
const within = <T,>(ms: number, p: Promise<T>, fallback: T): Promise<T> =>
  Promise.race([p.catch(() => fallback), new Promise<T>((r) => setTimeout(() => r(fallback), ms))])

export interface RelocationPlannerData {
  /** Where costs are compared from ("Boston, MA"), or null when we cannot place the member. */
  homeName: string | null
  roleLabel: string | null
  places: PlannerPlace[]
  partner: { name: string; joined: boolean; sharesWork: boolean; roleLabel: string | null } | null
  /** The cities in the member's search, as setSearchExpansion names them. */
  cities: { name: string; state: string }[]
  /** The month they plan to move by ("2027-03"), or null. */
  moveBy: string | null
  /** Whether "Where you'd stand out" could be worked out (false: board not loaded in time, or no role). */
  standOut: boolean
}

export async function loadRelocationPlanner(candidateId: string): Promise<RelocationPlannerData> {
  const [profile, p] = await Promise.all([
    loadFitProfile(candidateId),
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
  const homeName = home && (area.metro || area.state) ? homeLabel(home.name, !!area.metro) : null
  const mine = searchRole(profile)
  const theirs = other ? searchRole(other) : null
  const [you, them, stand, employed] = await Promise.all([
    mine ? openByMetro(mine.roleKey, mine.bands).catch(() => ({}) as Record<string, number>) : Promise.resolve({} as Record<string, number>),
    theirs ? openByMetro(theirs.roleKey, theirs.bands).catch(() => ({}) as Record<string, number>) : Promise.resolve(null),
    mine ? within(4000, standOutByMetro(profile, mine.roleKey), null) : Promise.resolve(null),
    within(
      3000,
      resolveCandidateOccupation(candidateId).then((o) => (o.status === 'resolved' ? employmentByMetro(o.socCode.slice(0, 7)) : null)),
      null,
    ),
  ])
  const homeSt = stateCode(profile.currentState)
  const nearStates = new Set(homeSt ? [homeSt, ...(STATE_NEIGHBORS[homeSt] ?? [])] : [])
  const expansion = readSearchExpansion(profile.searchExpansion)
  const added = new Set((expansion.cities ?? []).map((c) => c.name))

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
      ...(() => {
        const so = stand?.get(m.cbsa)
        const open = you[m.cbsa] ?? 0
        const people = employed?.[m.cbsa]
        return {
          strong: so?.strong ?? 0,
          sampled: so?.sampled ?? 0,
          employer: so?.employer ?? null,
          perOpening: people && open >= MIN_OPEN ? Math.round(people / open) : null,
        }
      })(),
    }
  })

  const partnerName = p ? (p.role === 'owner' ? (p.partnerFirstName ?? p.link.partnerName) : p.ownerFirstName) : null
  captureServerEvent(candidateId, 'relocation_planner_viewed', {
    roleKey: mine?.roleKey ?? null,
    places: places.filter((x) => x.you > 0).length,
    partnered: !!p?.link.joined,
    partnerShares: sharesWork,
    hasHome: !!homeName,
    standOut: !!stand,
    standOutPlaces: stand ? [...stand.values()].filter((x) => x.strong > 0).length : 0,
  })
  return {
    homeName,
    roleLabel: mine?.label ?? null,
    places,
    partner: p && partnerName ? { name: partnerName, joined: p.link.joined, sharesWork, roleLabel: theirs?.label ?? null } : null,
    cities: (expansion.cities ?? []).map((c) => ({ name: c.name, state: c.state })),
    moveBy: expansion.moveBy ?? null,
    standOut: !!stand,
  }
}
