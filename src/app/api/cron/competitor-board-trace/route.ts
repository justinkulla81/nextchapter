import { NextResponse } from 'next/server'
import { withCronRun } from '@/lib/cron/run'
import { traceCompetitorBoardEmployers } from '@/lib/vision/competitor-boards'
import { runPaylocityEmployerFeed } from '@/lib/jobs/competitor-board-employer-feed'
import { captureServerEvent } from '@/lib/posthog/server'

export const maxDuration = 800

// Daily (last in bundle-late-morning, 11:45 UTC), up to 10 minutes: 7.5 minutes tracing competitor-board employers to their own job systems,
// boards with the most untraced jobs first, so the competitor-board employer feed can read them; then 2.5 minutes reading Paylocity employers' jobs. See competitor-boards.ts.
export const GET = withCronRun('competitor-board-trace', async () => {
  const r = await traceCompetitorBoardEmployers(450_000)
  // Then Paylocity employers' jobs (one request per job, so daily rather than in the weekly run).
  const paylocity = await runPaylocityEmployerFeed(150_000)
  captureServerEvent('cron', 'competitor_board_trace_run', {
    boards: r.boards, traced: r.traced, untracedJobsBefore: r.untracedJobsBefore, reclassified: r.reclassified, rematched: r.rematched,
    paylocityOpenJobs: paylocity.openJobs, paylocityCreated: paylocity.created,
  })
  console.log(`competitor-board-trace: ${JSON.stringify({ ...r, paylocity })}`)
  return NextResponse.json({ ...r, paylocity })
})
