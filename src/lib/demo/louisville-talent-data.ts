import 'server-only'
import { after } from 'next/server'
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { memoTtl } from '@/lib/db/heavy'
import { readBoardFigure, writeBoardFigure, type BoardFigureKey } from '@/lib/jobs/stored-board-figures'
import { PUBLIC_JOB_LIVE_DATES_SQL, PUBLIC_JOB_LIVE_SQL, PUBLIC_JOB_STATIC_SQL } from '@/lib/jobs/public-job-page-server'
import { isInternshipJob } from '@/lib/jobs/work-type'
import { costsFor } from '@/lib/market/area-costs'
import { RELOCATE_PROGRAMS } from '@/lib/relocate/programs'
import { aiSkillItem } from '@/lib/skills/ai-skills'
import { areaContext } from '@/lib/workforce/county-context'
import { loadCountyContext } from '@/lib/workforce/county-context-data'
import { loadMetros } from '@/lib/workforce/metro-compare-data'
import type { Metro } from '@/lib/workforce/metro-compare'
import { cityFromAddress, countyKey, placeKey, placeKeys } from '@/lib/workforce/places'
import { naicsSector } from '@/lib/workforce/sector'
import {
  DEFAULT_MARKETS, DEGREE_SOCS, LOUISVILLE_CBSA, MARKET_TTL_MS, SNAPSHOT_VERSION, isStale, locationNamesCity, occupationTitle, sectorMix, statesForCounties,
  type AiJob, type Count, type DemoJob, type DemoSnapshot, type InternshipItem, type LayoffEmployer, type MarketTrack, type MetroFacts, type MetroIncentive,
  type MetroOption, type MetroTracking, type Occupation,
} from './louisville-talent'

// The figures behind https://launchyournextchapter.com/demo/louisville-talent. Each tracked metro is built on its own and stored as
// BoardFigure 'metro-track:<cbsa>' (Louisville inside the 'demo-louisville-talent' snapshot), so tracking more metros adds rows, not
// a bigger snapshot. One metro build reads, through the place index (sizes for Dallas, 2026-12-21):
//   - the distinct (state, city) pairs the board names in the metro's states: ~2,000 rows x ~40 B
//   - its live openings, aggregated in the database (occupation counts, top titles, employers, skills, AI skills): ~800 rows x ~40 B
//   - WARN notices of the last 90 days in its states (take 2,000; ~300 rows x ~200 B) and the laid-off employers' degree postings by
//     occupation (~500 rows x ~40 B)
//   - one entry of the stored metro-stats figure and the metro's CountyLabor rows (~30 rows)
// About 0.2 MB a build. Louisville's snapshot adds its 300 newest degree jobs (~75 KB), 30 AI-skill jobs, 60 board internships and
// the KY/IN internship list (take 400 x ~150 B). The cron builds Louisville and the three default markets twice a day (~1.5 MB a
// day); any other metro is built when first asked for and at most once every 12 hours after (worst case all 387 metros twice a day,
// ~150 MB; in practice a few builds a day). A visit reads stored rows (~15 KB each, primary key, cached), never the scan.

const DAY = 86_400_000
const KEY = 'demo-louisville-talent' as const
const trackKey = (cbsa: string) => `metro-track:${cbsa}` as BoardFigureKey

/** "31" → "31-33": WARN filings give a two-digit code; the county data and the match groups use the combined sectors. */
const sectorCode = (s: string | null) => (s == null ? null : ['31', '32', '33'].includes(s) ? '31-33' : ['44', '45'].includes(s) ? '44-45' : ['48', '49'].includes(s) ? '48-49' : s)

export async function bounded<T>(run: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRawUnsafe(`SET LOCAL statement_timeout = '120s'`)
    return run(tx)
  }, { timeout: 280_000, maxWait: 15_000 })
}

export const payText = (min: number | null, max: number | null, period: string | null) => {
  if (!min || (period !== 'year' && period !== 'hour')) return null
  const f = (n: number) => (period === 'hour' ? `$${n.toFixed(n % 1 ? 2 : 0)}` : `$${Math.round(n / 1000)}k`)
  return `${f(min)}${max && max > min ? `–${f(max)}` : ''} ${period === 'hour' ? 'an hour' : 'a year'}`
}

interface StatRow { cbsa: string; payMed: number | null; openingsPer1k: number | null; layoffsPer1k: number | null; longCommute: number | null; enrollPer1k: number | null }
export type Pair = { st: string; city: string }

/** The metro list for the picker: code and name only (~20 KB for the 387 metros). */
export async function metroOptions(): Promise<MetroOption[]> {
  return (await loadMetros()).map((m) => ({ cbsa: m.cbsa, name: m.name })).sort((a, b) => a.name.localeCompare(b.name))
}

/** The (state, city) pairs the board names that sit in the metro's counties. */
export async function metroPairs(metro: Metro, states: string[], placeCounty: Record<string, string>): Promise<Pair[]> {
  const counties = new Set(metro.counties)
  const rows = await bounded((tx) => tx.$queryRaw<Pair[]>`
    SELECT DISTINCT "locationState" AS st, lower("locationCity") AS city FROM "ExclusiveJobPosting"
    WHERE ${PUBLIC_JOB_STATIC_SQL} AND "locationState" = ANY(${states}::text[]) AND "locationCity" IS NOT NULL`)
  return rows.filter((r) => {
    const fips = placeKeys(r.city).map((k) => placeCounty[`${r.st}|${k}`]).find(Boolean)
    return !!fips && counties.has(fips)
  })
}

// No table alias: PUBLIC_JOB_LIVE_SQL names "ExclusiveJobPosting".id.
export const joinPairs = (pairs: Pair[]) => Prisma.sql`JOIN unnest(${pairs.map((p) => p.st)}::text[], ${pairs.map((p) => p.city)}::text[]) AS m(st, city)
  ON "ExclusiveJobPosting"."locationState" = m.st AND lower("ExclusiveJobPosting"."locationCity") = m.city`
export const LIVE = Prisma.sql`${PUBLIC_JOB_STATIC_SQL} AND ${PUBLIC_JOB_LIVE_SQL}`
/** Identical to the WHERE of the index ExclusiveJobPosting_open_internship_place_idx (prisma/manual), or the planner reads every job in the area. */
const OPEN_INTERNSHIP_SQL = Prisma.sql`status = 'approved' AND "archivedAt" IS NULL
  AND ("employmentType" IN ('internship', 'co_op', 'coop') OR title ~* '\\m(intern|interns|internships?|co-?op|student trainee)\\M')`
const DEGREE = Prisma.sql`left("socCode", 7) = ANY(${DEGREE_SOCS}::text[])`

/** The relocation programs (src/lib/relocate/programs.ts) whose place sits in the metro, closed ones left out. */
function incentivesFor(metro: Metro, placeCounty: Record<string, string>): MetroIncentive[] {
  const counties = new Set(metro.counties)
  return RELOCATE_PROGRAMS.filter((p) => {
    if (p.status === 'closed') return false
    const fips = p.fips ?? [placeKey(p.city), ...placeKeys(p.city)].map((k) => placeCounty[`${p.st}|${k}`]).find(Boolean)
    return !!fips && counties.has(fips)
  }).slice(0, 4).map((p) => ({ program: p.program, place: p.place, pays: p.pays, status: p.status, url: p.url }))
}

/** Builds one metro's facts, tracking and "more" figures. `occupations` is how many occupation counts to keep (Louisville keeps 120 for the match). */
async function buildMarketTrack(metro: Metro, occupations = 12): Promise<{ track: MarketTrack; pairs: Pair[] }> {
  const { context, placeCounty } = await loadCountyContext()
  const states = statesForCounties(metro.counties)
  const counties = new Set(metro.counties)
  const since90 = new Date(Date.now() - 90 * DAY)

  const [pairs, labor, stats, notices] = await Promise.all([
    metroPairs(metro, states, placeCounty),
    prisma.countyLabor.findMany({ where: { fips: { in: metro.counties } }, select: { fips: true, state: true, nameKey: true, laborForce: true, unemployed: true, period: true } }),
    prisma.$queryRaw<{ m: StatRow }[]>`
      SELECT m FROM "BoardFigure", jsonb_array_elements(payload->'metros') m
      WHERE key = 'metro-stats' AND m->>'cbsa' = ${metro.cbsa}`,
    prisma.warnNotice.findMany({
      where: { dismissedAt: null, state: { in: states }, OR: [{ noticeDate: { gte: since90 } }, { noticeDate: null, effectiveDate: { gte: since90 } }] },
      select: { state: true, county: true, address: true, employer: true, employees: true, industry: true, companyId: true, noticeDate: true, effectiveDate: true },
      take: 2000,
    }),
  ])

  // The metro's live openings, aggregated in the database: one pass, ~800 small rows back.
  type Agg = { kind: 'occ' | 'title' | 'employer' | 'skill' | 'ai'; label: string | null; n: number; fresh: number; ai: number }
  const agg: Agg[] = pairs.length
    ? await bounded((tx) => tx.$queryRaw<Agg[]>`
        WITH j AS MATERIALIZED (
          SELECT left("socCode", 7) AS soc, "createdAt" > now() - interval '30 days' AS fresh, title, "companyName" AS company,
            skills[1:6] AS skills, "aiSkillItems" AS ai, cardinality("aiSkillGroups") > 0 AS has_ai
          FROM "ExclusiveJobPosting" ${joinPairs(pairs)} WHERE ${LIVE}
        ), d AS (SELECT * FROM j WHERE soc = ANY(${DEGREE_SOCS}::text[]))
        (SELECT 'occ' AS kind, soc AS label, count(*)::int AS n, count(*) FILTER (WHERE fresh)::int AS fresh, count(*) FILTER (WHERE has_ai)::int AS ai FROM j GROUP BY soc)
        UNION ALL (SELECT 'title', min(trim(title)), count(*)::int, 0, 0 FROM d GROUP BY lower(trim(title)) ORDER BY 3 DESC LIMIT 12)
        UNION ALL (SELECT 'employer', min(trim(company)), count(*)::int, 0, 0 FROM d WHERE trim(company) !~* '^(confidential|undisclosed|n/a)$' GROUP BY lower(trim(company)) ORDER BY 3 DESC LIMIT 12)
        UNION ALL (SELECT 'skill', min(trim(s)), count(*)::int, 0, 0 FROM d, unnest(d.skills) s WHERE trim(s) <> '' GROUP BY lower(trim(s)) ORDER BY 3 DESC LIMIT 12)
        UNION ALL (SELECT 'ai', a, count(*)::int, 0, 0 FROM j, unnest(j.ai) a GROUP BY a ORDER BY 3 DESC LIMIT 8)`)
    : []

  // Layoffs: placed by the county a notice names, else the city in its address (the rankings' rule).
  const byCountyName = new Map(labor.map((l) => [`${l.state}|${l.nameKey}`, l.fips]))
  const placed: (typeof notices)[number][] = []
  // Some states list one notice twice (same employer, date and headcount): count it once.
  const seen = new Set<string>()
  for (const n of notices) {
    const dup = `${n.state}|${n.employer.toLowerCase()}|${n.noticeDate?.toISOString() ?? n.effectiveDate?.toISOString()}|${n.employees}|${(n.address ?? '').toLowerCase()}`
    if (seen.has(dup)) continue
    seen.add(dup)
    const st = n.state as string
    let fips = (n.county ?? '').split(/[,;/&]| and /i).map((c) => byCountyName.get(`${st}|${countyKey(c)}`)).find((f) => f && counties.has(f))
    if (!fips) {
      const city = cityFromAddress(n.address, st)
      fips = city ? [placeKey(city), ...placeKeys(city)].map((k) => placeCounty[`${st}|${k}`]).find((f) => f && counties.has(f)) : undefined
    }
    if (fips) placed.push(n)
  }
  const companyIds = [...new Set(placed.map((p) => p.companyId).filter((c): c is string => !!c))].slice(0, 300)
  const companyOcc = companyIds.length
    ? await bounded((tx) => tx.$queryRaw<{ cid: string; soc: string; n: number }[]>`
        SELECT "companyId" AS cid, left("socCode", 7) AS soc, count(*)::int AS n FROM "ExclusiveJobPosting"
        WHERE "companyId" = ANY(${companyIds}::text[]) AND status = 'approved' AND "archivedAt" IS NULL AND ${DEGREE}
        GROUP BY 1, 2`)
    : []
  const occByCompany = new Map<string, Occupation[]>()
  for (const r of companyOcc) {
    const list = occByCompany.get(r.cid) ?? []
    list.push({ soc: r.soc, title: occupationTitle(r.soc), n: r.n })
    occByCompany.set(r.cid, list)
  }
  for (const list of occByCompany.values()) list.sort((a, b) => b.n - a.n).splice(5)

  const degreeSet = new Set(DEGREE_SOCS)
  const occ = agg.filter((a) => a.kind === 'occ')
  const deg = occ.filter((o) => o.label && degreeSet.has(o.label))
  const list = (kind: Agg['kind']): Count[] => agg.filter((a) => a.kind === kind && a.label).map((a) => ({ label: a.label!, n: a.n }))
  const employers = new Map<string, LayoffEmployer>()
  for (const n of placed) {
    const key = n.companyId ?? n.employer.toLowerCase()
    const date = (n.noticeDate ?? n.effectiveDate)?.toISOString().slice(0, 10) ?? null
    const cur = employers.get(key) ?? { employer: n.employer, workers: 0, date, occupations: n.companyId ? occByCompany.get(n.companyId) ?? [] : [], sector: sectorCode(naicsSector(n.industry)) }
    cur.workers += n.employees ?? 0
    if (date && (!cur.date || date > cur.date)) cur.date = date
    employers.set(key, cur)
  }
  const live = occ.reduce((s, o) => s + o.n, 0)
  const aiPostings = occ.reduce((s, o) => s + o.ai, 0)
  const tracking: MetroTracking = {
    cbsa: metro.cbsa,
    live,
    degree: deg.reduce((s, o) => s + o.n, 0),
    degreeNew30d: deg.reduce((s, o) => s + o.fresh, 0),
    topTitles: list('title'),
    topEmployers: list('employer'),
    topSkills: list('skill'),
    topOccupations: deg.sort((a, b) => b.n - a.n).slice(0, occupations).map((o) => ({ soc: o.label!, title: occupationTitle(o.label!), n: o.n })),
    layoffs: {
      notices: placed.length,
      workers: placed.reduce((s, p) => s + (p.employees ?? 0), 0),
      employers: [...employers.values()].sort((a, b) => b.workers - a.workers).slice(0, 25),
      states: [...new Set(metro.counties.map((f) => labor.find((l) => l.fips === f)?.state).filter((s): s is string => !!s))],
    },
  }

  const s = stats[0]?.m
  const area = costsFor({ metroCode: metro.cbsa })
  let u = 0, lf = 0, period: string | null = null
  for (const l of labor) {
    if (!l.laborForce || l.unemployed == null) continue
    u += l.unemployed; lf += l.laborForce
    if (l.period && l.period !== 'none' && (!period || l.period > period)) period = l.period
  }
  const facts: MetroFacts = {
    cbsa: metro.cbsa, name: metro.name,
    rpp: metro.rpp.all ?? null, housingRpp: metro.rpp.housing,
    home: area?.home ?? null, rent: area?.rent ?? null,
    payMed: s?.payMed ?? null,
    unemployment: lf > 0 ? { rate: Math.round((u / lf) * 1000) / 10, period } : null,
    openingsPer1k: s?.openingsPer1k ?? null, layoffsPer1k: s?.layoffsPer1k ?? null,
    longCommute: s?.longCommute ?? null, enrollPer1k: s?.enrollPer1k ?? null,
    ...sectorMix(context, metro.counties),
  }
  const track: MarketTrack = {
    builtAt: new Date().toISOString(), cbsa: metro.cbsa, name: metro.name, facts, tracking,
    more: {
      aiPostings,
      aiShare: live > 0 ? aiPostings / live : null,
      topAiSkills: list('ai').map((c) => ({ label: aiSkillItem(c.label)?.label ?? c.label, n: c.n })),
      growing: areaContext(context, metro.counties).growing.map((g) => ({ label: g.label, change: g.change, changePct: g.changePct })),
      incentives: incentivesFor(metro, placeCounty),
    },
  }
  return { track, pairs }
}

/** Louisville's snapshot: its market track, newest degree jobs, featured AI jobs and internships. */
export async function buildSnapshot(): Promise<DemoSnapshot> {
  const metro = (await loadMetros()).find((m) => m.cbsa === LOUISVILLE_CBSA)!
  const { track, pairs } = await buildMarketTrack(metro, 120)
  const states = statesForCounties(metro.counties)
  const join = joinPairs(pairs)

  const [jobs, ai, boardInterns, listInterns] = await Promise.all([
    bounded((tx) => tx.$queryRaw<{ id: string; title: string; company: string; city: string | null; soc: string; smin: number | null; smax: number | null; period: string | null }[]>`
      SELECT id, title, "companyName" AS company, "locationCity" AS city, left("socCode", 7) AS soc, "salaryMin" AS smin, "salaryMax" AS smax, "payPeriod" AS period
      FROM "ExclusiveJobPosting" ${join} WHERE ${LIVE} AND ${DEGREE} ORDER BY "createdAt" DESC LIMIT 300`),
    // Featured AI jobs: live regional jobs that ask for an AI skill, newest first.
    bounded((tx) => tx.$queryRaw<{ id: string; title: string; company: string; city: string | null; items: string[] }[]>`
      SELECT id, title, "companyName" AS company, "locationCity" AS city, "aiSkillItems"[1:4] AS items
      FROM "ExclusiveJobPosting" ${join} WHERE ${LIVE} AND cardinality("aiSkillGroups") > 0 ORDER BY "createdAt" DESC LIMIT 30`),
    // Internships are not public job pages (PUBLIC_JOB_STATIC_SQL leaves them out), so these use the board's row rules without that
    // exclusion and link to the employer's own posting.
    bounded((tx) => tx.$queryRaw<{ id: string; title: string; company: string; city: string | null; url: string; etype: string | null }[]>`
      SELECT id, title, "companyName" AS company, "locationCity" AS city, url, "employmentType" AS etype
      FROM "ExclusiveJobPosting" ${join}
      WHERE ${OPEN_INTERNSHIP_SQL} AND "closeReason" IS NULL AND disclosure = 'OPEN' AND distribution = 'OPEN'
        AND "institutionScopeId" IS NULL AND "orgScopeId" IS NULL AND ${PUBLIC_JOB_LIVE_DATES_SQL}
      ORDER BY "createdAt" DESC LIMIT 60`),
    prisma.internshipPosting.findMany({
      where: { archivedAt: null, locationState: { in: states }, OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] },
      select: { id: true, title: true, companyName: true, location: true, url: true },
      orderBy: { createdAt: 'desc' },
      take: 400,
    }),
  ])

  const louisvilleJobs: DemoJob[] = jobs.map((j) => ({ id: j.id, title: j.title, company: j.company, city: j.city, soc: j.soc, pay: payText(j.smin, j.smax, j.period) }))
  const dedupe = <T extends { title: string; company: string }>(rows: T[], n: number) => {
    const seen = new Set<string>()
    return rows.filter((r) => { const k = `${r.title.toLowerCase()}|${r.company.toLowerCase()}`; if (seen.has(k)) return false; seen.add(k); return true }).slice(0, n)
  }
  const aiJobs: AiJob[] = dedupe(ai, 12).map((j) => ({ id: j.id, title: j.title, company: j.company, city: j.city, skills: (j.items ?? []).map((i) => aiSkillItem(i)?.label ?? '').filter(Boolean) }))
  const internships: InternshipItem[] = dedupe([
    ...boardInterns.filter((j) => isInternshipJob({ title: j.title, employmentType: j.etype })).map((j) => ({ id: j.id, title: j.title, company: j.company, city: j.city, url: j.url, source: 'board' as const })),
    ...listInterns.filter((j) => locationNamesCity(j.location, pairs)).map((j) => ({ id: j.id, title: j.title, company: j.companyName, city: j.location, url: j.url, source: 'internships' as const })),
  ], 24)
  return { v: SNAPSHOT_VERSION, builtAt: new Date().toISOString(), louisville: track, louisvilleJobs, aiJobs, internships }
}

// ── Storage and on-demand builds ─────────────────────────────────────────

/**
 * Claims the build of one metro for five minutes: one row per metro in BoardFigure, taken only when free or expired, so one build
 * serves every visitor and instance. Released when the build ends.
 */
async function claim(cbsa: string): Promise<boolean> {
  const rows = await prisma.$queryRaw<{ key: string }[]>`
    INSERT INTO "BoardFigure" ("key", "payload", "computedAt") VALUES (${`lock:metro-track:${cbsa}`}, '{}'::jsonb, now())
    ON CONFLICT ("key") DO UPDATE SET "computedAt" = now() WHERE "BoardFigure"."computedAt" < now() - interval '5 minutes'
    RETURNING "key"`
  return rows.length > 0
}
const release = (cbsa: string) =>
  prisma.$executeRaw`UPDATE "BoardFigure" SET "computedAt" = 'epoch' WHERE key = ${`lock:metro-track:${cbsa}`}`.catch(() => {})

/** The stored row read straight from the table (not the cache), for after another instance's build. */
const storedNow = async (cbsa: string) =>
  (await prisma.boardFigure.findUnique({ where: { key: trackKey(cbsa) }, select: { payload: true } }))?.payload as unknown as MarketTrack | undefined

/** Builds and stores a metro unless another instance is already on it. Null when it is. */
async function rebuild(metro: Metro): Promise<MarketTrack | null> {
  if (!(await claim(metro.cbsa))) return null
  try {
    const row = await prisma.boardFigure.findUnique({ where: { key: trackKey(metro.cbsa) }, select: { computedAt: true } })
    if (row && row.computedAt.getTime() > Date.now() - MARKET_TTL_MS) return (await storedNow(metro.cbsa)) ?? null
    const { track } = await buildMarketTrack(metro)
    await writeBoardFigure(trackKey(metro.cbsa), track)
    return track
  } finally {
    await release(metro.cbsa)
  }
}

const metroByCbsa = async (cbsa: string) => (cbsa === LOUISVILLE_CBSA ? null : (await loadMetros()).find((m) => m.cbsa === cbsa) ?? null)

/** The stored markets a page asks for, without building: a stale one is served and rebuilt after the response. */
export async function readMarketTracks(cbsas: string[]): Promise<MarketTrack[]> {
  const out: MarketTrack[] = []
  for (const cbsa of cbsas) {
    const t = await readBoardFigure<MarketTrack>(trackKey(cbsa)).catch(() => null)
    if (!t) continue
    out.push(t)
    if (isStale(t.builtAt)) {
      const metro = await metroByCbsa(cbsa)
      if (metro) after(() => rebuild(metro).catch((e) => console.error('metro-track rebuild failed', cbsa, e)))
    }
  }
  return out
}

export type MarketLoad = { status: 'ready'; track: MarketTrack } | { status: 'building' } | { status: 'unknown' }

/** One market for the picker: stored if fresh, else built now (about 20-60 s the first time), else "building" while another instance builds it. */
export async function ensureMarketTrack(cbsa: string): Promise<MarketLoad> {
  const metro = await metroByCbsa(cbsa)
  if (!metro) return { status: 'unknown' }
  const stored = await readBoardFigure<MarketTrack>(trackKey(cbsa))
  if (stored && !isStale(stored.builtAt)) return { status: 'ready', track: stored }
  if (stored) {
    after(() => rebuild(metro).catch((e) => console.error('metro-track rebuild failed', cbsa, e)))
    return { status: 'ready', track: stored }
  }
  const built = await rebuild(metro)
  if (built) return { status: 'ready', track: built }
  const now = await storedNow(cbsa)
  return now ? { status: 'ready', track: now } : { status: 'building' }
}

/** Builds Louisville's snapshot and the three default markets. Run by /api/cron/board-figures-roles twice a day (04:35 and 07:35 UTC). */
export async function refreshDemoSnapshot(): Promise<void> {
  await writeBoardFigure(KEY, await buildSnapshot())
  const metros = await loadMetros()
  for (const cbsa of DEFAULT_MARKETS) {
    const metro = metros.find((m) => m.cbsa === cbsa)
    if (metro) await writeBoardFigure(trackKey(cbsa), (await buildMarketTrack(metro)).track)
  }
}

/**
 * The stored snapshot (a primary-key read, cached by readBoardFigure). Only when it is missing or in the old shape, before the
 * cron's first run, is it built here, once per instance at a time.
 */
const buildOnce = memoTtl(10 * 60_000, () => KEY, async () => {
  const snap = await buildSnapshot()
  await writeBoardFigure(KEY, snap).catch(() => {})
  return snap
})
export async function loadDemoSnapshot(): Promise<DemoSnapshot> {
  const stored = await readBoardFigure<DemoSnapshot>(KEY)
  return stored?.v === SNAPSHOT_VERSION ? stored : buildOnce()
}
