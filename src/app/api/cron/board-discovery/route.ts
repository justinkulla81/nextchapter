import { NextResponse } from 'next/server'
import { withCronRun } from '@/lib/cron/run'
import { runBoardDiscovery } from '@/lib/jobs/board-discovery'

export const maxDuration = 300

// Every 6 hours: files the job boards named in each new Common Crawl index (monthly) Workday sites are checked by workday-site-check.
// See src/lib/jobs/board-discovery.ts.
export const GET = withCronRun('board-discovery', async () => NextResponse.json(await runBoardDiscovery()), { recordResult: true })
