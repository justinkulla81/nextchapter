import 'server-only'
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { memoTtl } from '@/lib/db/heavy'
import { readBoardFigure, writeBoardFigure } from '@/lib/jobs/stored-board-figures'
import { PUBLIC_JOB_LIVE_SQL, PUBLIC_JOB_STATIC_SQL } from '@/lib/jobs/public-job-page-server'
import { costsFor } from '@/lib/market/area-costs'
import { loadCountyContext } from '@/lib/workforce/county-context-data'
import { loadMetros } from '@/lib/workforce/metro-compare-data'
import { cityFromAddress, countyKey, placeKey, placeKeys } from '@/lib/workforce/places'
import { naicsSector } from '@/lib/workforce/sector'
import {
  ALL_METROS, DEGREE_SOCS, occupationTitle, sectorMix,
  type Count, type DemoJob, type DemoSnapshot, type LayoffEmployer, type MetroFacts, type MetroKey, type MetroTracking, type Occupation,
} from './louisville-talent'

// The snapshot behind https://launchyournextchapter.com/demo/louisville-talent. One build reads, for four metros:
//   - live public openings grouped by (state, city) in the five states the metros touch: ~1,500 rows x ~40 B
//   - the metros' openings counted by occupation (~1,200 rows x ~30 B)
//   - their degree openings, narrow columns and six skills each (~10,000 rows x ~250 B)
//   - WARN notices of the last 90 days in those five states (~300 rows x ~200 B) and the laid-off employers' degree postings
//     by occupation (~500 rows x ~40 B)
//   - 4 entries of the stored metro-stats figure and ~50 CountyLabor rows
// About 3 MB a build, run twice a day by the board-figures-roles cron and stored in BoardFigure: ~6 MB a day. The page reads the
// stored row (~60 KB, a primary-key read held five minutes per instance and six hours in the shared cache), never the scan.

const DAY = 86_400_000
const STATES = ['KY', 'IN', 'TX', 'TN', 'IL']

/** "31" → "31-33": WARN filings give a two-digit code; the county data and the match groups use the combined sectors. */
const sectorCode = (s: string | null) => (s == null ? null : ['31', '32', '33'].includes(s) ? '31-33' : ['44', '45'].includes(s) ? '44-45' : ['48', '49'].includes(s) ? '48-49' : s)

async function bounded<T>(run: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRawUnsafe(`SET LOCAL statement_timeout = '120s'`)
    return run(tx)
  }, { timeout: 280_000, maxWait: 15_000 })
}

const payText = (min: number | null, max: number | null, period: string | null) => {
  if (!min || (period !== 'year' && period !== 'hour')) return null
  const f = (n: number) => (period === 'hour' ? `$${n.toFixed(n % 1 ? 2 : 0)}` : `$${Math.round(n / 1000)}k`)
  return `${f(min)}${max && max > min ? `–${f(max)}` : ''} ${period === 'hour' ? 'an hour' : 'a year'}`
}

interface StatRow { cbsa: string; payMed: number | null; openingsPer1k: number | null; layoffsPer1k: number | null; longCommute: number | null; enrollPer1k: number | null }

export async function buildSnapshot(): Promise<DemoSnapshot> {
  const [metroList, { context, placeCounty }] = await Promise.all([loadMetros(), loadCountyContext()])
  const defs = ALL_METROS.map((d) => ({ ...d, metro: metroList.find((m) => m.cbsa === d.cbsa)! }))
  const countyMetro = new Map<string, MetroKey>()
  for (const d of defs) for (const f of d.metro.counties) countyMetro.set(f, d.key)
  const allCounties = [...countyMetro.keys()]
  const since90 = new Date(Date.now() - 90 * DAY)

  const [cityRows, labor, stats, notices] = await Promise.all([
    bounded((tx) => tx.$queryRaw<{ st: string; city: string }[]>`
      SELECT DISTINCT "locationState" AS st, lower("locationCity") AS city FROM "ExclusiveJobPosting"
      WHERE ${PUBLIC_JOB_STATIC_SQL} AND "locationState" = ANY(${STATES}::text[]) AND "locationCity" IS NOT NULL`),
    prisma.countyLabor.findMany({ where: { fips: { in: allCounties } }, select: { fips: true, state: true, nameKey: true, laborForce: true, unemployed: true, period: true } }),
    prisma.$queryRaw<{ m: StatRow }[]>`
      SELECT m FROM "BoardFigure", jsonb_array_elements(payload->'metros') m
      WHERE key = 'metro-stats' AND m->>'cbsa' = ANY(${defs.map((d) => d.cbsa)}::text[])`,
    prisma.warnNotice.findMany({
      where: { dismissedAt: null, state: { in: STATES }, OR: [{ noticeDate: { gte: since90 } }, { noticeDate: null, effectiveDate: { gte: since90 } }] },
      select: { state: true, county: true, address: true, employer: true, employees: true, industry: true, companyId: true, noticeDate: true, effectiveDate: true },
      take: 2000,
    }),
  ])

  // Each (state, city) the board names, placed in its county and so in a metro.
  const pairs: { st: string; city: string; k: MetroKey }[] = []
  for (const r of cityRows) {
    const fips = placeKeys(r.city).map((k) => placeCounty[`${r.st}|${k}`]).find(Boolean)
    const k = fips ? countyMetro.get(fips) : undefined
    if (k) pairs.push({ st: r.st, city: r.city, k })
  }
  // No table alias: PUBLIC_JOB_LIVE_SQL names "ExclusiveJobPosting".id.
  const join = Prisma.sql`JOIN unnest(${pairs.map((p) => p.st)}::text[], ${pairs.map((p) => p.city)}::text[], ${pairs.map((p) => p.k)}::text[]) AS m(st, city, k)
    ON "ExclusiveJobPosting"."locationState" = m.st AND lower("ExclusiveJobPosting"."locationCity") = m.city`
  const where = Prisma.sql`${PUBLIC_JOB_STATIC_SQL} AND ${PUBLIC_JOB_LIVE_SQL}`
  const degree = Prisma.sql`left("socCode", 7) = ANY(${DEGREE_SOCS}::text[])`

  // Two passes over the metros' live openings (~19,000 rows on 2026-12-20, through the place index): counts by occupation, then
  // the degree openings themselves, narrow (~10,000 rows x ~250 B), which are summed here.
  const [occRows, degreeRows] = await bounded(async (tx) => [
    await tx.$queryRaw<{ k: MetroKey; soc: string | null; n: number; fresh: number }[]>`
      SELECT m.k, left("socCode", 7) AS soc, count(*)::int AS n, count(*) FILTER (WHERE "createdAt" > now() - interval '30 days')::int AS fresh
      FROM "ExclusiveJobPosting" ${join} WHERE ${where} GROUP BY 1, 2`,
    await tx.$queryRaw<{ k: MetroKey; id: string; title: string; company: string; city: string | null; soc: string; at: Date; smin: number | null; smax: number | null; period: string | null; skills: string[] }[]>`
      SELECT m.k, id, title, "companyName" AS company, "locationCity" AS city, left("socCode", 7) AS soc, "createdAt" AS at,
        "salaryMin" AS smin, "salaryMax" AS smax, "payPeriod" AS period, skills[1:6] AS skills
      FROM "ExclusiveJobPosting" ${join} WHERE ${where} AND ${degree}`,
  ] as const)

  // Layoffs: placed by the county a notice names, else the city in its address (the rankings' rule).
  const byCountyName = new Map(labor.map((l) => [`${l.state}|${l.nameKey}`, l.fips]))
  const placed: { k: MetroKey; n: (typeof notices)[number] }[] = []
  // Some states list one notice twice (same employer, date and headcount): count it once.
  const seen = new Set<string>()
  for (const n of notices) {
    const dup = `${n.state}|${n.employer.toLowerCase()}|${n.noticeDate?.toISOString() ?? n.effectiveDate?.toISOString()}|${n.employees}|${(n.address ?? '').toLowerCase()}`
    if (seen.has(dup)) continue
    seen.add(dup)
    const st = n.state as string
    let fips = (n.county ?? '').split(/[,;/&]| and /i).map((c) => byCountyName.get(`${st}|${countyKey(c)}`)).find((f) => f && countyMetro.has(f))
    if (!fips) {
      const city = cityFromAddress(n.address, st)
      fips = city ? [placeKey(city), ...placeKeys(city)].map((k) => placeCounty[`${st}|${k}`]).find((f) => f && countyMetro.has(f)) : undefined
    }
    const k = fips ? countyMetro.get(fips) : undefined
    if (k) placed.push({ k, n })
  }
  const companyIds = [...new Set(placed.map((p) => p.n.companyId).filter((c): c is string => !!c))].slice(0, 300)
  const companyOcc = companyIds.length
    ? await bounded((tx) => tx.$queryRaw<{ cid: string; soc: string; n: number }[]>`
        SELECT "companyId" AS cid, left("socCode", 7) AS soc, count(*)::int AS n FROM "ExclusiveJobPosting"
        WHERE "companyId" = ANY(${companyIds}::text[]) AND status = 'approved' AND "archivedAt" IS NULL AND ${degree}
        GROUP BY 1, 2`)
    : []
  const occByCompany = new Map<string, Occupation[]>()
  for (const r of companyOcc) {
    const list = occByCompany.get(r.cid) ?? []
    list.push({ soc: r.soc, title: occupationTitle(r.soc), n: r.n })
    occByCompany.set(r.cid, list)
  }
  for (const list of occByCompany.values()) list.sort((a, b) => b.n - a.n).splice(5)

  const group = <T extends { k: MetroKey }>(rows: T[], k: MetroKey) => rows.filter((r) => r.k === k)
  /** The most frequent values, counted case-blind and shown as first seen. */
  const top = (values: string[], n = 10): Count[] => {
    const m = new Map<string, Count>()
    for (const v of values) {
      if (!v || /^(confidential|undisclosed|n\/a)$/i.test(v.trim())) continue
      const key = v.trim().toLowerCase()
      const cur = m.get(key) ?? { label: v.trim(), n: 0 }
      cur.n++
      m.set(key, cur)
    }
    return [...m.values()].sort((a, b) => b.n - a.n).slice(0, n)
  }
  const degreeSet = new Set(DEGREE_SOCS)

  const tracking: MetroTracking[] = defs.map((d) => {
    const occ = group(occRows, d.key)
    const deg = occ.filter((o) => o.soc && degreeSet.has(o.soc))
    const mine = placed.filter((p) => p.k === d.key)
    const employers = new Map<string, LayoffEmployer>()
    for (const { n } of mine) {
      const key = n.companyId ?? n.employer.toLowerCase()
      const date = (n.noticeDate ?? n.effectiveDate)?.toISOString().slice(0, 10) ?? null
      const cur = employers.get(key) ?? { employer: n.employer, workers: 0, date, occupations: n.companyId ? occByCompany.get(n.companyId) ?? [] : [], sector: sectorCode(naicsSector(n.industry)) }
      cur.workers += n.employees ?? 0
      if (date && (!cur.date || date > cur.date)) cur.date = date
      employers.set(key, cur)
    }
    return {
      key: d.key,
      live: occ.reduce((s, o) => s + o.n, 0),
      degree: deg.reduce((s, o) => s + o.n, 0),
      degreeNew30d: deg.reduce((s, o) => s + o.fresh, 0),
      topTitles: top(group(degreeRows, d.key).map((r) => r.title)),
      topEmployers: top(group(degreeRows, d.key).map((r) => r.company)),
      topSkills: top(group(degreeRows, d.key).flatMap((r) => r.skills ?? [])),
      topOccupations: deg.sort((a, b) => b.n - a.n).slice(0, d.key === 'louisville' ? 120 : 12).map((o) => ({ soc: o.soc!, title: occupationTitle(o.soc!), n: o.n })),
      layoffs: {
        notices: mine.length,
        workers: mine.reduce((s, p) => s + (p.n.employees ?? 0), 0),
        employers: [...employers.values()].sort((a, b) => b.workers - a.workers).slice(0, 25),
        states: [...new Set(d.metro.counties.map((f) => labor.find((l) => l.fips === f)?.state).filter((s): s is string => !!s))],
      },
    }
  })

  const statOf = new Map(stats.map((s) => [s.m.cbsa, s.m]))
  const facts: MetroFacts[] = defs.map((d) => {
    const s = statOf.get(d.cbsa)
    const area = costsFor({ metroCode: d.cbsa })
    let u = 0, lf = 0, period: string | null = null
    for (const l of labor) {
      if (!d.metro.counties.includes(l.fips) || !l.laborForce || l.unemployed == null) continue
      u += l.unemployed; lf += l.laborForce
      if (l.period && l.period !== 'none' && (!period || l.period > period)) period = l.period
    }
    return {
      key: d.key, cbsa: d.cbsa, name: d.name,
      rpp: d.metro.rpp.all ?? null, housingRpp: d.metro.rpp.housing,
      home: area?.home ?? null, rent: area?.rent ?? null,
      payMed: s?.payMed ?? null,
      unemployment: lf > 0 ? { rate: Math.round((u / lf) * 1000) / 10, period } : null,
      openingsPer1k: s?.openingsPer1k ?? null, layoffsPer1k: s?.layoffsPer1k ?? null,
      longCommute: s?.longCommute ?? null, enrollPer1k: s?.enrollPer1k ?? null,
      ...sectorMix(context, d.metro.counties),
    }
  })

  const louisvilleJobs: DemoJob[] = group(degreeRows, 'louisville').sort((a, b) => +b.at - +a.at).slice(0, 300).map((j) => ({ id: j.id, title: j.title, company: j.company, city: j.city, soc: j.soc, pay: payText(j.smin, j.smax, j.period) }))
  return { builtAt: new Date().toISOString(), facts, tracking, louisvilleJobs }
}

const KEY = 'demo-louisville-talent' as const

/** Builds the snapshot and stores it. Run by /api/cron/board-figures-roles twice a day (04:35 and 07:35 UTC). */
export async function refreshDemoSnapshot(): Promise<void> {
  await writeBoardFigure(KEY, await buildSnapshot())
}

/**
 * The stored snapshot (a primary-key read, cached by readBoardFigure). Only when it is missing, before the cron's first run, is it
 * built here, once per instance at a time.
 */
const buildOnce = memoTtl(10 * 60_000, () => KEY, async () => {
  const snap = await buildSnapshot()
  await writeBoardFigure(KEY, snap).catch(() => {})
  return snap
})
export async function loadDemoSnapshot(): Promise<DemoSnapshot> {
  return (await readBoardFigure<DemoSnapshot>(KEY)) ?? buildOnce()
}
