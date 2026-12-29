import { absoluteWebUrl } from '@/lib/http/external-url'
import 'server-only'
import { cache } from 'react'
import { unstable_cache } from 'next/cache'
import { createHash } from 'node:crypto'
import { heavy, memoTtl, sharedLoad } from '@/lib/db/heavy'
import { readJsonGz, STATE_BUCKET, writeJsonGz } from '@/lib/syndication/storage'
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { PUBLIC_JOB_LIVE_SQL, PUBLIC_JOB_STATIC_SQL } from '@/lib/jobs/public-job-page-server'
import { boardCountyKeys } from '@/lib/workforce/board-area'
import { countyKey, placeKey } from '@/lib/workforce/places'
import { boardLabor, type BoardLabor } from '@/lib/workforce/labor'
import { getStateBoards } from '@/lib/seo/workforce-pages'
import { getStateCityPlaces, getStateCounties, storedAreaEmployers, type CityPlace, type County } from '@/lib/places/places'
import { employerSlug } from '@/lib/seo/employer-slug'
import { ALL_STATE_CODES, stateName, stateSlug } from '@/lib/seo/states'
import { loadMetros } from '@/lib/workforce/metro-compare-data'
import { metroForCounty } from '@/lib/workforce/metro-compare'
import { readBoardFigure } from '@/lib/jobs/stored-board-figures'
import { claimSlug } from '@/lib/org-claims/urls'
import { uniqueClaimSlugs } from '@/lib/org-claims/org'
import {
  type OrgPageFacts, type OrgPageKind, cleanOrgName, groupPartnerDuplicates, meetsOrgPageBar, orgPagePath, orgSlugs, otherStateCounties,
} from '@/lib/seo/org-page-rules'

// Public pages for American Job Centers, economic development organizations and (extra sections for) workforce boards.
// Everything on them comes from tables we hold: the CareerOneStop and state-directory records for the organization
// itself, Census/BLS for its area, the live public job board for what is open there, IPEDS colleges and the other
// partner tables for who else serves it. Layoffs (WARN) are deliberately never read here: the owner decided on
// 2026-10-25 that no public page shows them.
//
// Contact details are the organization's own as the source publishes them: address, phone, hours, website and a
// general inbox. Named people (directors, contacts) and their emails are never exposed.

const keyOf = (k: string) => k.replace(/\s+/g, '')
const countyToken = (name: string) => keyOf(countyKey(name))

export interface OrgRow {
  kind: OrgPageKind
  id: string
  state: string
  name: string
  slug: string
  city: string | null
  /** "Comprehensive", "Affiliate", "Economic development district"… */
  label: string | null
  website: string | null
  street: string | null
  zip: string | null
  phone: string | null
  hours: string | null
  email: string | null
  countyFips: string | null
  detailsUrl: string | null
  /** Other source records for the same organization, folded into this page. */
  aliasIds?: string[]
  /** The name a board goes by in public when it differs from the official one ("KentuckianaWorks"). */
  knownAs?: string | null
  /** A board's own service-area text ("Towns: Abington, Avon"). */
  serviceArea?: string | null
  /** County tokens the organization says it serves; 'all' = the whole state. */
  countyTokens: string[] | 'all'
  boardId: string | null
  updatedAt: Date
  sourceNote: string
}

export interface Area {
  statewide: boolean
  counties: County[]
  places: CityPlace[]
}

export interface OrgBlocks {
  jobsOpen: number
  entryLevel: number
  noExperience: number
  training: number
  newestJobAt: Date | null
  colleges: { id: string; name: string; city: string | null; sector: number | null; size: number | null; website: string | null }[]
  collegeCount: number
  centers: { id: string; name: string; city: string | null; slug: string; state: string }[]
  centerCount: number
  boards: { id: string; name: string; slug: string }[]
  partners: { id: string; name: string; kind: string; slug: string }[]
  community: { id: string; name: string; website: string | null }[]
  labor: BoardLabor | null
  population: number | null
}

// ---------------------------------------------------------------------------------------------
// One state at a time: every row, the places and what the job board holds there.

interface CityStat { open: number; entry: number; noExp: number; training: number; newest: Date | null }
const zero = (): CityStat => ({ open: 0, entry: 0, noExp: 0, training: 0, newest: null })
const add = (a: CityStat, b: CityStat) => {
  a.open += b.open; a.entry += b.entry; a.noExp += b.noExp; a.training += b.training
  if (b.newest && (!a.newest || b.newest > a.newest)) a.newest = b.newest
}

const CENTER_LABEL = (t: string | null) => (t ? `${t} American Job Center` : 'American Job Center')
const EDO_LABEL: Record<string, string> = { EDD: 'Economic development district', LOCAL_EDO: 'Economic development organization', STATE_AGENCY: 'State economic development agency' }
const EDO_SOURCE: Record<string, string> = {
  EDA_EDD: 'U.S. Economic Development Administration list of Economic Development Districts',
  STATE_AGENCY_DIRECTORY: 'the state’s published agency directory',
  RESEARCH: 'the organization’s own public website',
}

/** A nonprofit that runs job training or placement for the public (a Goodwill affiliate, the Urban League). */
export interface CommunityProgram { id: string; name: string; website: string | null; countyTokens: string[] }

export interface StateData {
  state: string
  centers: OrgRow[]
  econDev: OrgRow[]
  /** Community job programs (LocalPartnerOrg kind COMMUNITY_JOBS): listed with a link to their own site, no page of their own. */
  community: CommunityProgram[]
  boards: OrgRow[]
  places: CityPlace[]
  counties: County[]
  cityStats: Map<string, CityStat>
  stateStat: CityStat
  collegesByFips: Map<string, OrgBlocks['colleges']>
  laborByToken: Map<string, { laborForce: number | null; unemployed: number | null; rateYearAgo: number | null; period: string | null }>
}

const jobsFrom = Prisma.sql`FROM "ExclusiveJobPosting" WHERE ${PUBLIC_JOB_STATIC_SQL} AND ${PUBLIC_JOB_LIVE_SQL}`
const ENTRY = Prisma.sql`"level" IN ('ENTRY_IC', 'EARLY_IC')`

type JobStatRow = { open: number; entry: number; noexp: number; training: number; newest: Date | null }
type CityJobRow = JobStatRow & { city: string }
interface StateJobStats { cityJobs: CityJobRow[]; stateJobs: JobStatRow[] }

/**
 * The open-job counts for one state's pages. The board-figures cron stores them for every state from one pass over the board
 * (buildOrgJobStats), so a page reads one row. Only when a state has no stored row yet (before the cron's first run) does it
 * run the two live queries.
 */
async function loadStateJobStats(state: string): Promise<StateJobStats> {
  const stored = await readBoardFigure<{ cityJobs: (Omit<CityJobRow, 'newest'> & { newest: string | null })[]; stateJob: (Omit<JobStatRow, 'newest'> & { newest: string | null }) | null }>(`org-job-stats:${state}`)
  if (stored) {
    const date = (v: string | null) => (v ? new Date(v) : null)
    return {
      cityJobs: stored.cityJobs.map((r) => ({ ...r, newest: date(r.newest) })),
      stateJobs: stored.stateJob ? [{ ...stored.stateJob, newest: date(stored.stateJob.newest) }] : [],
    }
  }
  const [cityJobs, stateJobs] = await Promise.all([
    prisma.$queryRaw<{ city: string; open: number; entry: number; noexp: number; training: number; newest: Date | null }[]>`
      SELECT lower("locationCity") AS city, count(*)::int AS open,
        count(*) FILTER (WHERE ${ENTRY})::int AS entry,
        count(*) FILTER (WHERE ${ENTRY} AND 'no_experience_ok' = ANY("postingSignals"))::int AS noexp,
        count(*) FILTER (WHERE ${ENTRY} AND 'training_provided' = ANY("postingSignals"))::int AS training,
        max("createdAt") AS newest
      ${jobsFrom} AND "locationState" = ${state} AND "locationCity" IS NOT NULL GROUP BY 1`,
    prisma.$queryRaw<{ open: number; entry: number; noexp: number; training: number; newest: Date | null }[]>`
      SELECT count(*)::int AS open, count(*) FILTER (WHERE ${ENTRY})::int AS entry,
        count(*) FILTER (WHERE ${ENTRY} AND 'no_experience_ok' = ANY("postingSignals"))::int AS noexp,
        count(*) FILTER (WHERE ${ENTRY} AND 'training_provided' = ANY("postingSignals"))::int AS training,
        max("createdAt") AS newest
      ${jobsFrom} AND "locationState" = ${state}`
  ])
  return { cityJobs, stateJobs }
}

type StoredEmployer = { name: string; n: number; cn: string | null; cid: string | null; linkable: boolean | null }
/** topCap: how many employers the cron kept per state (the place pages need it to tell a short list from a capped one). */
export const STATE_TOP_EMPLOYERS = 12
/** Cities with at least this many open public jobs get their top employers stored (the live count is cheap below it). */
export const CITY_TOP_MIN_OPEN = 150
/** How many employers are stored per big city: more than a page shows, so merging a city's spellings stays right at the top. */
export const CITY_TOP_KEEP = 30
/** A state's big cities' top employers (lowercase city -> employers, newest count first) and every city's open-job count. */
export type CityTopFigure = { minOpen: number; keep: number; tops: Record<string, StoredEmployer[]>; counts: Record<string, number> }
type StateFigure = { cityJobs: CityJobRow[]; stateJob: JobStatRow | null; topEmployers: StoredEmployer[]; topCap: number; newestJobs: AreaJob[] }

/**
 * One pass over the open board for every state's city and state counts, plus the statewide "who is hiring" block (top ten employers,
 * eight newest jobs). Run by the board-figures cron, never by a page. The public jobs' narrow columns go into a temporary table once and
 * every figure is read from it. A statewide organization page used to count the whole state's jobs itself (loadAreaHiring): ~25 s and
 * ~48,000 blocks from disk for California, 63 s at worst, #9 and #10 by database time in the 2026-11-17 statement stats.
 */
export async function buildOrgJobStats(): Promise<Map<string, StateFigure & { cityTop: CityTopFigure }>> {
  const { rows, employers, newest, cityTops } = await prisma.$transaction(async (tx) => {
    await tx.$executeRawUnsafe(`SET LOCAL statement_timeout = '600s'`)
    await tx.$executeRaw`
      CREATE TEMP TABLE org_jobs ON COMMIT DROP AS
      SELECT id, title, "companyName", "companyId", location, "locationState" AS st, lower("locationCity") AS city,
        level, "postingSignals", "createdAt", "lastVerifiedAt", "targetFunction" AS fn, cardinality("aiSkillItems") > 0 AS ai
      ${jobsFrom} AND "locationState" IS NOT NULL`
    // One name per company, the one most of its jobs carry: "Anduril" and "Anduril Industries" were two lines of the same list.
    await tx.$executeRaw`
      UPDATE org_jobs j SET "companyName" = t.name
      FROM (
        SELECT DISTINCT ON ("companyId") "companyId" AS cid, "companyName" AS name
        FROM org_jobs WHERE "companyId" IS NOT NULL GROUP BY 1, 2 ORDER BY 1, count(*) DESC, 2
      ) t
      WHERE j."companyId" = t.cid AND j."companyName" <> t.name`
    const rows = await tx.$queryRaw<(JobStatRow & { st: string; city: string | null; by_state: number })[]>`
      SELECT st, city, GROUPING(city)::int AS by_state,
        count(*)::int AS open,
        count(*) FILTER (WHERE ${ENTRY})::int AS entry,
        count(*) FILTER (WHERE ${ENTRY} AND 'no_experience_ok' = ANY("postingSignals"))::int AS noexp,
        count(*) FILTER (WHERE ${ENTRY} AND 'training_provided' = ANY("postingSignals"))::int AS training,
        max("createdAt") AS newest
      FROM org_jobs
      GROUP BY GROUPING SETS ((st, city), (st))`
    const employers = await tx.$queryRaw<(StoredEmployer & { st: string })[]>`
      SELECT g.st, g.name, g.n, c."canonicalNameNormalized" AS cn, c.id AS cid, (p."openNow" >= 3) AS linkable
      FROM (
        SELECT st, name, cid, n, row_number() OVER (PARTITION BY st ORDER BY n DESC, name) AS rk
        FROM (SELECT st, "companyName" AS name, "companyId" AS cid, count(*)::int AS n FROM org_jobs GROUP BY 1, 2, 3) a
      ) g
      LEFT JOIN "Company" c ON c.id = g.cid
      LEFT JOIN "CompanyHiringProfile" p ON p."companyId" = c.id
      WHERE g.rk <= ${STATE_TOP_EMPLOYERS} -- the place pages show 12 (places.ts topHiringEmployers), the organization pages 10
      ORDER BY g.st, g.n DESC, g.name`
    const newest = await tx.$queryRaw<(AreaJob & { st: string })[]>`
      SELECT st, id, title, company, location FROM (
        SELECT st, id, title, "companyName" AS company, location,
          row_number() OVER (PARTITION BY st ORDER BY "lastVerifiedAt" DESC NULLS LAST, id) AS rk
        FROM org_jobs
      ) x WHERE rk <= 8 ORDER BY st, rk`
    // The big cities' top employers, for the place pages (places.ts topHiringEmployers): a city's live count was a scan of its public
    // jobs on every refresh, 93 ms on average but up to 26 s for a large one (#21 by database time in the 2026-11-17 statement stats).
    const cityTops = await tx.$queryRaw<(StoredEmployer & { st: string; city: string })[]>`
      WITH big AS (SELECT st, city FROM org_jobs WHERE city IS NOT NULL GROUP BY 1, 2 HAVING count(*) >= ${CITY_TOP_MIN_OPEN}),
      g AS (
        SELECT j.st, j.city, j."companyName" AS name, j."companyId" AS cid, count(*)::int AS n,
          row_number() OVER (PARTITION BY j.st, j.city ORDER BY count(*) DESC, j."companyName") AS rk
        FROM org_jobs j JOIN big USING (st, city)
        GROUP BY 1, 2, 3, 4
      )
      SELECT g.st, g.city, g.name, g.n, c."canonicalNameNormalized" AS cn, c.id AS cid, (p."openNow" >= 3) AS linkable
      FROM g
      LEFT JOIN "Company" c ON c.id = g.cid
      LEFT JOIN "CompanyHiringProfile" p ON p."companyId" = c.id
      WHERE g.rk <= ${CITY_TOP_KEEP}
      ORDER BY g.st, g.city, g.n DESC, g.name`
    // Every city's list, written inside the database (no rows leave it) for the place pages (places.ts storedCityTop): a city that was
    // not stored above was counted live on every refresh, the heaviest statement on the database (pg_stat_statements, 2026-12-18).
    // Same rule, order and links as the live count (loadTopHiringEmployers). now() is the transaction's start, so the DELETE removes
    // the cities this build did not rewrite (no open jobs any more), and the '*' row marks each state as built.
    await tx.$executeRaw`
      INSERT INTO "PlaceTopEmployers" (state, city, employers, "computedAt")
      SELECT g.st, g.city, jsonb_agg(jsonb_build_object('name', g.name, 'n', g.n, 'cn', c."canonicalNameNormalized", 'cid', c.id,
          'linkable', (p."openNow" >= 3)) ORDER BY g.n DESC, g.name), now()
      FROM (
        SELECT st, city, "companyName" AS name, "companyId" AS cid, count(*)::int AS n,
          row_number() OVER (PARTITION BY st, city ORDER BY count(*) DESC, "companyName") AS rk
        FROM org_jobs WHERE city IS NOT NULL GROUP BY 1, 2, 3, 4
      ) g
      LEFT JOIN "Company" c ON c.id = g.cid
      LEFT JOIN "CompanyHiringProfile" p ON p."companyId" = c.id
      WHERE g.rk <= ${CITY_TOP_KEEP}
      GROUP BY g.st, g.city
      ON CONFLICT (state, city) DO UPDATE SET employers = EXCLUDED.employers, "computedAt" = EXCLUDED."computedAt"`
    // Each city's counts for the college pages (places.ts storedAreaStats), the same rules as the live count in college-pages.ts.
    await tx.$executeRaw`
      UPDATE "PlaceTopEmployers" p SET stats = s.stats
      FROM (
        SELECT t.st, t.city, jsonb_build_object('n', t.n, 'entry', t.entry, 'noexp', t.noexp, 'ai', t.ai, 'fns', COALESCE(f.fns, '{}'::jsonb)) AS stats
        FROM (
          SELECT st, city, count(*)::int AS n, count(*) FILTER (WHERE level = 'ENTRY_IC')::int AS entry,
            count(*) FILTER (WHERE 'no_experience_ok' = ANY("postingSignals"))::int AS noexp, count(*) FILTER (WHERE ai)::int AS ai
          FROM org_jobs WHERE city IS NOT NULL GROUP BY 1, 2
        ) t
        LEFT JOIN (
          SELECT st, city, jsonb_object_agg(fn, n) AS fns
          FROM (SELECT st, city, fn, count(*)::int AS n FROM org_jobs WHERE city IS NOT NULL AND fn IS NOT NULL GROUP BY 1, 2, 3) x GROUP BY 1, 2
        ) f ON f.st = t.st AND f.city = t.city
      ) s
      WHERE p.state = s.st AND p.city = s.city`
    await tx.$executeRaw`
      INSERT INTO "PlaceTopEmployers" (state, city, employers, stats, "computedAt")
      SELECT s, '*', '[]'::jsonb, '{}'::jsonb, now() FROM unnest(${[...ALL_STATE_CODES]}::text[]) AS s
      ON CONFLICT (state, city) DO UPDATE SET stats = EXCLUDED.stats, "computedAt" = EXCLUDED."computedAt"`
    // A second's margin: computedAt keeps milliseconds and now() microseconds, so a row written just now can read as slightly earlier.
    await tx.$executeRaw`DELETE FROM "PlaceTopEmployers" WHERE "computedAt" < now() - interval '1 second'`
    return { rows, employers, newest, cityTops }
  }, { timeout: 620_000, maxWait: 30_000 })
  const out = new Map<string, StateFigure & { cityTop: CityTopFigure }>()
  for (const code of ALL_STATE_CODES) out.set(code, { cityJobs: [], stateJob: null, topEmployers: [], topCap: STATE_TOP_EMPLOYERS, newestJobs: [], cityTop: { minOpen: CITY_TOP_MIN_OPEN, keep: CITY_TOP_KEEP, tops: {}, counts: {} } })
  for (const r of rows) {
    const entry = out.get(r.st)
    if (!entry) continue
    const stat = { open: r.open, entry: r.entry, noexp: r.noexp, training: r.training, newest: r.newest }
    if (r.by_state === 1) entry.stateJob = stat
    else if (r.city !== null) entry.cityJobs.push({ city: r.city, ...stat })
  }
  for (const { st, ...e } of employers) out.get(st)?.topEmployers.push(e)
  for (const { st, ...j } of newest) out.get(st)?.newestJobs.push(j)
  for (const { st, city, ...e } of cityTops) {
    const top = out.get(st)?.cityTop
    if (top) (top.tops[city] ??= []).push(e)
  }
  for (const [, v] of out) for (const c of v.cityJobs) v.cityTop.counts[c.city] = c.open
  return out
}

async function loadStateData(state: string): Promise<StateData> {
  const [centerRows, partnerRows, boardRows, places, counties, jobStats, colleges, labor] = await Promise.all([
    // Kept a day in the shared data cache (owner decision 2026-11-17, Supabase egress): every cold instance re-read the state's rows.
    sharedLoad(`state-center-rows-v1:${state}`, 24 * 3600, () => prisma.americanJobCenter.findMany({ where: { state }, orderBy: [{ city: 'asc' }, { name: 'asc' }] })),
    sharedLoad(`state-partner-rows-v1:${state}`, 24 * 3600, () => prisma.localPartnerOrg.findMany({ where: { state }, orderBy: { name: 'asc' } })),
    getStateBoards(state),
    getStateCityPlaces(state),
    getStateCounties(state),
    loadStateJobStats(state),
    // A day in the shared data cache too (2026-11-17 egress: ~250 reads in half an hour across cold instances).
    sharedLoad(`state-org-colleges-v1:${state}`, 24 * 3600, () => prisma.localCollege.findMany({
      where: { state, sector: { in: [1, 2, 4, 5] } },
      select: { id: true, name: true, city: true, sector: true, size: true, website: true, countyFips: true },
      orderBy: [{ size: { sort: 'desc', nulls: 'last' } }, { name: 'asc' }],
    }), { reviveDates: false }),
    sharedLoad(`state-county-labor-v1:${state}`, 24 * 3600, () => prisma.countyLabor.findMany({ where: { state }, select: { nameKey: true, laborForce: true, unemployed: true, rateYearAgo: true, period: true } }), { reviveDates: false }),
  ])

  const cityStats = new Map<string, CityStat>()
  const { cityJobs, stateJobs } = jobStats
  for (const r of cityJobs) {
    const k = placeKey(r.city)
    if (!k) continue
    add(cityStats.get(k) ?? cityStats.set(k, zero()).get(k)!, { open: r.open, entry: r.entry, noExp: r.noexp, training: r.training, newest: r.newest })
  }
  const s = stateJobs[0]
  const stateStat: CityStat = s ? { open: s.open, entry: s.entry, noExp: s.noexp, training: s.training, newest: s.newest } : zero()

  const collegesByFips = new Map<string, OrgBlocks['colleges']>()
  for (const c of colleges) if (c.countyFips) (collegesByFips.get(c.countyFips) ?? collegesByFips.set(c.countyFips, []).get(c.countyFips)!).push(c)

  const centerSlugs = orgSlugs(centerRows)
  const centers: OrgRow[] = centerRows.map((r) => ({
    kind: 'JOB_CENTER', id: r.id, state, name: cleanOrgName(r.name), slug: centerSlugs.get(r.id)!, city: r.city, label: CENTER_LABEL(r.centerType),
    website: null, street: r.street, zip: r.zip, phone: r.phone, hours: r.hours, email: r.generalEmail, countyFips: r.countyFips, detailsUrl: absoluteWebUrl(r.detailsUrl),
    countyTokens: [], boardId: r.workforceBoardId, updatedAt: r.updatedAt, sourceNote: 'CareerOneStop, U.S. Department of Labor',
  }))
  // One page per organization: an EDA district and the state directory's copy of it are folded together, keeping the
  // district's county list, and either record's CRM link finds the page.
  const community: CommunityProgram[] = partnerRows.filter((r) => r.kind === 'COMMUNITY_JOBS')
    .map((r) => ({ id: r.id, name: cleanOrgName(r.name), website: absoluteWebUrl(r.website), countyTokens: r.counties.map(keyOf) }))
  const merged = groupPartnerDuplicates(partnerRows.filter((r) => r.kind !== 'COMMUNITY_JOBS')).map(({ primary, aliases }) => {
    const all = [primary, ...aliases]
    return {
      ...primary,
      counties: [...new Set(all.flatMap((r) => r.counties))],
      website: all.map((r) => absoluteWebUrl(r.website)).find((w) => !!w) ?? null,
      city: all.map((r) => r.city).find((c) => !!c) ?? null,
      // A phone only where an official directory published it; research-found numbers stay off the page.
      phone: all.filter((r) => r.source !== 'RESEARCH').map((r) => r.phone).find((x) => !!x) ?? null,
      updatedAt: all.reduce((m, r) => (r.updatedAt > m ? r.updatedAt : m), primary.updatedAt),
      aliasIds: aliases.map((r) => r.id),
    }
  })
  const partnerSlugs = orgSlugs(merged)
  const econDev: OrgRow[] = merged.map((r) => ({
    kind: 'ECON_DEV', id: r.id, state, name: cleanOrgName(r.name), slug: partnerSlugs.get(r.id)!, city: r.city, label: EDO_LABEL[r.kind] ?? 'Economic development organization',
    website: absoluteWebUrl(r.website), street: null, zip: null, phone: r.phone, hours: null, email: null, countyFips: null, detailsUrl: absoluteWebUrl(r.sourceUrl),
    countyTokens: r.kind === 'STATE_AGENCY' ? 'all' : r.counties.map(keyOf), boardId: null, updatedAt: r.updatedAt, aliasIds: r.aliasIds,
    sourceNote: EDO_SOURCE[r.source] ?? 'public directories',
  }))
  const boards: OrgRow[] = boardRows.map((b) => {
    const keys = boardCountyKeys(b)
    return {
      kind: 'WORKFORCE_BOARD', id: b.id, state, name: b.name, knownAs: b.knownAs, slug: b.slug, city: null, label: 'Workforce development board', website: absoluteWebUrl(b.website), street: null, zip: b.zip,
      phone: null, hours: null, email: null, countyFips: null, detailsUrl: null, countyTokens: keys, serviceArea: b.statewide ? null : b.serviceArea, boardId: b.id, updatedAt: new Date(0), sourceNote: 'CareerOneStop, U.S. Department of Labor',
    }
  })
  // Boards carry no updatedAt in the public shape; read it once for lastmod.
  const stamps = await sharedLoad(`state-board-stamps-v1:${state}`, 24 * 3600, () => prisma.workforceBoard.findMany({ where: { state }, select: { id: true, updatedAt: true, address: true } }))
  const stamp = new Map(stamps.map((x) => [x.id, x]))
  for (const b of boards) { const x = stamp.get(b.id); if (x) { b.updatedAt = x.updatedAt; b.street = x.address } }

  return {
    state, centers, econDev, community, boards, places, counties, cityStats, stateStat, collegesByFips,
    laborByToken: new Map(labor.map((l) => [keyOf(l.nameKey), l])),
  }
}

// One load per state per ten minutes on an instance, shared between requests, and at most three at a time.
const sharedStateData = memoTtl(10 * 60_000, (state: string) => state, (state: string) => heavy(() => loadStateData(state)))
export const getStateData = cache((state: string) => sharedStateData(state))

// ---------------------------------------------------------------------------------------------
// Area and blocks for one organization

export function resolveArea(row: OrgRow, sd: StateData): Area {
  if (row.countyTokens === 'all') return { statewide: true, counties: [], places: [] }
  let counties: County[] = []
  if (row.kind === 'JOB_CENTER') {
    counties = sd.counties.filter((c) => c.fips === row.countyFips)
  } else {
    const tokens = new Set(row.countyTokens)
    counties = sd.counties.filter((c) => tokens.has(countyToken(c.name)))
  }
  const place = row.city ? sd.places.find((p) => p.key === placeKey(row.city!)) : undefined
  if (counties.length === 0 && place?.county) counties = sd.counties.filter((c) => c.name === place.county)
  const names = new Set(counties.map((c) => c.name))
  return { statewide: false, counties, places: sd.places.filter((p) => !!p.county && names.has(p.county)) }
}

export function areaStat(area: Area, sd: StateData): CityStat {
  if (area.statewide) return sd.stateStat
  const t = zero()
  for (const p of area.places) { const c = sd.cityStats.get(p.key); if (c) add(t, c) }
  return t
}

export function blocksFor(row: OrgRow, area: Area, sd: StateData): OrgBlocks {
  const stat = areaStat(area, sd)
  const fips = new Set(area.counties.map((c) => c.fips))
  const colleges = area.statewide ? [...sd.collegesByFips.values()].flat() : [...fips].flatMap((f) => sd.collegesByFips.get(f) ?? [])
  colleges.sort((a, b) => (b.size ?? 0) - (a.size ?? 0))
  const inArea = (r: OrgRow) => r.id !== row.id && (area.statewide || (!!r.countyFips && fips.has(r.countyFips)))
  const centers = sd.centers.filter(inArea)
  const tokens = new Set(area.counties.map((c) => countyToken(c.name)))
  const overlaps = (r: OrgRow) => r.countyTokens === 'all' || r.countyTokens.some((t) => tokens.has(t))
  // A board's own page does not list the board itself under "Other help in the same area".
  const boards = (area.statewide ? sd.boards : sd.boards.filter(overlaps)).filter((b) => b.id !== row.id)
  const partners = area.statewide ? [] : sd.econDev.filter((r) => r.id !== row.id && r.countyTokens !== 'all' && overlaps(r))
  const keys = [...tokens]
  const laborRows = area.statewide ? [...sd.laborByToken.values()] : keys.map((t) => sd.laborByToken.get(t)).filter((x): x is NonNullable<typeof x> => !!x)
  const population = area.counties.reduce<number | null>((s, c) => (c.population != null ? (s ?? 0) + c.population : s), null)
  return {
    jobsOpen: stat.open, entryLevel: stat.entry, noExperience: stat.noExp, training: stat.training, newestJobAt: stat.newest,
    colleges: colleges.slice(0, 8), collegeCount: colleges.length,
    centers: centers.slice(0, 12).map((c) => ({ id: c.id, name: c.name, city: c.city, slug: c.slug, state: c.state })), centerCount: centers.length,
    boards: boards.slice(0, 6).map((b) => ({ id: b.id, name: b.name, slug: b.slug })),
    partners: partners.slice(0, 10).map((p) => ({ id: p.id, name: p.name, kind: p.label ?? '', slug: p.slug })),
    community: (area.statewide ? [] : sd.community.filter((c) => c.countyTokens.some((t) => tokens.has(t)))).slice(0, 8).map((c) => ({ id: c.id, name: c.name, website: c.website })),
    labor: boardLabor(laborRows.map((l) => ({ laborForce: l.laborForce, unemployed: l.unemployed, rateYearAgo: l.rateYearAgo, period: l.period }))) as BoardLabor | null,
    population,
  }
}

export function factsFor(row: OrgRow, area: Area, b: OrgBlocks): OrgPageFacts {
  return {
    hasIdentity: !!(row.street || row.phone || row.website),
    hasArea: area.statewide || area.counties.length > 0,
    jobsOpen: b.jobsOpen,
    entryLevelJobs: b.entryLevel,
    colleges: b.collegeCount,
    otherPartners: b.centerCount + b.partners.length + (row.kind === 'WORKFORCE_BOARD' ? 0 : b.boards.length),
    hasLabor: !!b.labor,
  }
}

/** When the page's facts last changed: the organization's own record, or the newest job posted in its area. */
export const lastModified = (row: OrgRow, b: OrgBlocks): Date =>
  b.newestJobAt && b.newestJobAt > row.updatedAt ? b.newestJobAt : row.updatedAt

// ---------------------------------------------------------------------------------------------
// Page-only queries (not needed for the sitemap)

const citySpellings = (p: CityPlace) => [p.key, p.name.toLowerCase(), p.name.toLowerCase().replace(/\bsaint\b/g, 'st').replace(/\bst\.\s*/g, 'st ')]

export interface HiringEmployer { name: string; openRoles: number; href: string | null }
export interface AreaJob { id: string; title: string; company: string; location: string | null }

const hiringEmployer = (r: StoredEmployer): HiringEmployer =>
  ({ name: r.name, openRoles: r.n, href: r.linkable && r.cn && r.cid ? `/employers/${employerSlug(r.cn, r.cid)}` : null })

async function loadAreaHiring(state: string, area: Area): Promise<{ employers: HiringEmployer[]; jobs: AreaJob[] }> {
  if (!area.statewide && area.places.length === 0) return { employers: [], jobs: [] }
  // A whole state: the board-figures cron's stored row (buildOrgJobStats), refreshed twice a day. The page is cached 7 days anyway.
  if (area.statewide) {
    const stored = await readBoardFigure<Partial<StateFigure>>(`org-job-stats:${state}`).catch(() => null)
    if (stored?.topEmployers && stored.newestJobs) return { employers: stored.topEmployers.slice(0, 10).map(hiringEmployer), jobs: stored.newestJobs }
  }
  const spellings = area.statewide ? null : [...new Set(area.places.flatMap(citySpellings))]
  const where = Prisma.sql`AND "locationState" = ${state} ${spellings ? Prisma.sql`AND lower("locationCity") = ANY(${spellings})` : Prisma.empty}`
  // The area's employers come from the board-figures cron's city lists. Counting them live here was the heaviest statement on the
  // database: 32,400 runs, 20,057 s and 260 GB from disk in the week to 2026-12-28.
  const stored = spellings ? await storedAreaEmployers(state, spellings, 10) : null
  const [emp, jobs] = await Promise.all([
    stored ?? prisma.$queryRaw<StoredEmployer[]>`
      SELECT g.name, g.n, c."canonicalNameNormalized" AS cn, c.id AS cid, (p."openNow" >= 3) AS linkable
      FROM (SELECT "companyName" AS name, "companyId" AS cid, count(*)::int AS n ${jobsFrom} ${where} GROUP BY 1, 2 ORDER BY n DESC, name LIMIT 10) g
      LEFT JOIN "Company" c ON c.id = g.cid
      LEFT JOIN "CompanyHiringProfile" p ON p."companyId" = c.id
      ORDER BY g.n DESC, g.name`,
    // The newest eight per city spelling, each read in the place index's own order (state, city, lastVerifiedAt DESC NULLS LAST, id),
    // then the newest eight of those. One query over all the spellings had to read and sort every job in the area: ~5,000 rows and
    // ~15,000 buffers for Houston and three neighbors (2026-11-17).
    spellings
      ? prisma.$queryRaw<AreaJob[]>`
          SELECT j.id, j.title, j.company, j.location FROM unnest(${spellings}::text[]) AS s(city)
          CROSS JOIN LATERAL (
            SELECT id, title, "companyName" AS company, location, "lastVerifiedAt" ${jobsFrom}
              AND "locationState" = ${state} AND lower("locationCity") = s.city
            ORDER BY "lastVerifiedAt" DESC NULLS LAST, id LIMIT 8
          ) j
          ORDER BY j."lastVerifiedAt" DESC NULLS LAST, j.id LIMIT 8`
      : prisma.$queryRaw<AreaJob[]>`
          SELECT id, title, "companyName" AS company, location ${jobsFrom} ${where} ORDER BY "lastVerifiedAt" DESC NULLS LAST, id LIMIT 8`,
  ])
  return { employers: emp.map(hiringEmployer), jobs }
}

const sharedAreaHiring = memoTtl(10 * 60_000, (state: string, area: Area) => `${state}|${area.statewide}|${area.places.map((p) => p.key).join(',')}`, (state: string, area: Area) => {
  const id = `${state}|${area.statewide}|${area.places.map((p) => p.key).join(',')}`
  // Shared across instances for an hour (an instance alone remembers it for ten minutes, so each cold one re-ran the same two scans).
  return sharedLoad(`org-area-hiring:${createHash('sha1').update(id).digest('hex')}`, 60 * 60, () => heavy(() => loadAreaHiring(state, area)))
})
export const areaHiring = (state: string, area: Area) => sharedAreaHiring(state, area)

/** The slug of the CRM organization's claim page, when the organization is linked to one. Fail-soft until the link table exists. */
export async function claimSlugFor(kind: OrgPageKind, sourceId: string, aliasIds: string[] = []): Promise<string | null> {
  try {
    const links = await prisma.publicOrgPage.findMany({ where: { kind, sourceId: { in: [sourceId, ...aliasIds] }, crmOrgId: { not: null } }, select: { sourceId: true, crmOrgId: true } })
    const link = links.find((l) => l.sourceId === sourceId) ?? links[0]
    if (!link?.crmOrgId) return null
    const org = await prisma.crmOrganization.findUnique({ where: { id: link.crmOrgId }, select: { canonicalNameNormalized: true } })
    const slug = org ? claimSlug(org.canonicalNameNormalized) : null
    return slug && (await uniqueClaimSlugs([slug])).has(slug) ? slug : null
  } catch {
    return null
  }
}

// ---------------------------------------------------------------------------------------------
// Lookups, indexes and the sitemap list

export type OrgPage = { row: OrgRow; area: Area; blocks: OrgBlocks; facts: OrgPageFacts; indexable: boolean; lastModified: Date; stateData: StateData; /** The same metro across a state line (getOrgPage only). */ acrossState?: AcrossStateHelp[] }

const rowsOf = (sd: StateData, kind: OrgPageKind) => (kind === 'JOB_CENTER' ? sd.centers : kind === 'ECON_DEV' ? sd.econDev : sd.boards)

export function buildOrgPage(row: OrgRow, sd: StateData): OrgPage {
  const area = resolveArea(row, sd)
  const blocks = blocksFor(row, area, sd)
  const facts = factsFor(row, area, blocks)
  return { row, area, blocks, facts, indexable: meetsOrgPageBar(facts), lastModified: lastModified(row, blocks), stateData: sd }
}

export async function getOrgPage(kind: OrgPageKind, stateSlugParam: string, slug: string): Promise<OrgPage | null> {
  const code = ALL_STATE_CODES.find((c) => stateSlug(c) === stateSlugParam)
  if (!code) return null
  const sd = await getStateData(code)
  const row = rowsOf(sd, kind).find((r) => r.slug === slug)
  if (!row) return null
  const page = buildOrgPage(row, sd)
  return { ...page, acrossState: await acrossStateHelp(page.area, code).catch(() => []) }
}

/** Help for the same metro on the other side of a state line: the boards, job centers and economic development organizations
 *  that serve the metro's counties in another state ("Louisville/Jefferson County, KY-IN": Southern Indiana Works, the WorkOne
 *  centers, One Southern Indiana). Census CBSA delineation (metro-compare.json). Each state's data is the same shared, cached
 *  load its own pages use. Not part of the page's facts, so it never moves a page across the indexing bar. */
export interface AcrossStateHelp {
  state: string
  stateName: string
  metro: string
  boards: { id: string; name: string; slug: string }[]
  centers: { id: string; name: string; slug: string }[]
  partners: { id: string; name: string; slug: string }[]
}

/** One state's boards, job centers and economic development organizations, narrow: names, page addresses and the counties they
 *  serve. Addresses are built exactly as the state's own pages build them (orgSlugs over every row, partner duplicates folded).
 *  About 20 KB a state, held six hours on an instance: cheap enough for every page in a metro that crosses a state line. */
type DirectoryEntry = { id: string; name: string; slug: string }
const stateDirectory = memoTtl(6 * 60 * 60_000, (state: string) => state, async (state: string) => {
  const [centerRows, partnerRows, boardRows, counties] = await Promise.all([
    // A day in the shared data cache (2026-11-17 egress: the centers read ran ~1,000 times in half an hour, one per cold instance and state).
    sharedLoad(`state-directory-centers-v1:${state}`, 24 * 3600, () => prisma.americanJobCenter.findMany({ where: { state }, select: { id: true, name: true, city: true, countyFips: true } }), { reviveDates: false }),
    sharedLoad(`state-directory-partners-v1:${state}`, 24 * 3600, () => prisma.localPartnerOrg.findMany({ where: { state }, select: { id: true, name: true, city: true, kind: true, source: true, counties: true, website: true } }), { reviveDates: false }),
    getStateBoards(state),
    getStateCounties(state),
  ])
  const centerSlugs = orgSlugs(centerRows)
  const merged = groupPartnerDuplicates(partnerRows.filter((r) => r.kind !== 'COMMUNITY_JOBS')).map(({ primary, aliases }) => {
    const all = [primary, ...aliases]
    return { ...primary, counties: [...new Set(all.flatMap((r) => r.counties))], city: all.map((r) => r.city).find((c) => !!c) ?? null }
  })
  const partnerSlugs = orgSlugs(merged)
  return {
    counties: counties.map((c) => ({ fips: c.fips, token: countyToken(c.name) })),
    boards: boardRows.map((b) => ({ id: b.id, name: b.name, slug: b.slug, tokens: boardCountyKeys(b) })),
    centers: centerRows.map((r) => ({ id: r.id, name: cleanOrgName(r.name), slug: centerSlugs.get(r.id)!, countyFips: r.countyFips })),
    partners: merged.filter((r) => r.kind !== 'STATE_AGENCY').map((r) => ({ id: r.id, name: cleanOrgName(r.name), slug: partnerSlugs.get(r.id)!, tokens: r.counties.map(keyOf), kind: r.kind, source: r.source })),
    community: partnerRows.filter((r) => r.kind === 'COMMUNITY_JOBS').map((r) => ({ id: r.id, name: cleanOrgName(r.name), website: absoluteWebUrl(r.website), tokens: r.counties.map(keyOf) })),
  }
})

/** Community job programs serving these counties of a state (place pages). From the same narrow, cached directory. */
export async function communityForCounties(fipsList: string[], state: string): Promise<{ id: string; name: string; website: string | null }[]> {
  if (fipsList.length === 0) return []
  const dir = await stateDirectory(state)
  const want = new Set(fipsList)
  const tokens = new Set(dir.counties.filter((c) => want.has(c.fips)).map((c) => c.token))
  return dir.community.filter((c) => c.tokens.some((t) => tokens.has(t))).slice(0, 8).map(({ id, name, website }) => ({ id, name, website }))
}

/**
 * Up to three organizations, besides the workforce board, that serve the people of one county: the local economic development
 * organization or chamber first (the directory and research ones, not a multi-county planning district), then a community job
 * program. For the board's layoff email, which names them ("One Louisville, Goodwill Kentucky ... serve them too"). Narrow, cached.
 */
export async function localPartnerNames(state: string | null, county: string | null, fallbackTokens: string[] = []): Promise<string[]> {
  // No county on the notice: the counties its workforce board serves stand in (a notice often names the board but not the county).
  const wanted = county ? [countyToken(county.replace(/\s+county$/i, ''))] : fallbackTokens
  if (!state || wanted.length === 0) return []
  const dir = await stateDirectory(state)
  const serves = (tokens: string[]) => tokens.some((t) => wanted.includes(t))
  const local = dir.partners.filter((p) => p.kind === 'LOCAL_EDO' && serves(p.tokens))
  // Organizations found on their own sites (chambers, city offices) are the ones people know by name; directory ones next.
  local.sort((a, b) => (a.source === 'RESEARCH' ? 0 : 1) - (b.source === 'RESEARCH' ? 0 : 1) || a.tokens.length - b.tokens.length)
  const community = dir.community.filter((c) => serves(c.tokens))
  return [...new Set([...local.slice(0, 2).map((p) => p.name), ...community.slice(0, 1).map((c) => c.name), ...local.slice(2).map((p) => p.name)])].slice(0, 3)
}

/** The help across a state line for a place given by its county FIPS codes (place pages call this directly). */
export async function acrossStateForCounties(fipsList: string[], state: string): Promise<AcrossStateHelp[]> {
  if (fipsList.length === 0) return []
  const metros = await loadMetros()
  const metro = fipsList.map((f) => metroForCounty(metros, f)).find((m) => !!m)
  if (!metro) return []
  const out: AcrossStateHelp[] = []
  for (const [st, fips] of otherStateCounties(metro.counties, state)) {
    const dir = await stateDirectory(st)
    const tokens = new Set(dir.counties.filter((c) => fips.has(c.fips)).map((c) => c.token))
    if (tokens.size === 0) continue
    const strip = ({ id, name, slug }: DirectoryEntry) => ({ id, name, slug })
    const boards = dir.boards.filter((b) => b.tokens !== 'all' && b.tokens.some((t) => tokens.has(t))).map(strip).slice(0, 4)
    const centers = dir.centers.filter((c) => !!c.countyFips && fips.has(c.countyFips)).map(strip).slice(0, 8)
    const partners = dir.partners.filter((p) => p.tokens.some((t) => tokens.has(t))).map(strip).slice(0, 6)
    if (boards.length + centers.length + partners.length > 0) out.push({ state: st, stateName: stateName(st), metro: metro.name, boards, centers, partners })
  }
  return out
}

export async function acrossStateHelp(area: Area, state: string): Promise<AcrossStateHelp[]> {
  if (area.statewide || area.counties.length === 0) return []
  return acrossStateForCounties(area.counties.map((c) => c.fips), state)
}


/**
 * The nearest current slug for a page address that does not resolve: the organization's slug changed (two records were merged, so the
 * city or id suffix that told them apart is gone), or the link was cut off or mistyped. See nearestOrgSlug.
 */
export async function renamedOrgSlug(kind: OrgPageKind, stateSlugParam: string, slug: string): Promise<string | null> {
  const code = ALL_STATE_CODES.find((c) => stateSlug(c) === stateSlugParam)
  if (!code) return null
  const sd = await getStateData(code)
  return nearestOrgSlug(rowsOf(sd, kind).map((r) => r.slug), slug)
}

/**
 * Pure part of renamedOrgSlug, kept here so it can be tested. In order: an address with stray hyphens (a link cut off at a hyphen,
 * "ocala-marion-county-" in a 404 alert on 2026-11-18) that is a page once they are trimmed; a longer address that starts with exactly
 * one current slug and a hyphen (records merged); an address whose first word starts exactly one slug in the state ("ocala-..." is the
 * Ocala Metro Chamber and Economic Partnership). Anything else is null and the page sends the visitor to the state's list.
 */
export function nearestOrgSlug(slugs: string[], requested: string): string | null {
  const clean = requested.toLowerCase().replace(/-{2,}/g, '-').replace(/^-+|-+$/g, '')
  if (!clean) return null
  if (clean !== requested && slugs.includes(clean)) return clean
  const longer = slugs.filter((s) => clean.startsWith(`${s}-`))
  if (longer.length === 1) return longer[0]
  const first = clean.split('-')[0]
  if (first.length < 4) return null
  const byWord = slugs.filter((s) => s === first || s.startsWith(`${first}-`))
  return byWord.length === 1 ? byWord[0] : null
}

/** Whether the state part of an organization page address is a real state (its list page exists). */
export const isOrgStateSlug = (stateSlugParam: string) => ALL_STATE_CODES.some((c) => stateSlug(c) === stateSlugParam)

export async function getStateOrgList(kind: OrgPageKind, stateSlugParam: string) {
  const code = ALL_STATE_CODES.find((c) => stateSlug(c) === stateSlugParam)
  if (!code) return null
  const sd = await getStateData(code)
  return { code, name: stateName(code), rows: rowsOf(sd, kind), stateData: sd }
}

export interface SitemapOrg { path: string; lastModified: Date }

async function loadStateWithRetry(code: string): Promise<StateData> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await getStateData(code)
    } catch (e) {
      if (attempt >= 3) throw e
      await new Promise((r) => setTimeout(r, 2000 * attempt))
    }
  }
}

export interface OrgPageSummary { pages: number; indexable: SitemapOrg[] }

/** Walks every state once and reports, for each kind, how many pages exist and which meet the bar (with address and lastmod). */
export async function summarizeOrgPages(): Promise<Record<OrgPageKind, OrgPageSummary>> {
  const out: Record<OrgPageKind, OrgPageSummary> = {
    JOB_CENTER: { pages: 0, indexable: [] }, ECON_DEV: { pages: 0, indexable: [] }, WORKFORCE_BOARD: { pages: 0, indexable: [] },
  }
  // Two states at a time: each load runs nine queries at once and the database pool is small (17), so more than that
  // starves the pool and loads time out; still fast enough to fit a serverless time limit.
  for (let i = 0; i < ALL_STATE_CODES.length; i += 2) {
    // A state that fails three times fails the whole walk: a partial list would be saved or cached as if it were complete.
    const loaded = await Promise.all(ALL_STATE_CODES.slice(i, i + 2).map(async (code) => ({ code, sd: await loadStateWithRetry(code) })))
    for (const { code, sd } of loaded) {
      for (const kind of ['JOB_CENTER', 'ECON_DEV', 'WORKFORCE_BOARD'] as const) {
        for (const row of rowsOf(sd, kind)) {
          out[kind].pages++
          const p = buildOrgPage(row, sd)
          if (p.indexable) out[kind].indexable.push({ path: orgPagePath(kind, stateSlug(code), row.slug), lastModified: p.lastModified })
        }
      }
    }
  }
  return out
}

/** Every page of a kind that meets the bar, with its address and lastmod: the sitemap's list. */
export async function indexableOrgPages(kind: OrgPageKind): Promise<SitemapOrg[]> {
  return (await summarizeOrgPages())[kind].indexable
}

const serialize = (all: Record<OrgPageKind, OrgPageSummary>) =>
  Object.fromEntries(Object.entries(all).map(([k, v]) => [k, { pages: v.pages, indexable: v.indexable.map((p) => ({ path: p.path, lastModified: p.lastModified.toISOString() })) }]))
type SavedSummary = Record<string, { pages: number; indexable: { path: string; lastModified: string }[] }>

const SUMMARY_PATH = 'org-pages/summary.json.gz'

/** Walks every state and saves the list where the sitemaps read it. The daily cron (indexnow-org-pages) calls this. */
export async function saveOrgPageSummary(): Promise<Record<OrgPageKind, OrgPageSummary>> {
  const all = await summarizeOrgPages()
  await writeJsonGz(STATE_BUCKET, SUMMARY_PATH, { v: 1, builtAt: new Date().toISOString(), summary: serialize(all) })
  return all
}

// Fallback when nothing has been saved yet (first deploy, or storage unavailable): walk the states, once per six hours.
const walkedSummary = unstable_cache(async () => serialize(await summarizeOrgPages()), ['org-pages-summary'], { revalidate: 21600 })

const savedSummary = unstable_cache(
  async (): Promise<SavedSummary | null> => (await readJsonGz<{ summary: SavedSummary }>(STATE_BUCKET, SUMMARY_PATH).catch(() => null))?.summary ?? null,
  ['org-pages-saved-summary'],
  { revalidate: 600 },
)

/**
 * The sitemap list: the copy the daily cron saved (read in milliseconds), else a walk of the states. The walk never
 * runs during `next build`: the build prerenders sitemaps beside the job sitemaps and the walk would starve the
 * database pool and fail the deploy. During the build the list is simply empty, and the sitemap routes that use it
 * render on request.
 */
export async function cachedIndexableOrgPages(kind: OrgPageKind): Promise<SitemapOrg[]> {
  const building = process.env.NEXT_PHASE === 'phase-production-build'
  const saved = await savedSummary()
  const all = saved ?? (building ? null : ((await walkedSummary()) as SavedSummary))
  if (!all) return []
  return all[kind].indexable.map((p) => ({ path: p.path, lastModified: new Date(p.lastModified) }))
}
