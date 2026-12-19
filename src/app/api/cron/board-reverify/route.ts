import { NextResponse } from 'next/server'
import { withCronRun } from '@/lib/cron/run'
import { runBoardReverify } from '@/lib/jobs/board-reverify'

export const maxDuration = 300

// Hourly: lists the company boards (Greenhouse, Lever, Ashby, SmartRecruiters, Workday) of one sixteenth of the employer-listed jobs
// not confirmed for 11+ days, confirms every job a board still lists and archives the ones a complete list no longer holds.
// See src/lib/jobs/board-reverify.ts.
export const GET = withCronRun('board-reverify', async () => NextResponse.json(await runBoardReverify()), { recordResult: true })
