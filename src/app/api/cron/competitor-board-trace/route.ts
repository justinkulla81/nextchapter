import { NextResponse } from 'next/server'
import { withCronRun } from '@/lib/cron/run'
import { traceCompetitorBoardEmployers } from '@/lib/vision/competitor-boards'
import { captureServerEvent } from '@/lib/posthog/server'

export const maxDuration = 800

// Daily (last in bundle-late-morning, 11:45 UTC), up to 10 minutes: traces competitor-board employers to their own job systems,
// boards with the most untraced jobs first, so the competitor-board employer feed can read them. See competitor-boards.ts.
export const GET = withCronRun('competitor-board-trace', async () => {
  const r = await traceCompetitorBoardEmployers(600_000)
  captureServerEvent('cron', 'competitor_board_trace_run', { boards: r.boards, traced: r.traced, untracedJobsBefore: r.untracedJobsBefore })
  console.log(`competitor-board-trace: ${JSON.stringify(r)}`)
  return NextResponse.json(r)
})
