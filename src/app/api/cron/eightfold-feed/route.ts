import { NextResponse } from 'next/server'
import { withCronRun } from '@/lib/cron/run'
import { runEightfoldFeed } from '@/lib/jobs/eightfold-feed'

export const maxDuration = 300

// Hourly: reads all ~33 Eightfold career sites (Microsoft, Lockheed Martin, Northrop Grumman, Qualcomm ...), each at its own pace,
// newest jobs first, confirms the jobs we hold that are still listed, archives ours that left, and adds new US jobs that pass the import
// screen, with their full text. See src/lib/jobs/eightfold-feed.ts.
export const GET = withCronRun('eightfold-feed', async () => NextResponse.json(await runEightfoldFeed()), { recordResult: true })
