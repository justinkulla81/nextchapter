import 'server-only'
import { revalidatePath } from 'next/cache'
import { lookupAreaCode } from '@/lib/market/metro-areas'
import { costsFor } from '@/lib/market/area-costs'
import { getStateCities, getStateCityPlaces, getStateCounties, placeUrl } from '@/lib/places/places'
import { placeKey, placeKeys } from '@/lib/workforce/places'
import { loadCountyContext } from '@/lib/workforce/county-context-data'
import { readBoardFigure, writeBoardFigure } from '@/lib/jobs/stored-board-figures'
import type { JobAggregate } from '@/lib/places/places'
import { prisma } from '@/lib/prisma'
import { ALL_STATE_CODES, stateSlug } from '@/lib/seo/states'
import { getStateCollegeListings } from '@/lib/seo/college-pages'
import { areaSlug, collegePath } from '@/lib/seo/college-bar'
import { FAMILIES, INDUSTRIES, collegeSpecs, compositeSpecs, functionSpecs, industryCitySpecs, industrySpecs, rankCities, rankCityComposite, rankColleges, rankCountyComposite, rankCounties, rankIndustries, rankSkills, skillSpecs, wave1Specs, wave2PlaceSpecs, workforceSpecs, type Spec } from '@/lib/rankings/build-edition'
import { STATE_FIPS } from '@/lib/rankings/regions'
import { profileSpecs, rankProfile } from '@/lib/rankings/wave5-specs'
import { rankSupport, supportSpecs } from '@/lib/rankings/wave6-specs'
import { loadAjcByCounty, loadConferenceEvents, loadFlexStats, loadStateFacts } from '@/lib/rankings/wave6-scan'
import { loadEntityStats, loadProfileCityRows, loadSocGroups } from '@/lib/rankings/wave5-scan'
import { degreeFieldFigures, degreeSpecs, rankDegrees } from '@/lib/rankings/degrees-specs'
import { employerSpecs, rankEmployers } from '@/lib/rankings/employers-specs'
import { employerHrefs, loadEmployerGrowth, loadEmployerStats } from '@/lib/rankings/employers-scan'
import { loadDegreeCityRows, loadDegreeEntities, loadGroupStats, loadSocStats } from '@/lib/rankings/degrees-scan'
import { loadAiPayPremium } from '@/lib/market/ai-pay-premium-data'
import { loadCityStats, loadCountyStats, loadFunctionCityRows, loadIndustryCityRows, loadIndustryStats, loadSkillStats } from '@/lib/rankings/scan'
import { awardEntries } from '@/lib/rankings/awards'
import { RANKING_METHOD } from '@/lib/rankings/method-version'
import { recordRankingMethod, addToAwardBook, awardBookExists, previousEdition, rebuildAwardBook, readPlaceRanksRaw, readRanking, readRankingIndex, readRankingIndexNow, writeDegreeFields, writePlaceRanks, writeRanking, writeRankingIndex } from '@/lib/rankings/store'
import type { BuildGroup, CityStat, CollegeStat, CountyStat, PlaceInfo, PlaceRanks, RankingEdition, RankingIndexEntry } from '@/lib/rankings/types'
import type { Cost } from '@/lib/rankings/living-cost'
import { editionFor } from '@/lib/rankings/cadence'
import { ALL_ROUND, buildMetroStats, principalCity, rankWhitePlaces, whitePlacesSpecs, type MetroStat } from '@/lib/rankings/metro-places'
import { loadCountyFacts, loadMetroWages, loadStatePrograms, loadWhiteCollarByCounty } from '@/lib/rankings/metro-scan'
import { loadMetros } from '@/lib/workforce/metro-compare-data'
import type { Metro } from '@/lib/workforce/metro-compare'
import type { CommunityDoc } from '@/lib/rankings/metro-places'

const titleCase = (s: string) => s.replace(/\b[a-z]/g, (c) => c.toUpperCase())

/** Each city's display name and place-page link, from the place tables, for the states that appear in the scan. */
async function placeInfo(states: string[]): Promise<Map<string, PlaceInfo>> {
  const out = new Map<string, PlaceInfo>()
  for (const st of states) {
    const [places, live] = await Promise.all([getStateCityPlaces(st), getStateCities(st)])
    const ok = new Set(live.map((c) => c.slug))
    for (const p of places) out.set(`${st}|${p.key}`, { name: p.name, href: ok.has(p.slug) ? placeUrl.city(stateSlug(st), p.slug) : null })
  }
  return out
}

/** County pages exist for every county; the slug is the one the place pages use. */
async function countyHrefs(states: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>()
  for (const st of states) for (const c of await getStateCounties(st)) out.set(c.fips, placeUrl.county(stateSlug(st), c.slug))
  return out
}

/**
 * A city's prices for the pay-after-cost-of-living lists: its metro's price parity (all items and housing) and median home value,
 * else its state's. The metro is found through the city's county (place-county.json, CBSA 2023 delineation), so a suburb such as
 * Foster City gets the San Francisco metro, not the state average; the name lookup is the fallback.
 */
export async function makeCostOf(): Promise<(c: CityStat, name: string) => Cost | null> {
  const [{ placeCounty }, metros] = await Promise.all([loadCountyContext(), loadMetros()])
  const metroOf = new Map<string, Metro>()
  for (const m of metros) for (const f of m.counties) metroOf.set(f, m)
  return (c, name) => {
    const fips = [c.city, ...placeKeys(c.city), ...placeKeys(name)].map((k) => placeCounty[`${c.st}|${k}`]).find(Boolean)
    const m = fips ? metroOf.get(fips) : undefined
    const code = m?.cbsa ?? (() => { const hit = lookupAreaCode(name, c.st); return hit?.areaType === 'M' ? hit.areaCode.slice(0, 5) : null })()
    if (code) {
      const area = costsFor({ metroCode: code })
      const rpp = m?.rpp.all ?? area?.rpp
      if (rpp && area && area.name !== 'United States') return { rpp, housingRpp: m?.rpp.housing ?? null, home: area.home ?? null, rent: area.rent ?? null, basis: 'metro' }
    }
    const sf = STATE_FIPS[c.st]
    const state = sf ? costsFor({ stateFips: sf }) : null
    return state?.rpp && state.name !== 'United States' ? { rpp: state.rpp, housingRpp: null, home: state.home ?? null, rent: state.rent ?? null, basis: 'state' } : null
  }
}

/** Every college with published earnings and its page address, and the set of cities (state|placekey) that have a college. */
async function loadColleges(): Promise<{ colleges: CollegeStat[]; collegeCities: Set<string> }> {
  const colleges: CollegeStat[] = []
  const collegeCities = new Set<string>()
  for (const st of ALL_STATE_CODES) {
    const list = await getStateCollegeListings(st).catch(() => [])
    for (const c of list) {
      if (c.city) collegeCities.add(`${st}|${placeKey(c.city)}`)
      if (c.earnings10 == null || !c.enrollment) continue
      colleges.push({
        unitid: c.unitid, name: c.name, st, href: collegePath(areaSlug(st), c.slug), control: c.control, level: c.level,
        enrollment: c.enrollment, earnings10: c.earnings10, completionRate: c.completionRate, netPrice: c.netPrice,
      })
    }
  }
  return { colleges, collegeCities }
}

/** Adds our openings, the unemployed and the American Job Centers to each county, for the openings-per-unemployed and all-round lists. */
async function withCountyJobs(counties: CountyStat[]): Promise<CountyStat[]> {
  const [agg, { placeCounty }, centers] = await Promise.all([
    readBoardFigure<JobAggregate>('places-job-aggregate'),
    loadCountyContext(),
    prisma.americanJobCenter.groupBy({ by: ['countyFips'], _count: { _all: true } }),
  ])
  const openings = new Map<string, number>()
  for (const [st, , cities] of agg ?? []) for (const [key, n] of cities) {
    const fips = placeCounty[`${st}|${key}`]
    if (fips) openings.set(fips, (openings.get(fips) ?? 0) + n)
  }
  const ajc = new Map(centers.flatMap((c) => (c.countyFips ? [[c.countyFips, c._count._all] as const] : [])))
  return counties.map((c) => ({ ...c, openings: openings.get(c.fips) ?? 0, ajc: ajc.get(c.fips) ?? 0 }))
}

export interface BuildResult { group: BuildGroup; edition: string; built: number; skipped: string[]; cities?: number; counties?: number }

/**
 * Keys a city the way the place pages key it. A posting's city ("st. louis", "foster city") is matched to a place by its own
 * spelling, then by the normalised one ("st louis"), so "Foster City" keeps its name and link; if two spellings both qualify, the
 * bigger sample stands.
 */
function keyCities(raw: CityStat[], has: (key: string) => boolean): CityStat[] {
  const keyed = new Map<string, CityStat>()
  for (const c of raw) {
    const city = [c.city, placeKey(c.city)].find((x) => x && has(`${c.st}|${x}`)) ?? c.city
    const k = `${c.st}|${city}`
    if (!keyed.has(k) || (keyed.get(k) as CityStat).n < c.n) keyed.set(k, { ...c, city })
  }
  return [...keyed.values()]
}

/**
 * Builds one group's lists for this month and stores them. The groups run as separate monthly jobs so that each stays inside the
 * time limit: "places" (cities and counties), "functions" (job-family city lists) and "skills" (AI skills, tools, certifications).
 */
export async function buildRankings(group: BuildGroup = 'places', now = new Date()): Promise<BuildResult> {
  // A quarterly group (best places) rebuilt between quarters rewrites its current edition rather than starting a monthly one.
  const current = group === 'metro' ? (await readRankingIndex()).find((x) => x.slug === ALL_ROUND.slug)?.edition ?? null : null
  const edition = editionFor(group, now, current)
  const builtAt = now.toISOString()
  const prevEd = previousEdition(edition)
  const built: { ed: RankingEdition; spec: Spec }[] = []
  const skipped: string[] = []
  let specs: Spec[] = []
  let cityCount: number | undefined
  let countyCount: number | undefined
  const prevRanksOf = async (slug: string) => {
    const prev = await readRanking(slug, prevEd).catch(() => null)
    return prev ? new Map(prev.rows.map((r) => [r.key, r.rank])) : null
  }

  if (group === 'metro') {
    const [metros, { context, placeCounty }, communityDoc] = await Promise.all([loadMetros(), loadCountyContext(), import('@/lib/rankings/data/county-community.json').then((m) => m.default)])
    const [postings, { facts }, statePrograms, wages, ctGrowth] = await Promise.all([loadWhiteCollarByCounty(placeCounty), loadCountyFacts(placeCounty), loadStatePrograms(), loadMetroWages(), import('@/lib/rankings/data/ct-metro-growth.json').then((m) => m.default)])
    const stats = buildMetroStats({
      metros: metros.map((m) => ({ cbsa: m.cbsa, name: m.name, counties: m.counties, rpp: m.rpp.all ?? null, housingRpp: m.rpp.housing })),
      counties: facts, postings, context, community: communityDoc as unknown as CommunityDoc,
      housing: (cbsa) => costsFor({ metroCode: cbsa }),
      statePrograms,
      wages,
      growthOverride: new Map(Object.entries(ctGrowth.metros as unknown as Record<string, [number, number]>)),
    })
    // Every metro's figures, for the workforce portal's peer comparison (src/lib/workforce/peer-compare.ts): one row, ~0.4 MB.
    await writeBoardFigure('metro-stats', { builtAt, edition, metros: stats }).catch((e) => console.error('[rankings] metro-stats', e))
    // A metro links to its first-named city's place page, else to its most populous county's page.
    const states = [...new Set(stats.map((m) => m.st).filter(Boolean))]
    const info = await placeInfo(states)
    const hrefs = await countyHrefs([...new Set([...facts.values()].map((f) => f.st))])
    const link = (m: MetroStat) => {
      const city = info.get(`${m.st}|${placeKey(principalCity(m.name))}`)?.href
      if (city) return city
      const big = [...m.counties].sort((a, b) => (facts.get(b)?.population ?? 0) - (facts.get(a)?.population ?? 0))[0]
      return big ? hrefs.get(big) ?? null : null
    }
    specs = whitePlacesSpecs()
    for (const spec of specs) {
      const ed = rankWhitePlaces(spec, stats, link, edition, builtAt, await prevRanksOf(spec.slug))
      if (ed) built.push({ ed, spec })
      else skipped.push(spec.slug)
    }
  } else if (group === 'skills') {
    specs = skillSpecs()
    const { stats, totals } = await loadSkillStats()
    for (const spec of specs) {
      const ed = rankSkills(spec, stats, totals, edition, builtAt, await prevRanksOf(spec.slug))
      if (ed) built.push({ ed, spec })
      else skipped.push(spec.slug)
    }
    // The industry lists build in this group too: one more pass over the board, no city work.
    const industries = industrySpecs()
    specs = [...specs, ...industries]
    const industryStats = await loadIndustryStats()
    for (const spec of industries) {
      const ed = rankIndustries(spec, industryStats, edition, builtAt, await prevRanksOf(spec.slug))
      if (ed) built.push({ ed, spec })
      else skipped.push(spec.slug)
    }
  } else if (group === 'industry') {
    const codes = INDUSTRIES.map((i) => i.code)
    const [citiesRaw, indRows] = await Promise.all([loadCityStats(), loadIndustryCityRows(codes)])
    const info = await placeInfo([...new Set(citiesRaw.map((c) => c.st))])
    const cities = keyCities(citiesRaw, (k) => info.has(k))
    cityCount = cities.length
    const infoOf = (c: CityStat): PlaceInfo => info.get(`${c.st}|${c.city}`) ?? { name: titleCase(c.city), href: null }
    const costOf = await makeCostOf()
    const ctx = { costOf: (c: CityStat) => costOf(c, infoOf(c).name) }
    const base = new Map(cities.map((c) => [`${c.st}|${c.city}`, c]))
    specs = industryCitySpecs()
    for (const spec of specs) {
      const slice: CityStat[] = []
      for (const r of indRows) {
        if (r.industry !== spec.fn) continue
        const b = base.get(`${r.st}|${placeKey(r.city) || r.city}`) ?? base.get(`${r.st}|${r.city}`)
        if (!b) continue
        slice.push({ ...b, n: r.n, paid: r.paid, payMed: r.payMed, cityN: b.n, entry: 0, ai: 0, remote: 0, eng: 0, engPaid: 0, engPay: null, mid: 0, exec: 0 })
      }
      const ed = rankCities(spec, slice, infoOf, ctx, edition, builtAt, await prevRanksOf(spec.slug))
      if (ed) built.push({ ed, spec })
      else skipped.push(spec.slug)
    }
  } else if (group === 'profile') {
    // Two batches, never all at once: each long read holds a pooled connection for its whole transaction (~100 s), and the pool is
    // RUNTIME_POOL_SIZE (8). All ten together left the build stalled on a connection until the time limit (rankings-refresh, 2026-11-17).
    const [citiesRaw, entities, cityRows, socGroups, premiums] = await Promise.all([loadCityStats(), loadEntityStats(), loadProfileCityRows(), loadSocGroups(), loadAiPayPremium().catch(() => [])])
    const [socs, groups, degreeEntities, degreeCityRows] = await Promise.all([loadSocStats(), loadGroupStats(), loadDegreeEntities(), loadDegreeCityRows()])
    const info = await placeInfo([...new Set(citiesRaw.map((c) => c.st))])
    const cities = keyCities(citiesRaw, (k) => info.has(k))
    cityCount = cities.length
    const infoOf = (c: CityStat): PlaceInfo => info.get(`${c.st}|${c.city}`) ?? { name: titleCase(c.city), href: null }
    const baseMap = new Map(cities.map((c) => [`${c.st}|${c.city}`, c]))
    const data = { entities, cityRows, socGroups, premiums, base: (r: { st: string; city: string }) => baseMap.get(`${r.st}|${placeKey(r.city) || r.city}`) ?? baseMap.get(`${r.st}|${r.city}`), info: infoOf }
    specs = profileSpecs()
    for (const spec of specs) {
      const ed = rankProfile(spec, data, edition, builtAt, await prevRanksOf(spec.slug))
      if (ed) built.push({ ed, spec })
      else skipped.push(spec.slug)
    }
    // The degree lists build in this group too: their reads join postings to the BLS occupation table.
    const degreeData = { socs, groups, entities: degreeEntities, cityRows: degreeCityRows, base: data.base, info: infoOf }
    const degrees = degreeSpecs()
    specs = [...specs, ...degrees]
    // The majors pages read this one small row, not the editions.
    await writeDegreeFields(degreeFieldFigures(groups, edition))
    for (const spec of degrees) {
      const ed = rankDegrees(spec, degreeData, edition, builtAt, await prevRanksOf(spec.slug))
      if (ed) built.push({ ed, spec })
      else skipped.push(spec.slug)
    }
  } else if (group === 'support') {
    const [rawCounties, ajc, states, events, flex] = await Promise.all([loadCountyStats(), loadAjcByCounty(), loadStateFacts(), loadConferenceEvents(), loadFlexStats()])
    const hrefs = await countyHrefs([...new Set(rawCounties.map((c) => c.st))])
    const counties: CountyStat[] = rawCounties.map((c) => ({ ...c, href: hrefs.get(c.fips) ?? c.href, ajc: ajc.get(c.fips) ?? 0 }))
    countyCount = counties.length
    const info = await placeInfo([...new Set(events.map((e) => e.st))])
    const place = (st: string, city: string) => {
      const k = [placeKey(city), city.toLowerCase()].find((x) => info.has(`${st}|${x}`)) ?? placeKey(city)
      return { key: `${st}|${k}`, info: info.get(`${st}|${k}`) ?? { name: titleCase(city), href: null } }
    }
    const data = { states, counties, events, flex, place }
    specs = supportSpecs()
    for (const spec of specs) {
      const ed = rankSupport(spec, data, edition, builtAt, await prevRanksOf(spec.slug))
      if (ed) built.push({ ed, spec })
      else skipped.push(spec.slug)
    }
    // The employer hiring lists build in this group too: one more pass over the board, no city work.
    const [employers, growth] = await Promise.all([loadEmployerStats(), loadEmployerGrowth()])
    const href = await employerHrefs([...employers.sort((a, b) => b.n - a.n).slice(0, 1500).map((e) => e.name), ...growth.map((g) => g.name)])
    const employerLists = employerSpecs()
    specs = [...specs, ...employerLists]
    for (const spec of employerLists) {
      const ed = rankEmployers(spec, { employers, growth, href }, edition, builtAt, await prevRanksOf(spec.slug))
      if (ed) built.push({ ed, spec })
      else skipped.push(spec.slug)
    }
  } else if (group === 'workforce') {
    const raw = await loadCountyStats()
    const hrefs = await countyHrefs([...new Set(raw.map((c) => c.st))])
    const counties: CountyStat[] = raw.map((c) => ({ ...c, href: hrefs.get(c.fips) ?? c.href }))
    countyCount = counties.length
    specs = workforceSpecs()
    for (const spec of specs) {
      const ed = rankCounties(spec, counties, edition, builtAt, await prevRanksOf(spec.slug))
      if (ed) built.push({ ed, spec })
      else skipped.push(spec.slug)
    }
  } else if (group === 'college') {
    const [citiesRaw, { colleges, collegeCities }] = await Promise.all([loadCityStats(), loadColleges()])
    const info = await placeInfo([...new Set(citiesRaw.map((c) => c.st))])
    const cities = keyCities(citiesRaw, (k) => info.has(k))
    cityCount = cities.length
    const infoOf = (c: CityStat): PlaceInfo => info.get(`${c.st}|${c.city}`) ?? { name: titleCase(c.city), href: null }
    const perState = new Map<string, number>()
    for (const c of colleges) if (c.enrollment >= 500) perState.set(c.st, (perState.get(c.st) ?? 0) + 1)
    specs = collegeSpecs([...perState].filter(([, n]) => n >= 8).map(([st]) => st).sort())
    const towns = cities.filter((c) => collegeCities.has(`${c.st}|${c.city}`))
    for (const spec of specs) {
      const prev = await prevRanksOf(spec.slug)
      const ed = spec.measure === 'collegepay'
        ? rankColleges(spec, colleges, edition, builtAt, prev)
        : rankCities(spec, towns, infoOf, { costOf: () => null }, edition, builtAt, prev)
      if (ed) built.push({ ed, spec })
      else skipped.push(spec.slug)
    }
  } else {
    const [citiesRaw, extra] = await Promise.all([
      loadCityStats(),
      group === 'functions' ? loadFunctionCityRows(FAMILIES.map((f) => f.fn)) : loadCountyStats(),
    ])
    const info = await placeInfo([...new Set(citiesRaw.map((c) => c.st))])
    const cities = keyCities(citiesRaw, (k) => info.has(k))
    cityCount = cities.length
    const infoOf = (c: CityStat): PlaceInfo => info.get(`${c.st}|${c.city}`) ?? { name: titleCase(c.city), href: null }
    const costOf = await makeCostOf()
    const ctx = { costOf: (c: CityStat) => costOf(c, infoOf(c).name) }
    const byState = new Map<string, number>()
    for (const c of cities) byState.set(c.st, (byState.get(c.st) ?? 0) + c.n)
    const topStates = [...byState].sort((a, b) => b[1] - a[1]).map(([st]) => st)

    if (group === 'functions') {
      specs = functionSpecs()
      const base = new Map(cities.map((c) => [`${c.st}|${c.city}`, c]))
      const rows = extra as Awaited<ReturnType<typeof loadFunctionCityRows>>
      for (const spec of specs) {
        // One family's openings by city, carrying the city's concentration and employers; the family's counts replace the city's.
        const slice: CityStat[] = []
        for (const r of rows) {
          if (r.fn !== spec.fn) continue
          const b = base.get(`${r.st}|${placeKey(r.city) || r.city}`)
          if (!b) continue
          slice.push({ ...b, n: r.n, paid: r.paid, payMed: r.payMed, cityN: b.n, entry: 0, ai: 0, remote: 0, eng: 0, engPaid: 0, engPay: null, mid: 0, exec: 0 })
        }
        const ed = rankCities(spec, slice, infoOf, ctx, edition, builtAt, await prevRanksOf(spec.slug))
        if (ed) built.push({ ed, spec })
        else skipped.push(spec.slug)
      }
    } else {
      const hrefs = await countyHrefs([...new Set((extra as CountyStat[]).map((c) => c.st))])
      const counties: CountyStat[] = (extra as CountyStat[]).map((c) => ({ ...c, href: hrefs.get(c.fips) ?? c.href }))
      countyCount = counties.length
      const countiesJobs = await withCountyJobs(counties)
      specs = [...wave1Specs(topStates), ...wave2PlaceSpecs(), ...compositeSpecs()]
      for (const spec of specs) {
        const prev = await prevRanksOf(spec.slug)
        const m = spec.measure
        const ed = m === 'cgrad' || m === 'cmid' || m === 'cremote' || m === 'cai' ? rankCityComposite(spec, cities, infoOf, ctx, edition, builtAt, prev)
          : m === 'coverall' || m === 'claidoff' ? rankCountyComposite(spec, countiesJobs, edition, builtAt, prev)
          : m === 'perunemp' ? rankCounties(spec, countiesJobs, edition, builtAt, prev)
          : m === 'growth' || m === 'infogrowth' ? rankCounties(spec, counties, edition, builtAt, prev)
          : rankCities(spec, cities, infoOf, ctx, edition, builtAt, prev)
        if (ed) built.push({ ed, spec })
        else skipped.push(spec.slug)
      }
    }
  }

  // Store the editions, then merge this group's entries into the index and its places into the place-rank figure.
  const entries: RankingIndexEntry[] = []
  const earlier = new Map((await readRankingIndexNow()).map((e) => [e.slug, e.editions]))
  const placeRanks: PlaceRanks = {}
  for (const { ed } of built) {
    await writeRanking(ed)
    entries.push({
      slug: ed.slug, edition, title: ed.title, family: ed.family, measure: ed.measure, scopeKind: ed.scope.kind, scopeId: ed.scope.id, scopeName: ed.scope.name,
      topName: ed.rows[0].name, topValueLabel: ed.rows[0].valueLabel, places: ed.rows.length, group,
      editions: [...new Set([edition, ...(earlier.get(ed.slug) ?? [])])].sort().reverse(),
    })
    if (ed.placeNoun === 'cities' || ed.placeNoun === 'counties') {
      for (const r of ed.rows.slice(0, 25)) (placeRanks[r.key] ??= []).push({ slug: ed.slug, title: ed.title, rank: r.rank, valueLabel: r.valueLabel, places: ed.rows.length })
    }
  }
  const mine = new Set(specs.map((x) => x.slug))
  const index = (await readRankingIndexNow()).filter((e) => !mine.has(e.slug) && (e.group ?? 'places') !== group)
  await writeRankingIndex([...index, ...entries])
  // Pages are cached for hours; a list built for the first time would otherwise keep showing the redirect it cached while empty.
  try {
    for (const e of entries) {
      revalidatePath(`/rankings/${e.slug}`)
      revalidatePath(`/rankings/${e.slug}/latest.json`)
      revalidatePath(`/rankings/${e.slug}/latest.csv`)
    }
    revalidatePath('/rankings')
    revalidatePath('/rankings/topic/[family]', 'page')
    // The month's own page is a redirect (or a shorter list) until this group is in it, and is otherwise kept a day.
    revalidatePath('/rankings/archive')
    revalidatePath('/rankings/archive/[edition]', 'page')
  } catch (err) {
    console.error('rankings: revalidate failed', err instanceof Error ? err.message : String(err))
  }
  // Every month's placings are kept (awards.ts). The first build after they shipped rebuilds them from the stored editions, so
  // the months already published are included; after that each build adds its own.
  if (await awardBookExists()) await addToAwardBook(built.flatMap(({ ed }) => awardEntries(ed)))
  else await rebuildAwardBook()
  if (group !== 'skills') {
    const merged: PlaceRanks = {}
    for (const [k, list] of Object.entries(await readPlaceRanksRaw())) {
      const keep = list.filter((x) => !mine.has(x.slug))
      if (keep.length) merged[k] = keep
    }
    for (const [k, list] of Object.entries(placeRanks)) merged[k] = [...(merged[k] ?? []), ...list]
    for (const k of Object.keys(merged)) merged[k].sort((a, b) => a.rank - b.rank)
    await writePlaceRanks(merged)
  }
  await recordRankingMethod(group, RANKING_METHOD[group])
  return { group, edition, built: entries.length, skipped, cities: cityCount, counties: countyCount }
}
