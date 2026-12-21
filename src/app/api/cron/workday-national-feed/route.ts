import { NextResponse } from 'next/server'
import { withCronRun } from '@/lib/cron/run'
import { runWorkdayNationalFeed } from '@/lib/jobs/workday-national-feed'

export const maxDuration = 300

// Hourly: reads one eighth of ~230 large employers' own Workday sites (each every 8 hours), confirms the jobs we hold that are still listed,
// archives ours that left, and adds new US jobs at every level from entry up that pass the import screen, with their full text.
// See src/lib/jobs/workday-national-feed.ts.
export const GET = withCronRun('workday-national-feed', async () => NextResponse.json(await runWorkdayNationalFeed()), { recordResult: true })
