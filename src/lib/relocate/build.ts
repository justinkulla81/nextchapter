import 'server-only'
import { Prisma } from '@prisma/client'
import { revalidatePath } from 'next/cache'
import { prisma } from '@/lib/prisma'
import { costsFor } from '@/lib/market/area-costs'
import { getStateCities, getStateCityPlaces, getStateCounties, placeUrl, type County } from '@/lib/places/places'
import { PUBLIC_JOB_LIVE_SQL, PUBLIC_JOB_STATIC_SQL } from '@/lib/jobs/public-job-page-server'
import { writeBoardFigure } from '@/lib/jobs/stored-board-figures'
import { loadMetroWages } from '@/lib/rankings/metro-scan'
import { weightedMedian } from '@/lib/rankings/metro-places'
import { STATE_FIPS } from '@/lib/rankings/regions'
import { stateSlug } from '@/lib/seo/states'
import { getStateBoards } from '@/lib/seo/workforce-pages'
import { boardCountyKeys } from '@/lib/workforce/board-area'
import { COUNTY_SECTORS, type CountyContextData } from '@/lib/workforce/county-context'
import { loadCountyContext } from '@/lib/workforce/county-context-data'
import { loadMetros } from '@/lib/workforce/metro-compare-data'
import { countyKey, placeKey, placeKeys } from '@/lib/workforce/places'
import { KNOWLEDGE_SECTORS } from '@/lib/workforce/sector'
import { RELOCATE_PROGRAMS, type RelocateProgram } from '@/lib/relocate/programs'
import { areaCityOwners, countyOfProgram } from '@/lib/relocate/match'
import { LIST_PATH, RELOCATE_METHOD, placePath, similarMetros, type RelocateArea, type RelocateSnapshot, type RelocateTitles, type SimilarInput } from '@/lib/relocate/score'

// Builds the cities-that-pay-you-to-move snapshot and stores it as one BoardFigure row ("relocate-places"). Runs monthly in the
// rankings cron (run b) and by hand (?group=relocate); pages read the stored row and never run these reads.
//
// Data per run (rows x bytes): open jobs grouped by (state, city, job family) for the ~20 states the program areas touch, about
// 40,000 rows x ~40 B = ~1.6 MB; the BLS wage table for every metro (~35,000 x ~30 B = ~1 MB, the same read the best-places build
// makes); the program states' county rows and boards through the shared, cached place loaders (~2,000 narrow rows). About 3 MB a
// month, well under the 0.5 GB-a-day bar.

export const RELOCATE_FIGURE_KEY = 'relocate-places' as const
const FIPS_STATE = Object.fromEntries(Object.entries(STATE_FIPS).map(([st, f]) => [f, st]))
const MIN_FLEX_SAMPLE = 30

interface Area { cbsa: string | null; name: string; kind: 'metro' | 'county'; counties: string[]; rpp: number | null }
interface JobRow { st: string; city: string; fn: string | null; n: number; flex: number }

/** Population now and in 2020 for a set of counties (Census, bundled county context). */
function populationOf(context: CountyContextData, counties: string[]): { now: number; then: number } | null {
  let now = 0, then = 0
  for (const f of counties) {
    const p = context.counties[f]?.p
    if (p) { then += p[0]; now += p[1] }
  }
  return now > 0 ? { now, then } : null
}

/** Private-sector jobs by industry for a set of counties, largest first, with each one's share (QCEW, bundled). */
function industriesOf(context: CountyContextData, counties: string[]): { label: string; share: number; code: string }[] {
  const by = new Map<string, number>()
  let total = 0
  for (const f of counties) {
    const row = context.counties[f]
    if (!row) continue
    context.sectors.forEach((code, i) => {
      const v = row.e[2 * i + 1]
      if (v >= 0) { by.set(code, (by.get(code) ?? 0) + v); total += v }
    })
  }
  if (!total) return []
  return [...by.entries()]
    .map(([code, v]) => ({ code, label: COUNTY_SECTORS.find((s) => s.code === code)?.label ?? code, share: v / total }))
    .sort((a, b) => b.share - a.share)
}

const knowledgeShare = (context: CountyContextData, counties: string[]) => {
  const ind = industriesOf(context, counties)
  return ind.length ? ind.filter((x) => KNOWLEDGE_SECTORS.has(x.code)).reduce((s, x) => s + x.share, 0) : null
}

async function loadJobRows(states: string[]): Promise<JobRow[]> {
  return prisma.$queryRaw<JobRow[]>(Prisma.sql`
    SELECT "locationState" AS st, lower("locationCity") AS city, "targetFunction" AS fn, count(*)::int AS n,
      count(*) FILTER (WHERE "workArrangement" IN ('remote', 'hybrid'))::int AS flex
    FROM "ExclusiveJobPosting"
    WHERE ${PUBLIC_JOB_STATIC_SQL} AND ${PUBLIC_JOB_LIVE_SQL} AND "locationState" = ANY(${states}) AND "locationCity" IS NOT NULL
    GROUP BY 1, 2, 3`)
}

/**
 * The newest 20 openings in each city of the areas (titles only), for the list page's résumé check. Once per build: ~600 cities
 * with openings × up to 20 rows × ~120 B, about 1.5 MB.
 */
async function loadTitleRows(states: string[], cities: string[]) {
  return prisma.$queryRaw<{ st: string; ckey: string; id: string; title: string; company: string; city: string | null }[]>(Prisma.sql`
    SELECT st, ckey, id, title, company, city FROM (
      SELECT "locationState" AS st, lower("locationCity") AS ckey, id, title, "companyName" AS company, "locationCity" AS city,
             row_number() OVER (PARTITION BY "locationState", lower("locationCity") ORDER BY "createdAt" DESC) AS rn
      FROM "ExclusiveJobPosting"
      WHERE ${PUBLIC_JOB_STATIC_SQL} AND ${PUBLIC_JOB_LIVE_SQL} AND "locationState" = ANY(${states}) AND lower("locationCity") = ANY(${cities})
    ) x WHERE rn <= 20 ORDER BY rn`)
}

/** Whether the stored snapshot is missing or was built with an older method: one tiny read (the method field only). */
export async function relocateSnapshotStale(): Promise<boolean> {
  const rows = await prisma.$queryRaw<{ m: string | null }[]>`SELECT payload->>'method' AS m FROM "BoardFigure" WHERE key = ${RELOCATE_FIGURE_KEY}`
  return rows[0]?.m !== RELOCATE_METHOD
}

export async function buildRelocatePlaces(now = new Date()): Promise<{ areas: number; missing: string[] }> {
  const [{ context, placeCounty }, metros, wages] = await Promise.all([loadCountyContext(), loadMetros(), loadMetroWages()])
  const metroOf = new Map<string, (typeof metros)[number]>()
  for (const m of metros) for (const f of m.counties) metroOf.set(f, m)

  // Each program's area: its metro, else its county.
  const missing: string[] = []
  const placed: { p: RelocateProgram; fips: string; area: Area }[] = []
  for (const p of RELOCATE_PROGRAMS) {
    const fips = countyOfProgram(p, placeCounty)
    if (!fips) { missing.push(p.slug); continue }
    const m = metroOf.get(fips)
    const area: Area = m
      ? { cbsa: m.cbsa, name: `${m.name.replace(/ (Metro|Micro) Area$/, '')} metro area`, kind: 'metro', counties: m.counties, rpp: m.rpp.all ?? null }
      : { cbsa: null, name: '', kind: 'county', counties: [fips], rpp: null }
    placed.push({ p, fips, area })
  }

  // County names, unemployment and the boards, for every state an area touches.
  const states = [...new Set(placed.flatMap((x) => x.area.counties.map((f) => FIPS_STATE[f.slice(0, 2)]).filter(Boolean)))]
  const countyRows = new Map<string, County>()
  for (const st of states) for (const c of await getStateCounties(st)) countyRows.set(c.fips, c)
  const jobRows = await loadJobRows(states)

  // Jobs by county: each city row goes to its county.
  const jobsByCounty = new Map<string, { n: number; flex: number; fns: Map<string, number> }>()
  for (const r of jobRows) {
    const f = [r.city, ...placeKeys(r.city)].map((k) => placeCounty[`${r.st}|${k}`]).find(Boolean)
    if (!f) continue
    const cur = jobsByCounty.get(f) ?? { n: 0, flex: 0, fns: new Map<string, number>() }
    cur.n += r.n
    cur.flex += r.flex
    if (r.fn) cur.fns.set(r.fn, (cur.fns.get(r.fn) ?? 0) + r.n)
    jobsByCounty.set(f, cur)
  }

  // Every metro's figures, for "similar places".
  const all: SimilarInput[] = metros.flatMap((m) => {
    const pop = populationOf(context, m.counties)
    if (!pop) return []
    const w = wages.get(m.cbsa) ?? []
    return [{ cbsa: m.cbsa, name: m.name.replace(/ (Metro|Micro) Area$/, ''), population: pop.now, rpp: m.rpp.all ?? null, wcShare: knowledgeShare(context, m.counties), payMed: w.length >= 20 ? weightedMedian(w) : null }]
  })

  const areas: RelocateArea[] = []
  for (const { p, fips, area } of placed) {
    const county = countyRows.get(fips)
    if (area.kind === 'county') area.name = county ? `${county.name}, ${p.st}` : p.place
    const pop = populationOf(context, area.counties)
    const jobs = area.counties.map((f) => jobsByCounty.get(f)).filter((x): x is NonNullable<typeof x> => !!x)
    const openings = jobs.reduce((s, j) => s + j.n, 0)
    const flex = jobs.reduce((s, j) => s + j.flex, 0)
    const fns = new Map<string, number>()
    for (const j of jobs) for (const [k, v] of j.fns) fns.set(k, (fns.get(k) ?? 0) + v)
    const w = area.cbsa ? wages.get(area.cbsa) ?? [] : []
    const payMed = w.length >= 20 ? weightedMedian(w) : null
    const cost = area.cbsa ? costsFor({ metroCode: area.cbsa }) : null
    const stateCost = costsFor({ stateFips: STATE_FIPS[p.st] })
    const useMetro = !!(area.rpp && cost && cost.name !== 'United States')
    // White-collar unemployment, weighted by each county's labor force.
    let num = 0, den = 0
    for (const f of area.counties) {
      const c = countyRows.get(f)
      if (c?.wcUnemploymentEst == null || !c.laborForce) continue
      num += c.wcUnemploymentEst * c.laborForce
      den += c.laborForce
    }
    // The board that serves the program's county.
    const boards = await getStateBoards(p.st).catch(() => [])
    const key = county ? countyKey(county.name).replace(/\s+/g, '') : null
    const board = key ? boards.find((b) => { const k = boardCountyKeys(b); return k !== 'all' && k.includes(key) }) ?? boards.find((b) => boardCountyKeys(b) === 'all') : undefined
    // The city's place page, when the city has one.
    const [places, live] = await Promise.all([getStateCityPlaces(p.st), getStateCities(p.st)])
    const liveSlugs = new Set(live.map((c) => c.slug))
    const place = places.find((x) => x.key === placeKey(p.city) && (!county || x.county === county.name)) ?? places.find((x) => x.key === placeKey(p.city))
    const target = { cbsa: area.cbsa ?? undefined, population: pop?.now ?? 0, rpp: useMetro ? area.rpp : stateCost?.rpp ?? null, wcShare: knowledgeShare(context, area.counties), payMed }

    areas.push({
      slug: p.slug,
      areaName: area.name,
      areaKind: area.kind,
      cbsa: area.cbsa,
      counties: area.counties,
      population: pop?.now ?? null,
      populationChangePct: pop && pop.then > 0 ? ((pop.now - pop.then) / pop.then) * 100 : null,
      openings,
      flexShare: openings >= MIN_FLEX_SAMPLE ? flex / openings : null,
      topJobs: [...fns.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([label, n]) => ({ label, n })),
      topIndustries: industriesOf(context, area.counties).slice(0, 3).map(({ label, share }) => ({ label, share })),
      payMed,
      rpp: useMetro ? area.rpp : stateCost?.rpp ?? null,
      costBasis: useMetro ? 'metro' : stateCost?.rpp ? 'state' : null,
      home: (useMetro ? cost?.home : stateCost?.home) ?? null,
      rent: (useMetro ? cost?.rent : stateCost?.rent) ?? null,
      wcUnemp: den ? num / den : null,
      similar: target.population > 0 ? similarMetros(target, all) : [],
      board: board ? { id: board.id, name: board.knownAs ? `${board.knownAs} (${board.name})` : board.name, href: `/workforce-boards/${stateSlug(p.st)}/${board.slug}` } : null,
      placeHref: place && liveSlugs.has(place.slug) ? placeUrl.city(stateSlug(p.st), place.slug) : null,
    })
  }

  const snapshot: RelocateSnapshot = { builtAt: now.toISOString(), method: RELOCATE_METHOD, areas }
  await writeBoardFigure(RELOCATE_FIGURE_KEY, snapshot)

  // The titles for the list page's résumé check: up to 60 a place, taken a round at a time across its cities (newest first in each).
  try {
    const owners = areaCityOwners(RELOCATE_PROGRAMS, placeCounty, metros)
    const keys = [...owners.keys()]
    const titleRows = await loadTitleRows([...new Set(keys.map((k) => k.split('|')[0]))], [...new Set(keys.map((k) => k.split('|')[1]))])
    const bySlug: RelocateTitles['bySlug'] = {}
    for (const r of titleRows) {
      const slug = owners.get(`${r.st}|${r.ckey}`)
      if (slug) (bySlug[slug] ??= []).push({ id: r.id, title: r.title, company: r.company, city: r.city })
    }
    for (const slug of Object.keys(bySlug)) bySlug[slug] = bySlug[slug].slice(0, 60)
    await writeBoardFigure('relocate-titles', { builtAt: now.toISOString(), bySlug } satisfies RelocateTitles)
  } catch (e) {
    console.error('relocate titles build failed:', e instanceof Error ? e.message : e)
  }
  try {
    revalidatePath(LIST_PATH)
    for (const a of areas) revalidatePath(placePath(a.slug))
  } catch {}
  return { areas: areas.length, missing }
}
