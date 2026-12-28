import { NextResponse } from 'next/server'
import { withCronRun } from '@/lib/cron/run'
import { runDiscoveredWorkday } from '@/lib/jobs/board-discovery'

export const maxDuration = 300

// Hourly: up to 50 discovered Workday sites that are due, read by the national Workday feed's code. See src/lib/jobs/board-discovery.ts.
export const GET = withCronRun('discovered-workday-feed', async () => NextResponse.json(await runDiscoveredWorkday()), { recordResult: true })
