import { NextResponse } from 'next/server'
import { withCronRun } from '@/lib/cron/run'
import { runAmazonFeed } from '@/lib/jobs/amazon-feed'

export const maxDuration = 300

// Every 3 hours: lists Amazon's US jobs state by state from amazon.jobs's own search, confirms the jobs we hold that are still listed,
// archives ours that left, and adds new US jobs that pass the import screen, with their full text. See src/lib/jobs/amazon-feed.ts.
export const GET = withCronRun('amazon-feed', async () => NextResponse.json(await runAmazonFeed()), { recordResult: true })
