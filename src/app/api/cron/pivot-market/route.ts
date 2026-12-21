import { NextResponse } from 'next/server'
import { withCronRun } from '@/lib/cron/run'
import { rebuildPivotMarketStats } from '@/lib/pivots/rebuild-market-stats'

// The board read, aggregation and one swap write take about four minutes since metro areas were added (2026-12-20,
// ~44k rows), so the route gets the same 800 s as its bundle: a retry run on its own must fit too.
export const maxDuration = 800

// Nightly market aggregates for pivot paths (src/lib/pivots/market-stats.ts):
// open roles, trend windows, low-competition share and posted pay per pivot
// role x state x metro x level band, from the board. Paged reads, one swap write.
// Rerun-safe: it rebuilds the whole table each time. Each stage is noted on its
// CronRun row (detail), so a run cut off at its limit shows how far it got.
export const GET = withCronRun('pivot-market', async (_request, ctx) => {
  const result = await rebuildPivotMarketStats(new Date(), (stage) => ctx.progress({ stage, at: new Date().toISOString() }))
  return NextResponse.json(result)
})
