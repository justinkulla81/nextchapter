import { NextResponse } from 'next/server'
import { withCronRun } from '@/lib/cron/run'
import { runDiscoveredBoardFeed } from '@/lib/jobs/discovered-board-feed'

export const maxDuration = 300

// Hourly: the discovered Greenhouse, Lever, Ashby and SmartRecruiters boards that are due, read through their public job APIs.
// See src/lib/jobs/discovered-board-feed.ts.
export const GET = withCronRun('discovered-board-feed', async () => NextResponse.json(await runDiscoveredBoardFeed()), { recordResult: true })
