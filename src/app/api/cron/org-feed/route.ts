import { NextResponse } from 'next/server'
import { withCronRun } from '@/lib/cron/run'
import { runOrgFeed } from '@/lib/notifications/org-feed-sources'

export const maxDuration = 120

// Hourly (bundle-hourly-light): the org portal's "What's happening" feed (src/lib/notifications/org-feed-sources.ts). New WARN
// notices in each organization's region or tracked markets every hour; new funding and the region's job count once a day.
// Reads the organizations' region settings (narrow JSON paths), the notices fetched in the last 3 hours in their states, and once
// a day up to 500 open funding rows and the county job counts. About 3 MB a day.
export const GET = withCronRun('org-feed', async () => NextResponse.json(await runOrgFeed()), { recordResult: true })
