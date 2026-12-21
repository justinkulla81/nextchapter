import { NextResponse } from 'next/server'
import { withCronRun } from '@/lib/cron/run'
import { runWorkableFeed } from '@/lib/jobs/workable-feed'

export const maxDuration = 300

// Hourly: the next ~75 pages of Workable's US job search (one every 3 s), confirming the jobs we hold, reopening the ones closed for
// age and adding new ones that pass the import screen. The run's answer holds where to start next. See src/lib/jobs/workable-feed.ts.
export const GET = withCronRun('workable-feed', async () => NextResponse.json(await runWorkableFeed()), { recordResult: true })
