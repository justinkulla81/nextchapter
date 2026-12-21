import { NextResponse } from 'next/server'
import { withCronRun } from '@/lib/cron/run'
import { runPhenomFeed } from '@/lib/jobs/phenom-feed'

export const maxDuration = 300

// Hourly: lists one sixth of the ~100 Phenom career sites (each every 6 hours), confirms the jobs we hold that are still listed,
// archives ours that left, and adds new US jobs that pass the import screen, with their full text. See src/lib/jobs/phenom-feed.ts.
export const GET = withCronRun('phenom-feed', async () => NextResponse.json(await runPhenomFeed()), { recordResult: true })
