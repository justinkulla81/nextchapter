import { NextResponse } from 'next/server'
import { withCronRun } from '@/lib/cron/run'
import { buildEmployerLiveFigures } from '@/lib/seo/employer-live-figures'

export const maxDuration = 800

// Nightly: every employer page's live figures, stored one row per company (src/lib/seo/employer-live-figures.ts), so the pages stop counting
// each employer's jobs on every render. Runs inside the database in four slices; no job rows leave it. Rerun-safe.
export const GET = withCronRun(
  'employer-live-figures',
  async (_request, ctx) => {
    const result = await buildEmployerLiveFigures({
      deadline: Date.now() + 520_000,
      onShard: (shard, written, ms) => ctx.progress({ shard, written, ms }),
    })
    return NextResponse.json(result)
  },
  { recordResult: true }
)
