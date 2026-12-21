import 'server-only'
import { prisma } from '@/lib/prisma'
import { JOB_INDUSTRY_KEY_BUCKET } from '@/lib/profile/industry-reading'
import type { AiDimensions } from '@/lib/skills/ai-market'
import { buildAiDimensions, type DimCellRow, type DimShareRow } from '@/lib/skills/ai-market-dimensions'

// Read from the run's temp table ai_post (built once by computeAiMarket in ai-market-live.ts: same population, level mapping
// and pay rules), never from the board itself.

// The crawler's industry keys as the member-facing buckets, from the one mapping the app already uses.
const quote = (v: string) => `'${v.replace(/'/g, "''")}'`
export const AI_INDUSTRY_SQL = `CASE lower(btrim("industry")) ${Object.entries(JOB_INDUSTRY_KEY_BUCKET)
  .map(([key, bucket]) => `WHEN ${quote(key)} THEN ${quote(bucket)}`)
  .join(' ')} END`
// A two-letter US state code only.
export const AI_STATE_SQL = `CASE WHEN length("locationState") = 2 THEN upper("locationState") END`

type Tx = Pick<typeof prisma, '$queryRawUnsafe'>

async function dimension(tx: Tx, col: 'ind_bucket' | 'st' | 'lvl'): Promise<{ shares: DimShareRow[]; cells: DimCellRow[] }> {
  const shares = await tx.$queryRawUnsafe<DimShareRow[]>(`SELECT ${col} AS k, count(*)::int AS n, count(*) FILTER (WHERE skill)::int AS skill
    FROM ai_post WHERE full_text AND ${col} IS NOT NULL GROUP BY 1`)
  const cells = await tx.$queryRawUnsafe<DimCellRow[]>(`WITH p AS (
      SELECT ${col} AS k, fn, lvl, CASE WHEN skill THEN 'ai' WHEN mention = false THEN 'base' END AS side, pay
      FROM ai_post WHERE full_text AND pay_ok
    )
    SELECT k, fn, lvl, side, count(*)::int AS n, percentile_cont(0.5) WITHIN GROUP (ORDER BY pay)::float8 AS med,
      GROUPING(fn, lvl)::int AS g
    FROM p WHERE side IS NOT NULL AND pay BETWEEN 20000 AND 1500000 AND k IS NOT NULL AND fn IS NOT NULL AND lvl IS NOT NULL
    GROUP BY GROUPING SETS ((k, fn, lvl, side), (k, side))`)
  return { shares, cells }
}

/** Industry, state and level breakdowns, from ai_post (call inside computeAiMarket's transaction). */
export async function computeAiDimensions(tx: Tx): Promise<AiDimensions> {
  const industry = await dimension(tx, 'ind_bucket')
  const state = await dimension(tx, 'st')
  const level = await dimension(tx, 'lvl')
  return buildAiDimensions({ industry, state, level })
}
