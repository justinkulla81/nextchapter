import 'server-only'
import { prisma } from '@/lib/prisma'
import { memoTtl } from '@/lib/db/heavy'
import { readBoardFigure, writeBoardFigure } from '@/lib/jobs/stored-board-figures'
import { bounded, joinPairs, LIVE, metroPairs, payText } from '@/lib/demo/louisville-talent-data'
import { statesForCounties } from '@/lib/demo/louisville-talent'
import { homeMetro } from '@/lib/places/home-metro'
import type { HomePlace } from '@/lib/campaigns/campaign-links'
import { loadMetros } from '@/lib/workforce/metro-compare-data'
import type { Metro } from '@/lib/workforce/metro-compare'
import { loadCountyContext } from '@/lib/workforce/county-context-data'
import { cityFromAddress, placeKey, placeKeys } from '@/lib/workforce/places'
import { mapNoticeSectors } from '@/lib/warn/industry-sector-run'
import { isSectorCode, type SectorCode } from '@/lib/warn/industry-sector'
import { orgMarkets } from './org-markets'
import { PAY } from '@/lib/seo/job-titles'
import { MIN_SIMILARITY, type AiBySoc, type AiPay, type SimilarBySoc } from './ai-retraining'
import { shortMetroName } from './org-markets-rules'
import {
  INDUSTRY_SECTORS, matchOccupations, readLayoffMin, readTodosDone, readTrackedIndustries, regionSectors, industryTodos, weekIndex, industryOccupations,
  type IndustryEvent, type IndustryLayoffsFigure, type PlaceCount, type RegionIndustries, type SectorLayoffs,
} from './industries'

// The reads behind industry tracking (./industries.ts). Three stored figures, each a primary-key read when a page opens:
//   'region-industries:<cbsa>'  the region's private-sector jobs by NAICS sector against the US (BLS QCEW, ~3 KB), refreshed monthly
//                               from the keyless QCEW open data files (the region's counties and the US, ~5 MB downloaded, no
//                               database read); the bundled 2025 annual county figures stand in until the first fetch.
//   'industry-layoffs'          layoffs nationwide by sector, last 180 days (~60 KB), rebuilt daily from WarnNotice: notices with a
//                               sector, narrow (~200 B), ~1,700 rows = ~0.35 MB a run, plus two counts on the noticeDate index.
//   'industry-recruit:<cbsa>'   the region's open jobs by occupation and the newest five in each industry occupation (~60 KB),
//                               rebuilt daily for each region an organization tracks industries in: the place index (~2,000
//                               rows x ~40 B) and one aggregate over the region's live postings (~600 rows x ~150 B back), plus
//                               the O*NET-similar occupations of the staffing-pattern occupations (~1,600 rows x ~120 B, 0.2 MB).
// The daily job (runIndustryLayoffs, cron industry-layoffs) adds the sector pass (~0.12 MB) and one Institution read: about 0.6 MB
// a day for one tracking region, ~0.15 MB more per extra region. A portal view or landing page reads stored rows only (~120 KB).

const DAY = 86_400_000
const LAYOFFS_KEY = 'industry-layoffs' as const
const regionKey = (cbsa: string) => `region-industries:${cbsa}` as const
const recruitKey = (cbsa: string) => `industry-recruit:${cbsa}` as const

// ── The region's industries ──────────────────────────────────────────────

const QCEW = 'https://data.bls.gov/cew/data/api'
const QCEW_SOURCE = 'U.S. Bureau of Labor Statistics, Quarterly Census of Employment and Wages (private sector)'

/** One QCEW area file's private-sector jobs by sector (third month of the quarter), withheld figures left out. */
async function qcewArea(year: number, qtr: number, area: string, agglvl: string): Promise<Map<string, number> | null> {
  const r = await fetch(`${QCEW}/${year}/${qtr}/area/${area}.csv`, { signal: AbortSignal.timeout(30_000), cache: 'no-store' }).catch(() => null)
  if (!r?.ok) return null
  const lines = (await r.text()).split('\n')
  const head = (lines[0] ?? '').split(',').map((h) => h.replace(/"/g, ''))
  const col = (n: string) => head.indexOf(n)
  const [own, ind, agg, disc, emp] = [col('own_code'), col('industry_code'), col('agglvl_code'), col('disclosure_code'), col('month3_emplvl')]
  if ([own, ind, agg, disc, emp].some((i) => i < 0)) return null
  const out = new Map<string, number>()
  for (const line of lines.slice(1)) {
    const c = line.split(',').map((x) => x.replace(/"/g, ''))
    if (c[own] !== '5' || c[agg] !== agglvl || c[disc] === 'N') continue
    const code = c[ind]
    const n = Number(c[emp])
    if (isSectorCode(code) && n > 0) out.set(code, (out.get(code) ?? 0) + n)
  }
  return out
}

/** The newest quarter the QCEW files have for the US, tried back from this quarter (they publish about six months behind). */
async function latestQuarter(now: Date): Promise<{ year: number; qtr: number; us: Map<string, number> } | null> {
  let y = now.getUTCFullYear()
  let q = Math.floor(now.getUTCMonth() / 3) + 1
  for (let i = 0; i < 6; i++) {
    const us = await qcewArea(y, q, 'US000', '14')
    if (us?.size) return { year: y, qtr: q, us }
    q -= 1
    if (q === 0) { q = 4; y -= 1 }
  }
  return null
}

async function fromQcew(metro: Metro, now: Date): Promise<RegionIndustries | null> {
  const latest = await latestQuarter(now)
  if (!latest) return null
  const files = await Promise.all(metro.counties.map((f) => qcewArea(latest.year, latest.qtr, f, '74')))
  if (files.some((f) => f == null)) return null
  const region = new Map<string, number>()
  for (const f of files) for (const [k, v] of f!) region.set(k, (region.get(k) ?? 0) + v)
  const sectors = regionSectors(region, latest.us)
  if (!sectors.length) return null
  return { builtAt: now.toISOString(), cbsa: metro.cbsa, name: metro.name, period: `${latest.year} Q${latest.qtr}`, source: QCEW_SOURCE, counties: metro.counties.length, sectors }
}

/** The bundled 2025 annual county figures (src/lib/workforce/data/county-context.json): every county summed for the US. */
async function fromBundled(metro: Metro, now: Date): Promise<RegionIndustries> {
  const { context } = await loadCountyContext()
  const inRegion = new Set(metro.counties)
  const region = new Map<string, number>()
  const us = new Map<string, number>()
  context.sectors.forEach((code, i) => {
    for (const [fips, c] of Object.entries(context.counties)) {
      const v = c.e[2 * i + 1]
      if (v == null || v < 0) continue
      us.set(code, (us.get(code) ?? 0) + v)
      if (inRegion.has(fips)) region.set(code, (region.get(code) ?? 0) + v)
    }
  })
  return { builtAt: now.toISOString(), cbsa: metro.cbsa, name: metro.name, period: '2025 annual', source: QCEW_SOURCE, counties: metro.counties.length, sectors: regionSectors(region, us) }
}

export async function refreshRegionIndustries(cbsa: string, now = new Date()): Promise<RegionIndustries | null> {
  const metro = (await loadMetros()).find((m) => m.cbsa === cbsa)
  if (!metro) return null
  const fig = (await fromQcew(metro, now).catch(() => null)) ?? (await fromBundled(metro, now))
  if (fig.sectors.length) await writeBoardFigure(regionKey(cbsa), fig)
  return fig
}

/** The stored figure; before the first monthly fetch, the bundled figures (no network, no database). */
export async function regionIndustries(cbsa: string): Promise<RegionIndustries | null> {
  const stored = await readBoardFigure<RegionIndustries>(regionKey(cbsa)).catch(() => null)
  if (stored?.sectors?.length) return stored
  const metro = (await loadMetros()).find((m) => m.cbsa === cbsa)
  return metro ? fromBundled(metro, new Date()) : null
}

// ── Layoffs by industry, nationwide ──────────────────────────────────────

interface NoticeRow {
  id: string; employer: string; employees: number | null; at: Date; state: string | null; address: string | null
  sector: string; source: string; published: boolean; boardId: string | null
}

const iso = (d: Date) => d.toISOString().slice(0, 10)

function addPlace(list: PlaceCount[], key: Pick<PlaceCount, 'state' | 'city' | 'cbsa'>, workers: number) {
  const hit = list.find((p) => p.state === key.state && p.city === key.city)
  if (hit) { hit.workers += workers; hit.notices++ } else list.push({ ...key, workers, notices: 1 })
}

export async function buildIndustryLayoffs(now = new Date()): Promise<IndustryLayoffsFigure | null> {
  const since180 = new Date(now.getTime() - 180 * DAY)
  const since90 = new Date(now.getTime() - 90 * DAY)
  let rows: NoticeRow[]
  let counts: { mapped: number; unmapped: number }[]
  try {
    ;[rows, counts] = await Promise.all([
      prisma.$queryRaw<NoticeRow[]>`
        SELECT id, employer, employees, COALESCE("noticeDate", "effectiveDate") AS at, state, address, "naicsSector" AS sector, source::text AS source,
          (source = 'WARN_FILING' OR "rssPublishedAt" IS NOT NULL) AS published, "workforceBoardId" AS "boardId"
        FROM "WarnNotice"
        WHERE "naicsSector" IS NOT NULL AND "dismissedAt" IS NULL AND (country IS NULL OR country = 'US')
          AND COALESCE("noticeDate", "effectiveDate") >= ${since180} AND COALESCE("noticeDate", "effectiveDate") <= ${now}
        LIMIT 8000`,
      prisma.$queryRaw<{ mapped: number; unmapped: number }[]>`
        SELECT count(*) FILTER (WHERE "naicsSector" IS NOT NULL)::int AS mapped, count(*) FILTER (WHERE "naicsSector" IS NULL)::int AS unmapped
        FROM "WarnNotice"
        WHERE "dismissedAt" IS NULL AND "sectorCheckedAt" IS NOT NULL AND (country IS NULL OR country = 'US')
          AND COALESCE("noticeDate", "effectiveDate") >= ${since90}`,
    ])
  } catch (e) {
    console.error('[industry-layoffs] read failed (is the SQL applied?)', e instanceof Error ? e.message : e)
    return null
  }
  const [{ placeCounty }, metros] = await Promise.all([loadCountyContext(), loadMetros()])
  const metroOf = new Map<string, string>()
  for (const m of metros) for (const f of m.counties) metroOf.set(f, m.cbsa)

  const sectors: Partial<Record<SectorCode, SectorLayoffs>> = {}
  const events = new Map<SectorCode, IndustryEvent[]>()
  const seen = new Set<string>()
  for (const r of rows) {
    if (!isSectorCode(r.sector) || !r.at) continue
    // Some states list one notice twice: count it once.
    const dup = `${r.state}|${r.employer.toLowerCase()}|${iso(r.at)}|${r.employees}`
    if (seen.has(dup)) continue
    seen.add(dup)
    const workers = r.employees ?? 0
    const city = r.state ? cityFromAddress(r.address, r.state) : null
    const fips = city && r.state ? [placeKey(city), ...placeKeys(city)].map((k) => placeCounty[`${r.state}|${k}`]).find(Boolean) : undefined
    const e: IndustryEvent = {
      id: r.id, employer: r.employer, public: !!r.published, workers, date: iso(r.at), state: r.state, city, cbsa: fips ? metroOf.get(fips) ?? null : null,
      sector: r.sector, boardId: r.boardId,
    }
    const s = (sectors[r.sector] ??= { code: r.sector, workers30: 0, notices30: 0, workers90: 0, notices90: 0, workersPrev90: 0, weeks: Array(13).fill(0), byState: [], byCity: [], largest: [], recent: [] })
    const age = now.getTime() - r.at.getTime()
    if (age <= 90 * DAY) {
      s.workers90 += workers
      s.notices90++
      if (age <= 30 * DAY) { s.workers30 += workers; s.notices30++ }
      if (r.state) addPlace(s.byState, { state: r.state, city: null, cbsa: null }, workers)
      if (city) addPlace(s.byCity, { state: r.state, city, cbsa: e.cbsa }, workers)
      events.set(r.sector, [...(events.get(r.sector) ?? []), e])
    } else {
      s.workersPrev90 += workers
    }
    const w = weekIndex(r.at, now)
    if (w >= 0) s.weeks[w] += workers
  }
  for (const [code, list] of events) {
    const s = sectors[code]!
    s.byState = s.byState.sort((a, b) => b.workers - a.workers).slice(0, 8)
    s.byCity = s.byCity.sort((a, b) => b.workers - a.workers).slice(0, 10)
    s.largest = [...list].sort((a, b) => b.workers - a.workers).slice(0, 8)
    s.recent = list.filter((e) => e.workers >= 25 && now.getTime() - Date.parse(`${e.date}T12:00:00Z`) <= 30 * DAY).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 15)
  }
  return { builtAt: now.toISOString(), sectors, mapped90: counts[0]?.mapped ?? 0, unmapped90: counts[0]?.unmapped ?? 0 }
}

export const loadIndustryLayoffs = () => readBoardFigure<IndustryLayoffsFigure>(LAYOFFS_KEY).catch(() => null)

// ── The region's open jobs by occupation ─────────────────────────────────

export interface RecruitJob { id: string; title: string; company: string; city: string | null; soc: string; pay: string | null }
export interface RegionRecruit {
  builtAt: string
  cbsa: string
  /** Live public openings in the region by six-digit SOC. */
  openBySoc: Record<string, number>
  /** The newest five openings in each occupation an industry's staffing pattern lists. */
  jobs: RecruitJob[]
  /** Openings read from their full text, and of those the ones asking for a specific AI skill, by six-digit SOC (AI and retraining layer). */
  aiBySoc?: AiBySoc
  /** Posted pay on white-collar full-text openings, AI-skill against no AI mention. */
  aiPay?: AiPay | null
  /** O*NET-similar occupations with open jobs here, for each staffing-pattern occupation (the layoff's next step). */
  similar?: SimilarBySoc
}

/** Every occupation in any industry's staffing pattern (~130 codes). */
const PATTERN_SOCS = [...new Set(INDUSTRY_SECTORS.flatMap((s) => industryOccupations(s.code, 25).map((o) => o.soc)))]

export async function buildRegionRecruit(cbsa: string, now = new Date()): Promise<RegionRecruit | null> {
  const metro = (await loadMetros()).find((m) => m.cbsa === cbsa)
  if (!metro) return null
  const { placeCounty } = await loadCountyContext()
  const pairs = await metroPairs(metro, statesForCounties(metro.counties), placeCounty)
  if (!pairs.length) return { builtAt: now.toISOString(), cbsa, openBySoc: {}, jobs: [] }
  // full / ai / pay / mention feed the AI and retraining layer (./ai-retraining.ts): the same pass, four more narrow columns.
  type Row = {
    kind: 'n' | 'job' | 'pay'; soc: string; n: number; nfull: number | null; nai: number | null; id: string | null; title: string | null; company: string | null
    city: string | null; smin: number | null; smax: number | null; period: string | null
  }
  const rows = await bounded((tx) => tx.$queryRaw<Row[]>`
    WITH j AS MATERIALIZED (
      SELECT id, title, "companyName" AS company, "locationCity" AS city, left("socCode", 7) AS soc, "createdAt" AS at,
        "salaryMin" AS smin, "salaryMax" AS smax, "payPeriod" AS period,
        COALESCE("aiBasis" IN ('full', 'twin'), false) AS full_text, cardinality("aiSkillGroups") > 0 AS ai_skill, "aiMention" AS mention,
        ${PAY} AS pay
      FROM "ExclusiveJobPosting" ${joinPairs(pairs)} WHERE ${LIVE} AND "socCode" IS NOT NULL
    )
    (SELECT 'n' AS kind, soc, count(*)::int AS n, count(*) FILTER (WHERE full_text)::int AS nfull, count(*) FILTER (WHERE full_text AND ai_skill)::int AS nai,
      NULL AS id, NULL AS title, NULL AS company, NULL AS city, NULL::float AS smin, NULL::float AS smax, NULL AS period FROM j GROUP BY soc)
    UNION ALL
    (SELECT 'job', soc, 0, NULL, NULL, id, title, company, city, smin, smax, period FROM (
      SELECT j.*, row_number() OVER (PARTITION BY soc ORDER BY at DESC) AS rn FROM j WHERE soc = ANY(${PATTERN_SOCS}::text[])
    ) x WHERE rn <= 5)
    UNION ALL
    (SELECT 'pay', side, count(*)::int, NULL, NULL, NULL, NULL, NULL, NULL, percentile_cont(0.5) WITHIN GROUP (ORDER BY pay)::float8, NULL, NULL FROM (
      SELECT CASE WHEN ai_skill THEN 'ai' WHEN mention = false THEN 'base' END AS side, pay FROM j
      WHERE full_text AND pay BETWEEN 20000 AND 1500000 AND left(soc, 2) BETWEEN '11' AND '29'
    ) p WHERE side IS NOT NULL GROUP BY side)`)
  const openBySoc: Record<string, number> = {}
  const aiBySoc: AiBySoc = {}
  const aiPay: AiPay = { nAi: 0, medAi: null, nBase: 0, medBase: null }
  const jobs: RecruitJob[] = []
  for (const r of rows) {
    if (r.kind === 'n') {
      openBySoc[r.soc] = r.n
      if (r.nfull) aiBySoc[r.soc] = { full: r.nfull, ai: r.nai ?? 0 }
    } else if (r.kind === 'pay') {
      if (r.soc === 'ai') { aiPay.nAi = r.n; aiPay.medAi = r.smin }
      else { aiPay.nBase = r.n; aiPay.medBase = r.smin }
    } else if (r.id && r.title) jobs.push({ id: r.id, title: r.title, company: r.company ?? '', city: r.city, soc: r.soc, pay: payText(r.smin, r.smax, r.period) })
  }
  const similar = await similarWithOpenings(openBySoc).catch((e) => { console.error('[industry-layoffs] similar occupations', e instanceof Error ? e.message : e); return {} })
  return { builtAt: now.toISOString(), cbsa, openBySoc, jobs, aiBySoc, aiPay, similar }
}

/**
 * O*NET-similar occupations (OccupationSimilarity, built offline from the O*NET file) for every staffing-pattern occupation, kept
 * where the region has open jobs: the layoff's next step reads them from the stored figure. Twelve per source at most: ~1,600
 * narrow rows (~0.2 MB) a run.
 */
async function similarWithOpenings(openBySoc: Record<string, number>): Promise<SimilarBySoc> {
  const rows = await prisma.$queryRaw<{ src: string; dst: string; score: number; shared: string[] }[]>`
    SELECT src, dst, score, shared FROM (
      SELECT left("socCode", 7) AS src, left("similarSocCode", 7) AS dst, score, "sharedSkills"[1:2] AS shared,
        row_number() OVER (PARTITION BY left("socCode", 7) ORDER BY score DESC) AS rn
      FROM "OccupationSimilarity"
      WHERE left("socCode", 7) = ANY(${PATTERN_SOCS}::text[]) AND score >= ${MIN_SIMILARITY} AND left("socCode", 7) <> left("similarSocCode", 7)
    ) x WHERE rn <= 12`
  const out: SimilarBySoc = {}
  for (const r of rows) {
    if (!openBySoc[r.dst]) continue
    const list = (out[r.src] ??= [])
    if (list.some((x) => x.soc === r.dst) || list.length >= 6) continue
    list.push({ soc: r.dst, score: r.score, shared: r.shared ?? [] })
  }
  return out
}

const buildRecruitOnce = memoTtl(10 * 60_000, (cbsa: string) => cbsa, async (cbsa: string) => {
  const built = await buildRegionRecruit(cbsa)
  if (built) await writeBoardFigure(recruitKey(cbsa), built).catch(() => {})
  return built
})

/** The stored figure only, for public pages: never a build on a visitor's request. */
export const regionRecruitStored = (cbsa: string) => readBoardFigure<RegionRecruit>(recruitKey(cbsa)).catch(() => null)

/** The stored figure; built once (per instance, ten minutes) only when none is stored yet, before the daily job's first run. */
export async function regionRecruit(cbsa: string): Promise<RegionRecruit | null> {
  const stored = await readBoardFigure<RegionRecruit>(recruitKey(cbsa)).catch(() => null)
  return stored ?? buildRecruitOnce(cbsa).catch(() => null)
}

// ── An organization's region ─────────────────────────────────────────────

export interface OrgRegion { cbsa: string; name: string; short: string; home: HomePlace | null }

export async function orgRegion(inst: { profile: unknown; enabledFeatures: unknown; orgType?: string | null }): Promise<OrgRegion | null> {
  const [m, home] = await Promise.all([orgMarkets(inst).catch(() => null), homeMetro(inst.enabledFeatures).catch(() => null)])
  const cbsa = m?.region?.cbsa ?? home?.cbsa ?? null
  if (!cbsa) return null
  const metro = (await loadMetros()).find((x) => x.cbsa === cbsa)
  if (!metro) return null
  return { cbsa, name: metro.name, short: shortMetroName(metro.name), home }
}

// ── To-dos: organization notifications ───────────────────────────────────

/** What a new layoff in a tracked industry tells the organization (kind industry_layoff, priority action). */
export interface IndustryLayoffNotification {
  institutionId: string
  kind: 'industry_layoff'
  priority: 'action'
  title: string
  body: string
  /** Portal path under the organization's base: the layoff with its kit. */
  path: string
  /** One notification per organization and layoff. */
  dedupeKey: string
}

/**
 * Delivers a to-do as an organization notification (the "What's happening" feed and the bell), one per organization and layoff
 * (the dedupeKey). True when a new one was written. Never throws: notifyOrg is fail-soft, and the import is lazy so the feed's
 * module stays out of this file's graph.
 */
export async function deliverIndustryLayoffNotification(n: IndustryLayoffNotification): Promise<boolean> {
  try {
    const { notifyOrg } = await import('@/lib/notifications/org-notifications')
    return await notifyOrg(n.institutionId, { kind: n.kind, title: n.title, body: n.body, href: n.path, dedupeKey: n.dedupeKey, priority: n.priority })
  } catch (e) {
    console.error('[industry-layoffs] feed notice failed', e instanceof Error ? e.message : e)
    return false
  }
}

// ── The daily job ────────────────────────────────────────────────────────

export async function runIndustryLayoffs(now = new Date()): Promise<Record<string, number>> {
  const out = { sectorRead: 0, sectorMapped: 0, regions: 0, regionIndustries: 0, todos: 0, notified: 0, figure: 0 }
  for (let i = 0; i < 3; i++) {
    const p = await mapNoticeSectors({ limit: 1000 })
    out.sectorRead += p.read
    out.sectorMapped += p.mapped
    if (p.done) break
  }
  const fig = await buildIndustryLayoffs(now)
  if (fig) {
    await writeBoardFigure(LAYOFFS_KEY, fig)
    out.figure = 1
  }
  // Organizations that track industries: their regions' job counts, monthly industry figures, and new to-dos.
  const orgs = await prisma.$queryRaw<{ id: string; slug: string; orgType: string; profile: unknown; enabledFeatures: unknown }[]>`
    SELECT id, slug, "orgType"::text AS "orgType", profile, "enabledFeatures" FROM "Institution"
    WHERE jsonb_typeof("enabledFeatures"->'trackedIndustries') = 'array' LIMIT 200`
  const regions = new Set<string>()
  for (const org of orgs) {
    const tracked = readTrackedIndustries(org.enabledFeatures)
    if (!tracked.length) continue
    const region = await orgRegion(org).catch(() => null)
    if (!region) continue
    if (!regions.has(region.cbsa)) {
      regions.add(region.cbsa)
      const rec = await buildRegionRecruit(region.cbsa, now).catch((e) => { console.error('[industry-layoffs] recruit', region.cbsa, e); return null })
      if (rec) await writeBoardFigure(recruitKey(region.cbsa), rec)
      const ri = await readBoardFigure<RegionIndustries>(regionKey(region.cbsa)).catch(() => null)
      if (!ri || Date.parse(ri.builtAt) < now.getTime() - 30 * DAY || ri.period.endsWith('annual')) {
        if (await refreshRegionIndustries(region.cbsa, now).catch(() => null)) out.regionIndustries++
      }
    }
    const recruit = await readBoardFigure<RegionRecruit>(recruitKey(region.cbsa)).catch(() => null)
    for (const e of industryTodos(fig, tracked, readLayoffMin(org.enabledFeatures), readTodosDone(org.enabledFeatures), now)) {
      out.todos++
      const m = matchOccupations(e.sector, recruit?.openBySoc ?? {})
      const ok = await deliverIndustryLayoffNotification({
        institutionId: org.id,
        kind: 'industry_layoff',
        priority: 'action',
        title: `${e.employer} cut ${e.workers.toLocaleString('en-US')} in ${e.city ?? e.state ?? 'the US'}`,
        body: m.open ? `${m.open.toLocaleString('en-US')} open ${region.short} jobs fit this work. Your kit is ready.` : 'Your kit is ready.',
        path: `/market/elsewhere?event=${e.id}`,
        dedupeKey: `industry_layoff:${e.id}`,
      })
      if (ok) out.notified++
    }
  }
  out.regions = regions.size
  return out
}
