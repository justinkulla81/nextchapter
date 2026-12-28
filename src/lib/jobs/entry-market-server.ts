import 'server-only'
import type { prisma } from '@/lib/prisma'
import type { EntryMarket, EntryMarketRow } from './entry-market'

// Entry-level numbers from the live board (entry-filters.ts), for the daily AiMarketSnapshot (cron
// /api/cron/ai-market) and the admin AI market page. Same open-job rule and per-role dedupe as the workforce
// page's counts (src/lib/marketing/workforce-numbers.ts); US only.
//
// Reads the run's temp table ai_post (built once by computeAiMarket in ai-market-live.ts, the same live rule; the
// us, role_key, verified_at, created_at, sec, ent and sig_* columns are there for this). Its own scan of the board took
// 43 s on 2026-12-21, most of the ai-market run's 125 s; off ai_post it takes about 2.5 s with the same counts.

type Tx = Pick<typeof prisma, '$queryRawUnsafe'>

type Row = { g: string | null; dim: string; n: number; entry: number; no_exp: number; training: number; training_no_exp: number; entry_ai: number; entry_ai_pref: number }

/** Call inside computeAiMarket's transaction, after ai_post is built. */
export async function computeEntryMarket(tx: Tx): Promise<EntryMarket> {
  const rows = await tx.$queryRawUnsafe<Row[]>(`WITH roles AS (
      SELECT DISTINCT ON (role_key) ent AS entry, sig_no_exp, sig_training, sig_entry_ai, sig_entry_ai_pref,
        COALESCE(fn, 'Unknown') AS fn, ind, sec
      FROM ai_post WHERE us
      ORDER BY role_key, verified_at DESC NULLS LAST, created_at DESC
    ), t AS (
      SELECT fn, ind, sec, entry,
        entry AND sig_no_exp AS no_exp,
        entry AND sig_training AS training,
        entry AND sig_entry_ai AS entry_ai,
        entry AND sig_entry_ai_pref AS entry_ai_pref
      FROM roles
    )
    SELECT CASE WHEN GROUPING(fn) = 0 THEN fn WHEN GROUPING(ind) = 0 THEN ind WHEN GROUPING(sec) = 0 THEN sec END AS g,
      CASE WHEN GROUPING(fn) = 0 THEN 'fn' WHEN GROUPING(ind) = 0 THEN 'ind' WHEN GROUPING(sec) = 0 THEN 'sec' ELSE 'all' END AS dim,
      count(*)::int AS n, count(*) FILTER (WHERE entry)::int AS entry, count(*) FILTER (WHERE no_exp)::int AS no_exp,
      count(*) FILTER (WHERE training)::int AS training, count(*) FILTER (WHERE training AND no_exp)::int AS training_no_exp,
      count(*) FILTER (WHERE entry_ai)::int AS entry_ai, count(*) FILTER (WHERE entry_ai_pref)::int AS entry_ai_pref
    FROM t GROUP BY GROUPING SETS ((), (fn), (ind), (sec))`)
  const all = rows.find((r) => r.dim === 'all')
  if (!all) throw new Error('entry market returned no total')
  const top = (dim: string, k: number): EntryMarketRow[] =>
    rows
      .filter((r) => r.dim === dim && r.entry > 0)
      .sort((a, b) => b.entry - a.entry)
      .slice(0, k)
      .map((r) => ({ key: r.g ?? 'unknown', entry: r.entry, noExp: r.no_exp, training: r.training, entryAi: r.entry_ai }))
  return {
    liveUs: all.n,
    entry: all.entry,
    noExp: all.no_exp,
    training: all.training,
    trainingAndNoExp: all.training_no_exp,
    entryAi: all.entry_ai,
    entryAiPreferred: all.entry_ai_pref,
    byFunction: top('fn', 10),
    byIndustry: top('ind', 10),
    bySector: top('sec', 4),
  }
}
