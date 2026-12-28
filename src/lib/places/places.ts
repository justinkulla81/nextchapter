import 'server-only'
import { createHash } from 'node:crypto'
import { cache } from 'react'
import { Prisma } from '@prisma/client'
import { unstable_cache } from 'next/cache'
import { prisma } from '@/lib/prisma'
import { heavy, memoTtl, retryOnPoolTimeout, sharedLoad } from '@/lib/db/heavy'
import { readBoardFigure } from '@/lib/jobs/stored-board-figures'

// County and city lists change rarely; kept on the instance so a crawl does not query them for every page (it once exhausted the connection pool).
// A day: Census places do not change between yearly refreshes, and every instance re-read each state's list (~1,500 rows) four times a day.
const PLACES_TTL = 24 * 3600_000
/** Census places change once a year at most: a state's shared city list is kept a week (10M rows were read in the week to 2026-12-28). */
const PLACES_SHARED_SEC = 7 * 24 * 3600
import { PUBLIC_JOB_LIVE_SQL, PUBLIC_JOB_STATIC_SQL } from '@/lib/jobs/public-job-page-server'
import { boardCountyKeys } from '@/lib/workforce/board-area'
import { areaPlaces, countyKey, placeKey } from '@/lib/workforce/places'
import { employerSlug } from '@/lib/seo/employer-slug'
import { ALL_STATE_CODES } from '@/lib/seo/states'
import { getStateBoards, slugify, type PublicBoard } from '@/lib/seo/workforce-pages'
import { TWELVE_MONTHS_MS, TWENTY_FOUR_MONTHS_MS, getPublicNotices, type PublicNotice } from '@/lib/warn/layoff-pages'

// Public place pages: /places/<state>, /places/<state>/county/<county>, /places/<state>/city/<city>.
// One page per place, built from tables we already hold: Census/ACS and BLS (GeoArea, CountyLabor),
// IPEDS colleges, CareerOneStop boards and job centers, the WARN record, and the live public job board.
// A city page exists only when it has something of its own to say (CITY_BAR below); every county and
// state has one.

/** A county below this population needs a city page of its own in it to be offered to search engines. */
export const COUNTY_MIN_POPULATION = 25_000

/**
 * Whether a county page is offered to search engines (indexable, in the sitemap). Every county keeps a page, but a
 * small rural county with no city that passes the city bar has little of its own: the audit (scripts/seo/page-quality.py)
 * found 8 of 30 sampled county pages under 250 words, all of them this kind. They render noindex, follow.
 */
export function meetsCountyBar(population: number | null, qualifyingCities: number): boolean {
  return qualifyingCities >= 1 || (population ?? 0) >= COUNTY_MIN_POPULATION
}

/**
 * A county page with a layoff notice of its own in the last 12 months is offered to search engines whatever its size: "layoffs in
 * <county>" is searched after a closure, and the page then holds real, recent filings, which a small rural county's page otherwise lacks.
 */
export function countyIndexable(population: number | null, qualifyingCities: number, recentNotices: number): boolean {
  return recentNotices >= 1 || meetsCountyBar(population, qualifyingCities)
}

/** Open public roles a city needs before it gets a page on jobs alone. */
export const CITY_MIN_JOBS = 3

const CENSUS_SUFFIX = /\s+(city and borough|city|town|village|cdp|borough|municipality|township|plantation|comunidad|zona urbana)$/i

/** "Bay Minette city" → "Bay Minette". */
export function cityDisplayName(name: string): string {
  return name
    .replace(/\s+\(balance\)$/i, '')
    .replace(/\s+(consolidated|metro(?:politan)?|unified) government$/i, '')
    .replace(CENSUS_SUFFIX, '')
    .trim()
}

/**
 * The key a job, filing or office gives a city whose Census key is longer. "Oklahoma City city" has the key
 * "oklahoma city", but "Oklahoma City, OK" goes through placeKey as "oklahoma"; "Nashville-Davidson metropolitan
 * government" is filed as just "Nashville". Null when there is no shorter spelling, or when another place in the state
 * owns the shorter key.
 */
function shortCityKey(p: { key: string; name: string }, taken: Set<string>): string | null {
  const shorter = p.key.endsWith(' city') ? p.key.slice(0, -' city'.length) : p.name.includes('-') ? placeKey(p.name.split('-')[0]) : ''
  return shorter && shorter !== p.key && !taken.has(shorter) ? shorter : null
}

// ---------------------------------------------------------------------------------------------
// Counties

export interface County {
  fips: string
  state: string
  name: string
  slug: string
  population: number | null
  laborForce: number | null
  unemploymentRate: number | null
  unemploymentRatePrior: number | null
  asOf: string | null
  medianHouseholdIncome: number | null
  perCapitaIncome: number | null
  whiteCollarShare: number | null
  wcUnemploymentEst: number | null
  bcUnemploymentEst: number | null
  higherEdCount: number
  higherEdEnrollmentEst: number
  builtAt: Date | null
}

const COUNTY_SELECT = {
  id: true, state: true, name: true, population: true, laborForce: true, unemploymentRate: true, unemploymentRatePrior: true,
  unemploymentAsOf: true, medianHouseholdIncome: true, perCapitaIncome: true, whiteCollarShare: true, wcUnemploymentEst: true,
  bcUnemploymentEst: true, higherEdCount: true, higherEdEnrollmentEst: true, dataBuiltAt: true,
} satisfies Prisma.GeoAreaSelect

/** A state's county rows (alphabetical) as pages: a slug unique within the state. */
function toCounties(rows: Prisma.GeoAreaGetPayload<{ select: typeof COUNTY_SELECT }>[]): County[] {
  const count = new Map<string, number>()
  for (const r of rows) count.set(slugify(r.name), (count.get(slugify(r.name)) ?? 0) + 1)
  return rows.map((r) => ({
    fips: r.id, state: r.state, name: r.name,
    slug: (count.get(slugify(r.name)) ?? 0) > 1 ? `${slugify(r.name)}-${r.id}` : slugify(r.name),
    population: r.population, laborForce: r.laborForce, unemploymentRate: r.unemploymentRate, unemploymentRatePrior: r.unemploymentRatePrior,
    asOf: r.unemploymentAsOf, medianHouseholdIncome: r.medianHouseholdIncome, perCapitaIncome: r.perCapitaIncome,
    whiteCollarShare: r.whiteCollarShare, wcUnemploymentEst: r.wcUnemploymentEst, bcUnemploymentEst: r.bcUnemploymentEst,
    higherEdCount: r.higherEdCount, higherEdEnrollmentEst: r.higherEdEnrollmentEst, builtAt: r.dataBuiltAt,
  }))
}

/** Every county in a state, alphabetical, with a slug unique within the state. */
export const getStateCounties = memoTtl(PLACES_TTL, (state: string) => state, (state: string) => sharedLoad(`state-counties:${state}`, PLACES_TTL / 1000, () => retryOnPoolTimeout(async (): Promise<County[]> => {
  const rows = await prisma.geoArea.findMany({ where: { level: 'COUNTY', state }, select: COUNTY_SELECT, orderBy: { name: 'asc' } })
  return toCounties(rows)
})))

/** Every county in every state, in one query (the sitemap: 51 queries at once would exhaust the connection pool). */
export async function getAllCounties(): Promise<Map<string, County[]>> {
  const rows = await prisma.geoArea.findMany({ where: { level: 'COUNTY' }, select: COUNTY_SELECT, orderBy: [{ state: 'asc' }, { name: 'asc' }] })
  const byState = new Map<string, typeof rows>()
  for (const r of rows) byState.set(r.state, [...(byState.get(r.state) ?? []), r])
  return new Map([...byState].map(([state, list]) => [state, toCounties(list)]))
}

export interface StateArea {
  code: string
  name: string
  population: number | null
  laborForce: number | null
  unemploymentRate: number | null
  unemploymentRatePrior: number | null
  asOf: string | null
  medianHouseholdIncome: number | null
  whiteCollarShare: number | null
  higherEdCount: number
  higherEdEnrollmentEst: number
}

export const getStateArea = cache(async (state: string): Promise<StateArea | null> => {
  const r = await prisma.geoArea.findFirst({ where: { level: 'STATE', state } })
  if (!r) return null
  return {
    code: state, name: r.name, population: r.population, laborForce: r.laborForce, unemploymentRate: r.unemploymentRate,
    unemploymentRatePrior: r.unemploymentRatePrior, asOf: r.unemploymentAsOf, medianHouseholdIncome: r.medianHouseholdIncome,
    whiteCollarShare: r.whiteCollarShare, higherEdCount: r.higherEdCount, higherEdEnrollmentEst: r.higherEdEnrollmentEst,
  }
})

// ---------------------------------------------------------------------------------------------
// Cities

export interface CityPlace {
  id: string
  state: string
  name: string
  slug: string
  /** placeKey of the Census name: how filings, jobs and centers spell it. */
  key: string
  population: number | null
  county: string | null
  lat: number
  lon: number
}

/** Census places in a state (not county subdivisions), one per name key — the biggest wins a shared name. */
export const getStateCityPlaces = memoTtl(PLACES_TTL, (state: string) => state, (state: string) => sharedLoad(`state-city-places:${state}`, PLACES_SHARED_SEC, () => retryOnPoolTimeout(async (): Promise<CityPlace[]> => {
  const rows = await prisma.geoPlace.findMany({
    where: { state, NOT: { name: { endsWith: 'CCD' } } },
    select: { id: true, state: true, name: true, nameKey: true, population: true, county: true, lat: true, lon: true },
    orderBy: [{ population: { sort: 'desc', nulls: 'last' } }, { name: 'asc' }],
  })
  const seen = new Set<string>()
  const slugs = new Set<string>()
  const out: CityPlace[] = []
  for (const r of rows) {
    if (seen.has(r.nameKey)) continue
    seen.add(r.nameKey)
    const name = cityDisplayName(r.name)
    let slug = slugify(name)
    if (!slug) continue
    if (slugs.has(slug)) slug = `${slug}-${slugify(r.county ?? r.id)}`
    if (slugs.has(slug)) continue
    slugs.add(slug)
    out.push({ id: r.id, state: r.state, name, slug, key: r.nameKey, population: r.population, county: r.county, lat: r.lat, lon: r.lon })
  }
  return out
})))

// ---------------------------------------------------------------------------------------------
// Jobs, job centers, colleges

const jobsWhere = (extra: Prisma.Sql) => Prisma.sql`WHERE ${PUBLIC_JOB_STATIC_SQL} AND ${PUBLIC_JOB_LIVE_SQL} ${extra}`

/** Open public roles: for each state its total, and the count for each city (placeKey), from one scan of the board. */
export type JobAggregate = [state: string, total: number, cities: [key: string, n: number][]][]

/** One scan of the board (up to two minutes). Run by the cron /api/cron/board-figures, not by a page. */
export async function loadJobAggregate(): Promise<JobAggregate> {
  const rows = await prisma.$queryRaw<{ st: string; city: string | null; n: number }[]>`
    SELECT "locationState" AS st, lower("locationCity") AS city, count(*)::int AS n
    FROM "ExclusiveJobPosting"
    ${jobsWhere(Prisma.sql`AND "locationState" IS NOT NULL`)}
    GROUP BY 1, 2`
  const by = new Map<string, { total: number; cities: Map<string, number> }>()
  for (const r of rows) {
    const e = by.get(r.st) ?? { total: 0, cities: new Map<string, number>() }
    e.total += r.n
    const k = r.city ? placeKey(r.city) : ''
    if (k) e.cities.set(k, (e.cities.get(k) ?? 0) + r.n)
    by.set(r.st, e)
  }
  return [...by].map(([st, e]) => [st, e.total, [...e.cities]])
}

// One scan of the board serves every place page: a state's job counts used to be a scan each, and Texas's timed out (the
// database's statement timeout) while crawlers asked for county and city pages. The scan now runs in the cron
// /api/cron/board-figures and its result is stored (BoardFigure); a page reads the stored row, and the instance rebuilds it into
// maps once per ten minutes. The live scan, through heavy(), only runs when no row exists yet.
const cachedJobAggregate = unstable_cache(
  async () => (await readBoardFigure<JobAggregate>('places-job-aggregate')) ?? heavy(loadJobAggregate),
  ['places-job-aggregate-v2'],
  { revalidate: 600 },
)
const sharedJobAggregate = memoTtl(
  10 * 60_000,
  () => '*',
  async () => new Map((await cachedJobAggregate()).map(([st, total, cities]) => [st, { total, cities: new Map(cities) }] as const)),
)
const getJobAggregate = cache(() => sharedJobAggregate())

/** Open public roles by city key for one state, or every state when none is given. */
const getJobCounts = cache(async (state: string | null): Promise<Map<string, Map<string, number>>> => {
  const all = await getJobAggregate()
  const out = new Map<string, Map<string, number>>()
  for (const [st, e] of all) if (!state || st === state) out.set(st, e.cities)
  return out
})

const getStateJobTotal = cache(async (state: string): Promise<number> => (await getJobAggregate()).get(state)?.total ?? 0)

export interface PlaceCenter { id: string; name: string; kind: string | null; city: string | null; phone: string | null; hours: string | null; detailsUrl: string | null; boardId: string | null; countyFips: string | null; state: string }
export interface PlaceCollege { id: string; name: string; city: string | null; sector: number | null; size: number | null; website: string | null; countyFips: string | null; state: string; href: string | null }

const loadCenters = cache(async (state: string | null): Promise<PlaceCenter[]> => {
  // Kept a day in the shared data cache (owner decision 2026-11-17, Supabase egress): every cold instance re-read the state's centers.
  const rows = await sharedLoad(`place-centers-v1:${state ?? 'all'}`, 24 * 3600, () => prisma.americanJobCenter.findMany({
    where: state ? { state } : {},
    select: { id: true, name: true, centerType: true, city: true, phone: true, hours: true, detailsUrl: true, workforceBoardId: true, countyFips: true, state: true },
    orderBy: [{ city: 'asc' }, { name: 'asc' }],
  }), { reviveDates: false })
  return rows.map((r) => ({ id: r.id, name: r.name, kind: r.centerType, city: r.city, phone: r.phone, hours: r.hours, detailsUrl: r.detailsUrl, boardId: r.workforceBoardId, countyFips: r.countyFips, state: r.state }))
})

const loadColleges = cache(async (state: string | null): Promise<PlaceCollege[]> => {
  const rows = await sharedLoad(`place-colleges-v1:${state ?? 'all'}`, 24 * 3600, () => prisma.localCollege.findMany({
    where: { ...(state ? { state } : {}), sector: { in: [1, 2, 4, 5] } },
    select: { id: true, name: true, city: true, sector: true, size: true, website: true, countyFips: true, state: true },
    orderBy: [{ size: { sort: 'desc', nulls: 'last' } }, { name: 'asc' }],
  }), { reviveDates: false })
  // The college's own page; the listing module imports this one, so it loads lazily.
  let slugs = new Map<string, string>()
  if (state) {
    const { getStateCollegeListings } = await import('@/lib/seo/college-pages')
    slugs = new Map((await getStateCollegeListings(state)).map((l) => [l.unitid, l.slug]))
  }
  const { areaSlug, collegePath } = await import('@/lib/seo/college-bar')
  return rows.map((r) => ({ ...r, href: state && slugs.has(r.id) ? collegePath(areaSlug(state), slugs.get(r.id)!) : null }))
})

// ---------------------------------------------------------------------------------------------
// Layoffs (WARN)

const cutoff12 = () => Date.now() - TWELVE_MONTHS_MS
const cutoff24 = () => Date.now() - TWENTY_FOUR_MONTHS_MS

const isCountyPlace = (p: string | null): p is string => !!p && /\s(County|Parish)$/i.test(p)

/**
 * Which county and/or city a notice's "place" text names. States write it three ways: "Harris County", "Jefferson County -
 * Louisville" (both), or a bare name ("Boone", "Louisville") that is a city when the state has a city of that name and a
 * county otherwise.
 */
export function noticeAreas(place: string | null, cityKeys: Set<string>): { county: string | null; city: string | null } {
  if (!place) return { county: null, city: null }
  const both = place.match(/^(.+?)\s+(?:County|Parish)\s*[-–,]\s*(.+)$/i)
  if (both) return { county: both[1], city: both[2] }
  if (isCountyPlace(place)) return { county: place, city: null }
  return cityKeys.has(placeKey(place)) ? { county: null, city: place } : { county: place, city: null }
}

/** `${state}|${countyKey}` for every county that a WARN notice in the last 12 months names as its place (the sitemap's cheap test). */
export async function getCountiesWithRecentNotices(): Promise<Set<string>> {
  const out = new Set<string>()
  for (const n of await getPublicNotices()) {
    if (n.noticeDate.getTime() < cutoff12() || !isCountyPlace(n.place)) continue
    out.add(`${n.state}|${countyKey(n.place)}`)
  }
  return out
}

/** A notice's county and city: the filing's own place text, plus the city on the site address when the filing names only a county. */
export function noticeAreasOf(n: Pick<PublicNotice, 'place' | 'city'>, cityKeys: Set<string>): { county: string | null; city: string | null } {
  const a = noticeAreas(n.place, cityKeys)
  if (!a.city && n.city && cityKeys.has(placeKey(n.city))) return { ...a, city: n.city }
  return a
}

export interface LayoffStats { notices: number; workers: number; employers: number }
export function layoffStats(notices: PublicNotice[]): LayoffStats {
  const recent = notices.filter((n) => n.noticeDate.getTime() >= cutoff12())
  return { notices: recent.length, workers: recent.reduce((s, n) => s + (n.workers ?? 0), 0), employers: new Set(recent.map((n) => n.slug)).size }
}

// ---------------------------------------------------------------------------------------------
// City index: the cities in a state that pass the bar, with what each has

export interface CityEntry {
  state: string
  slug: string
  name: string
  population: number | null
  county: string | null
  jobs: number
  notices: number
  workers: number
  centers: number
  colleges: number
}

function buildCityEntries(
  places: CityPlace[], jobs: Map<string, number>, notices: PublicNotice[], centers: PlaceCenter[], colleges: PlaceCollege[],
): CityEntry[] {
  const byKey = new Map(places.map((p) => [p.key, p]))
  const keySet = new Set(byKey.keys())
  // "Oklahoma City", "Salt Lake City", "Kansas City": the big ones the job board spells without the suffix.
  const aliasOf = new Map<string, string>()
  const aliasFor = new Map<string, string>()
  for (const p of places) {
    const short = shortCityKey(p, keySet)
    if (short && !aliasOf.has(short)) { aliasOf.set(short, p.key); aliasFor.set(p.key, short) }
  }
  const canon = (k: string) => (byKey.has(k) ? k : aliasOf.get(k) ?? k)
  const tally = new Map<string, { notices: number; workers: number; centers: number; colleges: number }>()
  const at = (k: string) => tally.get(k) ?? tally.set(k, { notices: 0, workers: 0, centers: 0, colleges: 0 }).get(k)!
  const c24 = cutoff24()
  for (const n of notices) {
    if (n.noticeDate.getTime() < c24) continue
    const city = noticeAreasOf(n, keySet).city
    if (!city) continue
    const k = canon(placeKey(city))
    if (!byKey.has(k)) continue
    const t = at(k)
    t.notices++
    t.workers += n.workers ?? 0
  }
  for (const c of centers) if (c.city && byKey.has(canon(placeKey(c.city)))) at(canon(placeKey(c.city))).centers++
  for (const c of colleges) if (c.city && byKey.has(canon(placeKey(c.city)))) at(canon(placeKey(c.city))).colleges++
  const out: CityEntry[] = []
  for (const p of places) {
    const t = tally.get(p.key)
    const j = (jobs.get(p.key) ?? 0) + (aliasFor.has(p.key) ? jobs.get(aliasFor.get(p.key)!) ?? 0 : 0)
    const passes = j >= CITY_MIN_JOBS || (t && (t.notices > 0 || t.centers > 0 || t.colleges > 0))
    if (!passes) continue
    out.push({ state: p.state, slug: p.slug, name: p.name, population: p.population, county: p.county, jobs: j, notices: t?.notices ?? 0, workers: t?.workers ?? 0, centers: t?.centers ?? 0, colleges: t?.colleges ?? 0 })
  }
  return out
}

const byActivity = (a: CityEntry, b: CityEntry) => b.jobs + b.notices * 5 - (a.jobs + a.notices * 5) || (b.population ?? 0) - (a.population ?? 0) || a.name.localeCompare(b.name)

async function loadStateCities(state: string): Promise<CityEntry[]> {
  const [places, jobs, notices, centers, colleges] = await Promise.all([
    getStateCityPlaces(state), getJobCounts(state), getPublicNotices(), loadCenters(state), loadColleges(state),
  ])
  return buildCityEntries(places, jobs.get(state) ?? new Map(), notices.filter((n) => n.state === state), centers, colleges).sort(byActivity)
}
const sharedStateCities = memoTtl(10 * 60_000, (state: string) => state, loadStateCities)
/** The cities in a state that have a page, most active first. */
export const getStateCities = cache((state: string) => sharedStateCities(state))

/** Every state's cities with a page, for the sitemap. */
export async function getAllCityEntries(): Promise<CityEntry[]> {
  const [jobs, notices, centers, colleges] = await Promise.all([getJobCounts(null), getPublicNotices(), loadCenters(null), loadColleges(null)])
  const out: CityEntry[] = []
  for (const state of ALL_STATE_CODES) {
    const places = await getStateCityPlaces(state)
    out.push(...buildCityEntries(places, jobs.get(state) ?? new Map(), notices.filter((n) => n.state === state), centers.filter((c) => c.state === state), colleges.filter((c) => c.state === state)))
  }
  return out
}

// ---------------------------------------------------------------------------------------------
// Employers and jobs in a place

export interface PlaceEmployer { name: string; openRoles: number; href: string | null }
export interface PlaceJob { id: string; title: string; company: string; verifiedAt: Date | null }

/** Employers with the most open public roles in a state, optionally limited to some cities (lowercase spellings). */
async function loadTopHiringEmployers(state: string, cityNames: string[] | null, limit: number): Promise<PlaceEmployer[]> {
  const rows = await prisma.$queryRaw<{ name: string; n: number; cn: string | null; cid: string | null; linkable: boolean | null }[]>`
    SELECT g.name, g.n, c."canonicalNameNormalized" AS cn, c.id AS cid, (p."openNow" >= 3) AS linkable
    FROM (
      SELECT "companyName" AS name, "companyId" AS cid, count(*)::int AS n
      FROM "ExclusiveJobPosting"
      ${jobsWhere(Prisma.sql`AND "locationState" = ${state} ${cityNames ? Prisma.sql`AND lower("locationCity") = ANY(${cityNames})` : Prisma.empty}`)}
      GROUP BY 1, 2 ORDER BY n DESC, name LIMIT ${limit}
    ) g
    LEFT JOIN "Company" c ON c.id = g.cid
    LEFT JOIN "CompanyHiringProfile" p ON p."companyId" = c.id
    ORDER BY g.n DESC, g.name`
  return rows.map((r) => ({ name: r.name, openRoles: r.n, href: r.linkable && r.cn && r.cid ? `/employers/${employerSlug(r.cn, r.cid)}` : null }))
}

async function loadRecentJobs(state: string, cityNames: string[], limit: number): Promise<PlaceJob[]> {
  // The newest `limit` per city spelling, each read in the place index's own order (state, city, lastVerifiedAt DESC NULLS LAST, id),
  // then the newest of those: the same jobs, without reading and sorting every job in the city. One query over all the spellings read
  // them all: 115 ms on average, up to 26 s for a large city (#44 by database time in the 2026-11-17 statement stats; the organization
  // pages' area list had the same fix, #1575).
  const rows = await prisma.$queryRaw<{ id: string; title: string; company: string; at: Date | null }[]>`
    SELECT j.id, j.title, j.company, j.at FROM unnest(${cityNames}::text[]) AS s(city)
    CROSS JOIN LATERAL (
      SELECT id, title, "companyName" AS company, "lastVerifiedAt" AS at
      FROM "ExclusiveJobPosting"
      ${jobsWhere(Prisma.sql`AND "locationState" = ${state} AND lower("locationCity") = s.city`)}
      ORDER BY "lastVerifiedAt" DESC NULLS LAST, id LIMIT ${limit}
    ) j
    ORDER BY j.at DESC NULLS LAST, j.id LIMIT ${limit}`
  return rows.map((r) => ({ id: r.id, title: r.title, company: r.company, verifiedAt: r.at }))
}

const SIZE_LABEL: Record<string, string> = { MID_LARGE: '1,001–5,000 employees', LARGE: '5,001–20,000 employees', ENTERPRISE: '20,001–100,000 employees', MEGA: '100,000+ employees' }

export interface HqEmployer { name: string; size: string; href: string | null; employees: number | null }

const roundedCount = (n: number) => (n >= 10_000 ? Math.round(n / 1000) * 1000 : n >= 1000 ? Math.round(n / 100) * 100 : n)

/**
 * Large employers headquartered in a state (or a city in it). Ranked by a published employee count where we have one
 * (CompanyHeadcount: figure, year and source), then by the company directory's estimated size band.
 */
async function loadLargeEmployersHeadquartered(state: string, cityKeyNames: string[] | null, limit: number): Promise<HqEmployer[]> {
  const rows = await prisma.$queryRaw<{ name: string; band: string | null; cn: string; cid: string; linkable: boolean | null; emp: number | null; yr: number | null }[]>`
    SELECT c.name, c."sizeBand"::text AS band, c."canonicalNameNormalized" AS cn, c.id AS cid, (p."openNow" >= 3) AS linkable,
           hc.employees AS emp, hc."asOfYear" AS yr
    FROM "CompanyHq" h
    JOIN "Company" c ON c.id = h."companyId"
    LEFT JOIN "CompanyHiringProfile" p ON p."companyId" = c.id
    LEFT JOIN "CompanyHeadcount" hc ON hc."companyId" = c.id
    WHERE h.state = ${state} AND h.confidence IN ('high', 'medium')
      AND (c."sizeBand"::text IN ('MID_LARGE', 'LARGE', 'ENTERPRISE', 'MEGA') OR hc.employees >= 1000)
      ${cityKeyNames ? Prisma.sql`AND lower(h.city) = ANY(${cityKeyNames})` : Prisma.empty}
    ORDER BY hc.employees DESC NULLS LAST,
             array_position(ARRAY['MEGA','ENTERPRISE','LARGE','MID_LARGE'], c."sizeBand"::text), c.name
    LIMIT ${limit}`
  return rows.map((r) => ({
    name: r.name,
    employees: r.emp,
    size: r.emp ? `about ${roundedCount(r.emp).toLocaleString('en-US')} employees (${r.yr})` : SIZE_LABEL[r.band ?? ''] ?? '',
    href: r.linkable ? `/employers/${employerSlug(r.cn, r.cid)}` : null,
  }))
}

const key = (...parts: (string | number | string[] | null)[]) => parts.map((p) => (Array.isArray(p) ? p.join(',') : String(p))).join('|')
// A city's top employers are a scan of the board per place, and an instance only remembers them for ten minutes, so every cold instance
// re-ran the same query (about 90,000 calls). The data cache shares one result across instances for six hours, the same as a state's list.
const sharedTop = memoTtl(10 * 60_000, (a: string, b: string[] | null, c: number) => key(a, b, c), (a: string, b: string[] | null, c: number) =>
  sharedLoad(`places-top-hiring:${createHash('sha1').update(key(a, b, c)).digest('hex')}`, 6 * 60 * 60, () => heavy(() => storedCityTop(a, b ?? [], c))))

/**
 * A city's top hiring employers from the board-figures cron's row (org-city-top:<state>, buildOrgJobStats: same public-job rules, order and
 * links), when every spelling of the city that has open jobs is a big city stored there; the spellings' lists are added up. Else the live
 * count, which is cheap for a small city: the stored ones are the cities whose live count was a scan of thousands of jobs, up to 26 s.
 */
export async function storedCityTop(state: string, cityNames: string[], limit: number): Promise<PlaceEmployer[]> {
  type Stored = { name: string; n: number; cn: string | null; cid: string | null; linkable: boolean | null }
  // Every city's list, rebuilt twice a day (PlaceTopEmployers, buildOrgJobStats): the state's marker row says the build ran, and a
  // spelling with no row had no open jobs then. The live count below is only for a state the build has not covered lately.
  const built = await prisma.placeTopEmployers
    .findMany({ where: { state, city: { in: ['*', ...cityNames] } }, select: { city: true, employers: true, computedAt: true } })
    .catch(() => null)
  const marker = built?.find((r) => r.city === '*')
  if (built && marker && Date.now() - marker.computedAt.getTime() < PLACE_TOP_MAX_AGE_MS) {
    const lists = built.filter((r) => r.city !== '*').map((r) => (Array.isArray(r.employers) ? (r.employers as Stored[]) : []))
    return mergeCityTops(lists, limit).map((r) => ({ name: r.name, openRoles: r.n, href: r.linkable && r.cn && r.cid ? `/employers/${employerSlug(r.cn, r.cid)}` : null }))
  }
  const fig = cityNames.length ? await readBoardFigure<{ keep?: number; tops?: Record<string, Stored[]>; counts?: Record<string, number> }>(`org-city-top:${state}`).catch(() => null) : null
  const withJobs = cityNames.filter((c) => (fig?.counts?.[c] ?? 0) > 0)
  if (fig?.tops && fig.counts && (fig.keep ?? 0) >= limit && withJobs.length > 0 && withJobs.every((c) => fig.tops![c])) {
    return mergeCityTops(withJobs.map((c) => fig.tops![c]), limit).map((r) => ({ name: r.name, openRoles: r.n, href: r.linkable && r.cn && r.cid ? `/employers/${employerSlug(r.cn, r.cid)}` : null }))
  }
  return loadTopHiringEmployers(state, cityNames, limit)
}

/**
 * Whether the board-figures build covered this state lately (the '*' marker row), so a city with no stored row had no open jobs.
 * `stats` says the build also stored each city's counts (it does from 2026-12-28 on).
 */
async function areaBuild(state: string): Promise<{ fresh: boolean; stats: boolean }> {
  const marker = await prisma.placeTopEmployers.findUnique({ where: { state_city: { state, city: '*' } }, select: { computedAt: true, stats: true } }).catch(() => null)
  const fresh = !!marker && Date.now() - marker.computedAt.getTime() < PLACE_TOP_MAX_AGE_MS
  return { fresh, stats: fresh && marker?.stats != null }
}

export type AreaEmployerRow = { name: string; n: number; cn: string | null; cid: string | null; linkable: boolean | null }

/**
 * The employers hiring most across several cities (a county, a board's area), added up inside the database from the stored city lists:
 * `limit` rows leave it (~150 B each), not the lists. Each city keeps its top 30 (CITY_TOP_KEEP), so an employer below that in a city is
 * not counted there; it cannot be near the area's top. Null when the state has not been built lately: the caller counts live.
 */
export async function storedAreaEmployers(state: string, cities: string[], limit: number, opts: { namedOnly?: boolean } = {}): Promise<AreaEmployerRow[] | null> {
  if (!(await areaBuild(state)).fresh) return null
  return prisma.$queryRaw<AreaEmployerRow[]>`
    SELECT e->>'name' AS name, sum((e->>'n')::int)::int AS n, max(e->>'cn') AS cn, e->>'cid' AS cid, bool_or((e->>'linkable')::boolean) AS linkable
    FROM "PlaceTopEmployers" p, jsonb_array_elements(p.employers) e
    WHERE p.state = ${state} AND p.city = ANY(${cities}::text[])
      ${opts.namedOnly ? Prisma.sql`AND e->>'name' !~* '^(confidential|undisclosed|stealth)'` : Prisma.empty}
    GROUP BY e->>'name', e->>'cid'
    ORDER BY 2 DESC, 1 LIMIT ${limit}`
}

export interface AreaStats { tot: { n: number; entry: number; noexp: number; ai: number }; fns: { f: string; n: number }[] }

/** Open-job counts across several cities (total, entry level, no experience, AI skills, by function) from the stored city rows. Null when not built. */
export async function storedAreaStats(state: string, cities: string[]): Promise<AreaStats | null> {
  if (!(await areaBuild(state)).stats) return null
  const [row] = await prisma.$queryRaw<{ n: number; entry: number; noexp: number; ai: number; fns: { f: string; n: number }[] | null }[]>`
    WITH c AS MATERIALIZED (SELECT stats FROM "PlaceTopEmployers" WHERE state = ${state} AND city = ANY(${cities}::text[]) AND stats IS NOT NULL)
    SELECT COALESCE(sum((stats->>'n')::int), 0)::int AS n, COALESCE(sum((stats->>'entry')::int), 0)::int AS entry,
      COALESCE(sum((stats->>'noexp')::int), 0)::int AS noexp, COALESCE(sum((stats->>'ai')::int), 0)::int AS ai,
      (SELECT json_agg(t ORDER BY t.n DESC, t.f) FROM (
        SELECT x.key AS f, sum(x.value::int)::int AS n FROM c c2, jsonb_each_text(c2.stats->'fns') x GROUP BY 1
      ) t) AS fns
    FROM c`
  return row ? { tot: { n: row.n, entry: row.entry, noexp: row.noexp, ai: row.ai }, fns: row.fns ?? [] } : null
}

/** Older than this, the stored city lists are not used (the board-figures build runs twice a day; this is two days of failures). */
export const PLACE_TOP_MAX_AGE_MS = 48 * 3600_000

/** Adds up one city's stored lists (one per spelling) by employer, most open roles first, then by name, as the live count orders them. */
export function mergeCityTops<T extends { name: string; cid: string | null; n: number }>(lists: T[][], limit: number): T[] {
  const sum = new Map<string, T>()
  for (const list of lists) {
    for (const r of list) {
      const k = `${r.name}\u0000${r.cid ?? ''}`
      const had = sum.get(k)
      sum.set(k, had ? { ...had, n: had.n + r.n } : { ...r })
    }
  }
  return [...sum.values()].sort((a, b) => b.n - a.n || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0)).slice(0, limit)
}
// A city's recent jobs ran the same way (87,000 calls in a week, one longest at 119 s) and its large employers likewise: the same six-hour shared cache.
const sharedJobs = memoTtl(10 * 60_000, (a: string, b: string[], c: number) => key(a, b, c), (a: string, b: string[], c: number) =>
  sharedLoad(`places-recent-jobs:${createHash('sha1').update(key(a, b, c)).digest('hex')}`, 6 * 60 * 60, () => heavy(() => loadRecentJobs(a, b, c))))
const sharedHq = memoTtl(10 * 60_000, (a: string, b: string[] | null, c: number) => key(a, b, c), (a: string, b: string[] | null, c: number) =>
  sharedLoad(`places-city-hq:${createHash('sha1').update(key(a, b, c)).digest('hex')}`, 6 * 60 * 60, () => heavy(() => loadLargeEmployersHeadquartered(a, b, c))))
// A state's own lists are one scan of the board each, so they are shared across instances in the data cache for six hours.
const cachedStateTop = unstable_cache((state: string, limit: number) => heavy(() => storedStateTop(state, limit)), ['places-state-top-hiring-v1'], { revalidate: 6 * 60 * 60 })

/**
 * A state's top hiring employers from the board-figures cron's row (org-job-stats:<state>, buildOrgJobStats in org-pages.ts: the same
 * public-job rules, order and links, top 12, twice a day), else the live count. The live count scans the whole state's public jobs:
 * 4.3 s on average and up to 56 s, ~210 a day (50 states every six hours; #14 by database time in the 2026-11-17 statement stats).
 */
async function storedStateTop(state: string, limit: number): Promise<PlaceEmployer[]> {
  type Stored = { name: string; n: number; cn: string | null; cid: string | null; linkable: boolean | null }
  const stored = await readBoardFigure<{ topEmployers?: Stored[]; topCap?: number }>(`org-job-stats:${state}`).catch(() => null)
  const top = stored?.topEmployers
  // Only a list kept to at least `limit` (topCap): a row from before the cap was stored held 10 and would read as a state with ten.
  if (top && (stored?.topCap ?? 0) >= limit) {
    return top.slice(0, limit).map((r) => ({ name: r.name, openRoles: r.n, href: r.linkable && r.cn && r.cid ? `/employers/${employerSlug(r.cn, r.cid)}` : null }))
  }
  return loadTopHiringEmployers(state, null, limit)
}
const cachedStateHq = unstable_cache((state: string, limit: number) => heavy(() => loadLargeEmployersHeadquartered(state, null, limit)), ['places-state-hq-v1'], { revalidate: 6 * 60 * 60 })
const topHiringEmployers = (state: string, cityNames: string[] | null, limit = 12) => (cityNames ? sharedTop(state, cityNames, limit) : cachedStateTop(state, limit))
const recentJobs = (state: string, cityNames: string[], limit = 10) => sharedJobs(state, cityNames, limit)
const largeEmployersHeadquartered = (state: string, cityKeyNames: string[] | null, limit = 12) => (cityKeyNames ? sharedHq(state, cityKeyNames, limit) : cachedStateHq(state, limit))

/** Lowercase spellings a city might carry on a job: Census key and display name. */
const citySpellings = (p: CityPlace) => [...new Set([p.key, p.name.toLowerCase(), p.name.toLowerCase().replace(/\bsaint\b/g, 'st').replace(/\bst\.\s*/g, 'st ')])]

// ---------------------------------------------------------------------------------------------
// Boards that serve a place

function boardsForCounty(boards: PublicBoard[], county: { name: string }): PublicBoard[] {
  const key = countyKey(county.name).replace(/\s+/g, '')
  return boards.filter((b) => {
    const keys = boardCountyKeys(b)
    return keys === 'all' || keys.includes(key)
  })
}

function boardsForCity(boards: PublicBoard[], city: CityPlace): PublicBoard[] {
  if (city.county) return boardsForCounty(boards, { name: city.county })
  return boards.filter((b) => !b.statewide && areaPlaces(b.serviceArea).includes(city.key))
}

// ---------------------------------------------------------------------------------------------
// Page loaders

export interface StatePage {
  area: StateArea | null
  counties: County[]
  cities: CityEntry[]
  layoffs: LayoffStats
  recentNotices: PublicNotice[]
  jobsOpen: number
  hiring: PlaceEmployer[]
  headquartered: HqEmployer[]
  colleges: PlaceCollege[]
  collegeCount: number
  boards: PublicBoard[]
  centerCount: number
}

export const getStatePage = cache(async (state: string): Promise<StatePage> => {
  const [area, counties, cities, notices, jobsOpen, hiring, headquartered, colleges, boards, centers] = await Promise.all([
    getStateArea(state), getStateCounties(state), getStateCities(state), getPublicNotices(), getStateJobTotal(state),
    topHiringEmployers(state, null), largeEmployersHeadquartered(state, null), loadColleges(state), getStateBoards(state), loadCenters(state),
  ])
  const mine = notices.filter((n) => n.state === state)
  return {
    area, counties, cities, layoffs: layoffStats(mine),
    recentNotices: mine.filter((n) => n.noticeDate.getTime() >= cutoff12()).slice(0, 10),
    jobsOpen, hiring, headquartered, colleges: colleges.slice(0, 12), collegeCount: colleges.length, boards, centerCount: centers.length,
  }
})

export interface CountyPage {
  county: County
  stateName: string
  layoffs: LayoffStats
  notices: PublicNotice[]
  cities: CityEntry[]
  jobsOpen: number
  hiring: PlaceEmployer[]
  headquartered: HqEmployer[]
  colleges: PlaceCollege[]
  centers: PlaceCenter[]
  boards: PublicBoard[]
  neighbors: County[]
}

export async function getCountyPage(state: string, slug: string): Promise<CountyPage | null> {
  const counties = await getStateCounties(state)
  const county = counties.find((c) => c.slug === slug)
  if (!county) return null
  const [places, cityEntries, jobs, notices, colleges, centers, boards] = await Promise.all([
    getStateCityPlaces(state), getStateCities(state), getJobCounts(state), getPublicNotices(), loadColleges(state), loadCenters(state), getStateBoards(state),
  ])
  const inCounty = places.filter((p) => p.county === county.name)
  const cKey = countyKey(county.name)
  const cityKeys = new Set(inCounty.map((p) => p.key))
  const stateKeys = new Set(places.map((p) => p.key))
  const mine = notices.filter((n) => {
    if (n.state !== state) return false
    const a = noticeAreasOf(n, stateKeys)
    return (!!a.county && countyKey(a.county) === cKey) || (!!a.city && cityKeys.has(placeKey(a.city)))
  })
  const stateJobs = jobs.get(state) ?? new Map<string, number>()
  const jobsOpen = inCounty.reduce((s, p) => {
    const short = shortCityKey(p, stateKeys)
    return s + (stateJobs.get(p.key) ?? 0) + (short ? stateJobs.get(short) ?? 0 : 0)
  }, 0)
  const spellings = [...new Set(inCounty.flatMap(citySpellings))]
  const [hiring, headquartered] = await Promise.all([
    spellings.length && jobsOpen ? topHiringEmployers(state, spellings, 10) : Promise.resolve([]),
    inCounty.length ? largeEmployersHeadquartered(state, [...new Set(inCounty.map((p) => p.name.toLowerCase()))], 10) : Promise.resolve([]),
  ])
  const countyColleges = colleges.filter((c) => c.countyFips === county.fips)
  return {
    county, stateName: state, layoffs: layoffStats(mine), notices: mine.filter((n) => n.noticeDate.getTime() >= cutoff12()),
    cities: cityEntries.filter((c) => c.county === county.name),
    jobsOpen, hiring, headquartered, colleges: countyColleges,
    centers: centers.filter((c) => c.countyFips === county.fips),
    boards: boardsForCounty(boards, county),
    neighbors: [...counties].filter((c) => c.fips !== county.fips).sort((a, b) => (b.population ?? 0) - (a.population ?? 0)).slice(0, 12),
  }
}

export interface CityPage {
  place: CityPlace
  entry: CityEntry
  county: County | null
  layoffs: LayoffStats
  notices: PublicNotice[]
  jobsOpen: number
  jobs: PlaceJob[]
  hiring: PlaceEmployer[]
  headquartered: HqEmployer[]
  colleges: PlaceCollege[]
  centers: PlaceCenter[]
  boards: PublicBoard[]
  nearby: CityEntry[]
}

export async function getCityPage(state: string, slug: string): Promise<CityPage | null> {
  const [places, cityEntries, counties] = await Promise.all([getStateCityPlaces(state), getStateCities(state), getStateCounties(state)])
  const place = places.find((p) => p.slug === slug)
  const entry = cityEntries.find((c) => c.slug === slug)
  if (!place || !entry) return null
  const [notices, colleges, centers, boards] = await Promise.all([getPublicNotices(), loadColleges(state), loadCenters(state), getStateBoards(state)])
  const spellings = citySpellings(place)
  const stateKeys = new Set(places.map((p) => p.key))
  const mine = notices.filter((n) => {
    if (n.state !== state) return false
    const a = noticeAreasOf(n, stateKeys)
    return !!a.city && placeKey(a.city) === place.key
  })
  const county = place.county ? counties.find((c) => c.name === place.county) ?? null : null
  const [hiring, jobs, headquartered] = await Promise.all([
    entry.jobs ? topHiringEmployers(state, spellings, 10) : Promise.resolve([]),
    entry.jobs ? recentJobs(state, spellings, 10) : Promise.resolve([]),
    largeEmployersHeadquartered(state, [place.name.toLowerCase()], 10),
  ])
  return {
    place, entry, county, layoffs: layoffStats(mine), notices: mine.filter((n) => n.noticeDate.getTime() >= cutoff12()),
    jobsOpen: entry.jobs, jobs, hiring, headquartered,
    colleges: colleges.filter((c) => c.city && placeKey(c.city) === place.key),
    centers: centers.filter((c) => c.city && placeKey(c.city) === place.key),
    boards: boardsForCity(boards, place),
    nearby: cityEntries.filter((c) => c.slug !== slug && (place.county ? c.county === place.county : true)).slice(0, 12),
  }
}

/**
 * Turns the "City or county" text on a WARN notice into a link to that place's page, when the place has one.
 * Built once per state page.
 */
export async function getPlaceLinker(state: string): Promise<(place: string | null) => string | null> {
  const [counties, cities] = await Promise.all([getStateCounties(state), getStateCities(state)])
  const stateSlugValue = (await import('@/lib/seo/states')).stateSlug(state)
  const countyBy = new Map(counties.map((c) => [countyKey(c.name), c.slug]))
  const cityBy = new Map<string, string>()
  const places = await getStateCityPlaces(state)
  const hasPage = new Set(cities.map((c) => c.slug))
  const stateKeys = new Set(places.map((p) => p.key))
  for (const p of places) if (hasPage.has(p.slug)) cityBy.set(p.key, p.slug)
  return (place) => {
    const a = noticeAreas(place, stateKeys)
    const city = a.city ? cityBy.get(placeKey(a.city)) : null
    if (city) return `/places/${stateSlugValue}/city/${city}`
    const county = a.county ? countyBy.get(countyKey(a.county)) : null
    return county ? `/places/${stateSlugValue}/county/${county}` : null
  }
}

/** The counties a board serves, with their page slugs (for the board page). */
export async function getBoardCounties(board: PublicBoard): Promise<County[]> {
  const counties = await getStateCounties(board.state)
  const keys = boardCountyKeys(board)
  if (keys === 'all') return []
  return counties.filter((c) => keys.includes(countyKey(c.name).replace(/\s+/g, '')))
}

/** States with data, for the /places index and the sitemap. */
export const getStateIndex = cache(async (): Promise<{ code: string; counties: number; population: number | null }[]> => {
  const rows = await prisma.geoArea.findMany({ where: { level: 'STATE' }, select: { state: true, population: true } })
  const counts = await prisma.geoArea.groupBy({ by: ['state'], where: { level: 'COUNTY' }, _count: { _all: true } })
  const c = new Map(counts.map((x) => [x.state, x._count._all]))
  return rows.filter((r) => ALL_STATE_CODES.includes(r.state)).map((r) => ({ code: r.state, counties: c.get(r.state) ?? 0, population: r.population }))
})

export const placeUrl = {
  state: (stateSlugValue: string) => `/places/${stateSlugValue}`,
  county: (stateSlugValue: string, slug: string) => `/places/${stateSlugValue}/county/${slug}`,
  city: (stateSlugValue: string, slug: string) => `/places/${stateSlugValue}/city/${slug}`,
}
