import { NextResponse } from 'next/server'
import { withCronRun } from '@/lib/cron/run'
import { runBoardRevive } from '@/lib/jobs/board-revive'

export const maxDuration = 300

// Hourly: lists the company boards of one sixteenth of the jobs closed in the last 60 days for age ('expired', 'aged_out'), reopens
// the ones the board still lists and marks the rest checked. See src/lib/jobs/board-revive.ts.
export const GET = withCronRun('board-revive', async () => NextResponse.json(await runBoardRevive()), { recordResult: true })
