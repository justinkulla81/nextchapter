import { NextResponse } from 'next/server'
import { withCronRun } from '@/lib/cron/run'
import { runInterfolioFeed } from '@/lib/jobs/interfolio-feed'

export const maxDuration = 300

// Twice a day: every listed university's Interfolio faculty board, confirming the jobs we hold, archiving ours that left and adding
// new ones that pass the import screen. See src/lib/jobs/interfolio-feed.ts.
export const GET = withCronRun('interfolio-feed', async () => NextResponse.json(await runInterfolioFeed()), { recordResult: true })
