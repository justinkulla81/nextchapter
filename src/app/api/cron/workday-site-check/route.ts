import { NextResponse } from 'next/server'
import { withCronRun } from '@/lib/cron/run'
import { runWorkdaySiteCheck } from '@/lib/jobs/board-discovery'

export const maxDuration = 300

// Hourly: checks up to 400 discovered Workday sites (live, empty, gone or behind a bot challenge). See src/lib/jobs/board-discovery.ts.
export const GET = withCronRun('workday-site-check', async () => NextResponse.json(await runWorkdaySiteCheck()), { recordResult: true })
