import 'server-only'
import { prisma } from '@/lib/prisma'
import { LIVE_PUBLIC_SQL } from '@/lib/seo/employer-rankings'

// An employer page's live figures (liveFor in src/lib/seo/employer-insights.ts), built once a night for every company with open public
// jobs (~51,000 companies, ~487,000 jobs on 2026-12-17) and stored one row each. Counting them on every page render was #1 by database
// time in the 2026-12-14 weekly report (253,578 runs, 12,162 s, longest 26 s): crawlers render ~36,000 employer pages a day.
//
// The build runs inside the database (INSERT ... SELECT), so no job rows leave it; a page then reads one ~1 KB row. Rows are the same
// shape as liveFor's own query result, so the page maps them the same way, and they are counted the same way (same filters, limits and
// order). Companies are split into SHARDS slices, one statement each, so no single statement scans every job at once.

export const SHARDS = 4
/** Older than this, a stored row is not used and the page counts live (the nightly build has failed for days). */
export const STORED_MAX_AGE_MS = 3 * 24 * 3600_000

export type StoredLiveRow = {
  agg: {
    open: number; entry: number; no_exp: number; training: number; ai_skill: number; clearance: number; no_sponsorship: number
    remote: number; hybrid: number; onsite: number; full_time: number; contract: number; part_time: number; posted_pay: number
    new7d: number; median_age: number | null
  } | null
  skills: { name: string; count: number }[]
  tools: { name: string; count: number }[]
  certs: { name: string; count: number }[]
  no_exp_rows: { id: string; title: string; phrase: string }[]
  train_rows: { id: string; title: string; phrase: string }[]
}

/** The stored row for a company when it is fresh, else null (no row, too old, or the table cannot be read). */
export async function readStoredLive(companyId: string, now = Date.now()): Promise<StoredLiveRow | null> {
  const row = await prisma.employerLiveFigures
    .findUnique({ where: { companyId }, select: { figures: true, computedAt: true } })
    .catch(() => null)
  return storedIfFresh(row, now)
}

export function storedIfFresh(row: { figures: unknown; computedAt: Date } | null, now: number): StoredLiveRow | null {
  if (!row || now - row.computedAt.getTime() > STORED_MAX_AGE_MS) return null
  const f = row.figures as Partial<StoredLiveRow> | null
  if (!f || typeof f !== 'object' || !f.agg) return null
  return { agg: f.agg, skills: f.skills ?? [], tools: f.tools ?? [], certs: f.certs ?? [], no_exp_rows: f.no_exp_rows ?? [], train_rows: f.train_rows ?? [] }
}

const top = (col: string, limit: number) => `
  SELECT cid, jsonb_agg(jsonb_build_object('name', s, 'count', n) ORDER BY n DESC, s) AS v FROM (
    SELECT cid, s, n, row_number() OVER (PARTITION BY cid ORDER BY n DESC, s) AS rk
    FROM (SELECT cid, s, count(*)::int AS n FROM j, unnest(j."${col}") AS s WHERE s <> '' GROUP BY 1, 2) x
  ) y WHERE rk <= ${limit} GROUP BY cid`

const examples = (col: string, limit: number) => `
  SELECT cid, jsonb_agg(jsonb_build_object('id', id, 'title', title, 'phrase', phrase) ORDER BY at DESC) AS v FROM (
    SELECT cid, id, title, "${col}" AS phrase, COALESCE("postedAt", "createdAt") AS at,
      row_number() OVER (PARTITION BY cid ORDER BY COALESCE("postedAt", "createdAt") DESC) AS rk
    FROM j WHERE "${col}" IS NOT NULL
  ) x WHERE rk <= ${limit} GROUP BY cid`

/** One shard's statement: every company in it with open public jobs, written (or rewritten) with today's figures. */
export function shardSql(): string {
  return `
    WITH j AS MATERIALIZED (
      SELECT "companyId" AS cid, "level", "postingSignals", "aiSkillGroups", "requirementFlags", "workArrangement", "employmentType",
        "salaryMin", "salaryMax", "postedAt", "createdAt", "skills", "aiToolsNamed", "aiCertsNamed", "id", "title",
        "noExperiencePhrase", "trainingPhrase"
      FROM "ExclusiveJobPosting"
      WHERE "companyId" IS NOT NULL AND mod(abs(hashtext("companyId")), ${SHARDS}) = $1 AND ${LIVE_PUBLIC_SQL}
    ),
    agg AS MATERIALIZED (
      SELECT cid, jsonb_build_object(
        'open', count(*)::int,
        'entry', count(*) FILTER (WHERE "level" IN ('ENTRY_IC', 'EARLY_IC'))::int,
        'no_exp', count(*) FILTER (WHERE "level" IN ('ENTRY_IC', 'EARLY_IC') AND 'no_experience_ok' = ANY("postingSignals"))::int,
        'training', count(*) FILTER (WHERE "level" IN ('ENTRY_IC', 'EARLY_IC') AND 'training_provided' = ANY("postingSignals"))::int,
        'ai_skill', count(*) FILTER (WHERE cardinality("aiSkillGroups") > 0)::int,
        'clearance', count(*) FILTER (WHERE jsonb_typeof("requirementFlags") = 'array' AND "requirementFlags" @> '[{"flag":"clearance"}]')::int,
        'no_sponsorship', count(*) FILTER (WHERE jsonb_typeof("requirementFlags") = 'array' AND "requirementFlags" @> '[{"flag":"no_sponsorship"}]')::int,
        'remote', count(*) FILTER (WHERE "workArrangement" = 'remote')::int,
        'hybrid', count(*) FILTER (WHERE "workArrangement" = 'hybrid')::int,
        'onsite', count(*) FILTER (WHERE "workArrangement" = 'onsite')::int,
        'full_time', count(*) FILTER (WHERE "employmentType" = 'full_time')::int,
        'contract', count(*) FILTER (WHERE "employmentType" IN ('contract', 'temporary', 'interim'))::int,
        'part_time', count(*) FILTER (WHERE "employmentType" = 'part_time')::int,
        'posted_pay', count(*) FILTER (WHERE "salaryMin" IS NOT NULL OR "salaryMax" IS NOT NULL)::int,
        'new7d', count(*) FILTER (WHERE COALESCE("postedAt", "createdAt") > now() - interval '7 days')::int,
        'median_age', percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM (now() - COALESCE("postedAt", "createdAt"))) / 86400)::float8
      ) AS a
      FROM j GROUP BY cid
    ),
    sk AS MATERIALIZED (${top('skills', 10)}),
    tl AS MATERIALIZED (${top('aiToolsNamed', 6)}),
    ce AS MATERIALIZED (${top('aiCertsNamed', 4)}),
    ne AS MATERIALIZED (${examples('noExperiencePhrase', 3)}),
    tr AS MATERIALIZED (${examples('trainingPhrase', 1)})
    INSERT INTO "EmployerLiveFigures" ("companyId", figures, "computedAt")
    SELECT agg.cid, jsonb_build_object(
        'agg', agg.a, 'skills', COALESCE(sk.v, '[]'::jsonb), 'tools', COALESCE(tl.v, '[]'::jsonb), 'certs', COALESCE(ce.v, '[]'::jsonb),
        'no_exp_rows', COALESCE(ne.v, '[]'::jsonb), 'train_rows', COALESCE(tr.v, '[]'::jsonb)),
      now()
    FROM agg
    LEFT JOIN sk ON sk.cid = agg.cid LEFT JOIN tl ON tl.cid = agg.cid LEFT JOIN ce ON ce.cid = agg.cid
    LEFT JOIN ne ON ne.cid = agg.cid LEFT JOIN tr ON tr.cid = agg.cid
    ON CONFLICT ("companyId") DO UPDATE SET figures = EXCLUDED.figures, "computedAt" = EXCLUDED."computedAt"`
}

/**
 * Rebuilds every shard, then drops the rows of companies that no longer have open public jobs (not rewritten this run): their page counts
 * live, which for a company with no open jobs is one index lookup. Stops before `deadline`; the shards it did not reach keep yesterday's
 * rows, which stay in use for STORED_MAX_AGE_MS.
 */
export async function buildEmployerLiveFigures(opts: { deadline: number; onShard?: (shard: number, written: number, ms: number) => void }) {
  const started = new Date()
  const done: { shard: number; written: number; ms: number }[] = []
  for (let shard = 0; shard < SHARDS; shard++) {
    if (Date.now() > opts.deadline) break
    const t = Date.now()
    const written = await prisma.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(`SET LOCAL statement_timeout = '240s'`)
      // The planner estimates a slice at 1 job (the filters multiply), so without these it joins the six per-company parts by nested
      // loop and recomputes each part for every company: quadratic, past 240 s on every run (2026-12-19). With hash/merge joins and
      // each part materialized once, a slice (~12,800 companies) takes ~43 s.
      await tx.$executeRawUnsafe(`SET LOCAL enable_nestloop = off`)
      await tx.$executeRawUnsafe(`SET LOCAL work_mem = '64MB'`)
      return tx.$executeRawUnsafe(shardSql(), shard)
    }, { timeout: 250_000, maxWait: 30_000 })
    done.push({ shard, written, ms: Date.now() - t })
    opts.onShard?.(shard, written, Date.now() - t)
  }
  // Only once every shard ran, so a cut-off run never drops rows it simply did not reach.
  const removed = done.length === SHARDS
    ? await prisma.employerLiveFigures.deleteMany({ where: { computedAt: { lt: started } } }).then((r) => r.count)
    : 0
  return { shards: done, removed }
}
