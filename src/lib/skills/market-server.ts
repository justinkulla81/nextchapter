import 'server-only'
import { prisma } from '@/lib/prisma'
import { JOB_INDUSTRY_KEY_BUCKET } from '@/lib/profile/industry-reading'
import { US_STATES } from '@/lib/constants/us-states'
import { skillSlug } from '@/lib/rankings/awards'
import { LEVEL_LABEL, MIN_CELL, MIN_PAY_POSTINGS, MIN_SKILL_POSTINGS, assembleJobs, skillLabel, type JobCell, type SkillDimension, type SkillMarket, type SkillRow } from './market'

// The skills market recomputed from the live board (cron /api/cron/skills-market, daily after the crawler import).
// Same live population as the AI market (ai-market-live.ts). Readers take the newest snapshot, so no page scans the board.

const LIVE = `"status" = 'approved' AND "archivedAt" IS NULL AND "institutionScopeId" IS NULL AND COALESCE("distribution", '') <> 'EXCLUDED'
  AND ("expiresAt" IS NULL OR "expiresAt" > now()) AND COALESCE("employmentType", '') NOT IN ('internship', 'co_op', 'coop')`
const LEVEL = `CASE p."level"
  WHEN 'ENTRY_IC' THEN 'entry' WHEN 'EARLY_IC' THEN 'early' WHEN 'MID_IC' THEN 'mid'
  WHEN 'SENIOR_IC' THEN 'senior' WHEN 'PRINCIPAL' THEN 'senior'
  WHEN 'MANAGER' THEN 'manager' WHEN 'SR_MANAGER' THEN 'manager'
  WHEN 'DIRECTOR' THEN 'director' WHEN 'HEAD' THEN 'director' WHEN 'CHIEF_OF_STAFF' THEN 'director' WHEN 'SCHOOL_LEADER' THEN 'director'
  WHEN 'VP' THEN 'vp' WHEN 'EVP_SVP' THEN 'vp' WHEN 'C_SUITE' THEN 'vp' WHEN 'PARTNER' THEN 'vp' WHEN 'BOARD' THEN 'vp' END`
const STATE = `CASE WHEN length(p."locationState") = 2 THEN lower(p."locationState") END`
const INDUSTRY = `NULLIF(lower(btrim(p."industry")), '')`
const FRESH = `COALESCE(p."postedAt", p."createdAt") > now() - interval '30 days'`
// The midpoint of a posted yearly range, when it is a believable one (the same bounds as yearlyRange in seo/search-firm-bar.ts).
const MID = `CASE WHEN p."payPeriod" = 'year' AND p."salaryMin" >= 20000 AND p."salaryMax" >= p."salaryMin" AND p."salaryMax" < 2000000 THEN (p."salaryMin" + p."salaryMax") / 2.0 END`

interface CellRow {
  term: string | null
  ind: string | null
  fn: string | null
  st: string | null
  lvl: string | null
  g: number
  n: number
  fresh: number
  expo: number | null
  expo_n: number
  ai: number
}

const DIM_G: Record<string, number> = { all: 15, ind: 7, fn: 11, st: 13, lvl: 14 }
const DIM_OF_GROUP: Record<number, SkillDimension | 'all'> = { 15: 'all', 7: 'industry', 11: 'function', 13: 'state', 14: 'level' }

export async function computeSkillsMarket(now = new Date()): Promise<SkillMarket> {
  // The live board is read once: one scan into sm_post (the postings that name skills, narrow columns), exploded once into
  // sm_skill (one row per posting and skill, ~1.2M in Dec 2026). Every grouping below reads those temp tables, not the board.
  // Re-scanning and re-exploding the board in each of eight statements took 30+ s apiece and ran the job past its time limit
  // on 2026-12-19. Nothing leaves the database but the grouped cells.
  return prisma.$transaction(
    async (tx) => {
      await tx.$executeRawUnsafe(`SET LOCAL statement_timeout = 240000`)
      await tx.$executeRawUnsafe(`CREATE TEMP TABLE sm_post ON COMMIT DROP AS
        SELECT ${INDUSTRY} AS ind, NULLIF(btrim(p."targetFunction"), '') AS fn, ${STATE} AS st, ${LEVEL} AS lvl, ${FRESH} AS fresh,
          e."observedExposure" AS expo, (cardinality(p."aiSkillGroups") > 0) AS ai, p."socCode" AS soc, ${MID} AS mid, p."skills" AS skills
        FROM "ExclusiveJobPosting" p
        LEFT JOIN "OccupationAiExposure" e ON e.soc6 = left(p."socCode", 7)
        WHERE ${LIVE} AND cardinality(p."skills") > 0`)
      await tx.$executeRawUnsafe(`CREATE TEMP TABLE sm_skill ON COMMIT DROP AS
        SELECT t.term, b.ind, b.fn, b.st, b.lvl, b.fresh, b.expo, b.ai, b.soc, b.mid
        FROM sm_post b CROSS JOIN LATERAL (SELECT DISTINCT lower(btrim(x)) AS term FROM unnest(b.skills) AS x) t
        WHERE t.term <> ''`)
      await tx.$executeRawUnsafe(`ANALYZE sm_skill`)

      const GROUPINGS = ['', 'ind', 'fn', 'st', 'lvl']
      const cells: CellRow[] = []
      for (const by of GROUPINGS) {
        const rows = await tx.$queryRawUnsafe<CellRow[]>(`
          SELECT term, ${by ? by : 'NULL::text'} AS ${by || 'ind'}, ${['ind', 'fn', 'st', 'lvl'].filter((c) => c !== (by || 'ind')).map((c) => `NULL::text AS ${c}`).join(', ')},
            ${DIM_G[by || 'all']}::int AS g, count(*)::int AS n,
            count(*) FILTER (WHERE fresh)::int AS fresh, avg(expo)::float8 AS expo, count(expo)::int AS expo_n,
            count(*) FILTER (WHERE ai)::int AS ai
          FROM sm_skill
          GROUP BY term${by ? `, ${by}` : ''}
          HAVING count(*) >= ${MIN_CELL}${by ? ` AND ${by} IS NOT NULL` : ''}`)
        cells.push(...rows)
      }

      const totalRows = await tx.$queryRawUnsafe<Omit<CellRow, 'term' | 'expo' | 'expo_n' | 'ai'>[]>(`
        SELECT ind, fn, st, lvl, GROUPING(ind, fn, st, lvl)::int AS g, count(*)::int AS n, count(*) FILTER (WHERE fresh)::int AS fresh
        FROM sm_post GROUP BY GROUPING SETS ((), (ind), (fn), (st), (lvl))`)
      const [{ live }] = await tx.$queryRawUnsafe<{ live: number }[]>(`SELECT count(*)::int AS live FROM "ExclusiveJobPosting" p WHERE ${LIVE}`)

      // Pay and the jobs that name each skill. A failure here leaves these two out of the snapshot (the pages hide the sections).
      // Inside a transaction a failed statement aborts the rest, so these run behind a savepoint.
      let pay: { term: string; n: number; median: number }[] = []
      let jobCells: (JobCell & { term: string })[] = []
      let base: { n: number; median: number | null } | undefined
      await tx.$executeRawUnsafe(`SAVEPOINT sm_pay`)
      try {
        ;[base] = await tx.$queryRawUnsafe<{ n: number; median: number | null }[]>(`SELECT count(*)::int AS n,
          percentile_cont(0.5) WITHIN GROUP (ORDER BY mid)::float8 AS median FROM sm_post WHERE mid IS NOT NULL`)
        pay = await tx.$queryRawUnsafe<{ term: string; n: number; median: number }[]>(`
          SELECT term, count(*)::int AS n, percentile_cont(0.5) WITHIN GROUP (ORDER BY mid)::float8 AS median
          FROM sm_skill WHERE mid IS NOT NULL GROUP BY term HAVING count(*) >= ${MIN_PAY_POSTINGS}`)
        jobCells = await tx.$queryRawUnsafe<(JobCell & { term: string })[]>(`
          SELECT term, soc, count(*)::int AS n, count(mid)::int AS "payN",
            percentile_cont(0.5) WITHIN GROUP (ORDER BY mid) FILTER (WHERE mid IS NOT NULL)::float8 AS median
          FROM sm_skill WHERE soc IS NOT NULL GROUP BY term, soc HAVING count(*) >= ${MIN_CELL}`)
        await tx.$executeRawUnsafe(`RELEASE SAVEPOINT sm_pay`)
      } catch (error) {
        await tx.$executeRawUnsafe(`ROLLBACK TO SAVEPOINT sm_pay`)
        console.error('Skills market: pay and jobs left out of this snapshot', error)
        base = undefined
        pay = []
        jobCells = []
      }
      return assemble(now, cells, totalRows, live, base, pay, jobCells)
    },
    { timeout: 280_000, maxWait: 20_000 }
  )
}

async function assemble(
  now: Date,
  cells: CellRow[],
  totalRows: Omit<CellRow, 'term' | 'expo' | 'expo_n' | 'ai'>[],
  live: number,
  base: { n: number; median: number | null } | undefined,
  pay: { term: string; n: number; median: number }[],
  jobCells: (JobCell & { term: string })[]
): Promise<SkillMarket> {
  const labels: SkillMarket['labels'] = { industry: {}, function: {}, state: {}, level: { ...LEVEL_LABEL } }
  const totals: SkillMarket['totals'] = { industry: {}, function: {}, state: {}, level: {} }
  const stateName = new Map(US_STATES.map((s) => [s.code.toLowerCase(), s.name]))
  let withSkills = 0
  let fresh = 0

  const keyOf = (dim: SkillDimension, r: { ind: string | null; fn: string | null; st: string | null; lvl: string | null }): string | null => {
    if (dim === 'industry' && r.ind) {
      labels.industry[r.ind] = JOB_INDUSTRY_KEY_BUCKET[r.ind] ?? skillLabel(r.ind.replace(/_/g, ' '))
      return r.ind
    }
    if (dim === 'function' && r.fn) {
      const k = skillSlug(r.fn)
      labels.function[k] = r.fn
      return k
    }
    if (dim === 'state' && r.st) {
      const name = stateName.get(r.st)
      if (!name) return null
      labels.state[r.st] = name
      return r.st
    }
    if (dim === 'level' && r.lvl) return r.lvl
    return null
  }

  for (const r of totalRows) {
    const dim = DIM_OF_GROUP[r.g] ?? (r.g === 15 ? 'all' : undefined)
    if (dim === 'all') {
      withSkills = r.n
      fresh = r.fresh
    } else if (dim) {
      const k = keyOf(dim, r)
      if (k) totals[dim][k] = r.n
    }
  }

  const bySkill = new Map<string, SkillRow>()
  const row = (term: string): SkillRow => {
    let s = bySkill.get(term)
    if (!s) {
      s = { slug: skillSlug(term), name: skillLabel(term), n: 0, fresh: 0, exposure: null, exposureN: 0, aiPair: 0, by: { industry: {}, function: {}, state: {}, level: {} } }
      bySkill.set(term, s)
    }
    return s
  }
  for (const c of cells) {
    if (!c.term) continue
    const dim = DIM_OF_GROUP[c.g]
    if (!dim) continue
    if (dim === 'all') {
      const s = row(c.term)
      s.n = c.n
      s.fresh = c.fresh
      s.exposure = c.expo === null ? null : Math.round(c.expo * 1000) / 1000
      s.exposureN = c.expo_n
      s.aiPair = c.ai
    } else {
      const k = keyOf(dim, c)
      if (k && totals[dim][k]) row(c.term).by[dim][k] = c.n
    }
  }

  const payBaseline: SkillMarket['payBaseline'] = base?.median ? { n: base.n, median: Math.round(base.median) } : null
  for (const r of pay) {
    const s = bySkill.get(r.term)
    if (s) s.pay = { n: r.n, median: Math.round(r.median) }
  }
  if (jobCells.length) {
    const occupations = await prisma.occupation.findMany({ select: { socCode: true, title: true } })
    const exact = new Map(occupations.map((o) => [o.socCode, o.title]))
    const byPrefix = new Map<string, string>()
    for (const o of occupations) if (!byPrefix.has(o.socCode.slice(0, 7))) byPrefix.set(o.socCode.slice(0, 7), o.title)
    const titleOf = (soc: string) => exact.get(soc) ?? byPrefix.get(soc.slice(0, 7)) ?? null
    const byTerm = new Map<string, JobCell[]>()
    for (const c of jobCells) (byTerm.get(c.term) ?? byTerm.set(c.term, []).get(c.term)!).push(c)
    for (const [term, cellsOfTerm] of byTerm) {
      const s = bySkill.get(term)
      if (s) s.jobs = assembleJobs(cellsOfTerm, titleOf)
    }
  }

  const skills = [...bySkill.values()].filter((s) => s.n >= MIN_SKILL_POSTINGS).sort((a, b) => b.n - a.n)
  return { asOf: now.toISOString(), live, withSkills, fresh, totals, labels, skills, payBaseline }
}

/** Compute and store a snapshot; keeps the last 30. */
export async function rebuildSkillsMarketSnapshot(computed?: SkillMarket) {
  const data = computed ?? (await computeSkillsMarket())
  await prisma.skillMarketSnapshot.create({ data: { data: data as unknown as object } })
  const old = await prisma.skillMarketSnapshot.findMany({ orderBy: { computedAt: 'desc' }, skip: 30, select: { id: true } })
  if (old.length) await prisma.skillMarketSnapshot.deleteMany({ where: { id: { in: old.map((o) => o.id) } } })
  return { live: data.live, withSkills: data.withSkills, skills: data.skills.length }
}

const TTL_MS = 30 * 60_000
let held: { at: number; data: Promise<SkillMarket | null> } | null = null

/** The newest snapshot (held per server instance for 30 minutes); null before the first run or when the table is unreadable. */
export function loadSkillsMarket(now = Date.now()): Promise<SkillMarket | null> {
  if (held && now - held.at < TTL_MS) return held.data
  const data = prisma.skillMarketSnapshot
    .findFirst({ orderBy: { computedAt: 'desc' }, select: { data: true } })
    .then((r) => {
      if (!r && held?.data === data) held.at = now - TTL_MS + 60_000
      return r ? (r.data as unknown as SkillMarket) : null
    })
    .catch((error) => {
      console.error('Skills market snapshot unavailable', error)
      return null
    })
  held = { at: now, data }
  return data
}
