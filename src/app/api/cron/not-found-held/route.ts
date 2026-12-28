import { NextResponse } from 'next/server'
import { withCronRun } from '@/lib/cron/run'
import { releaseHeldAlerts } from '@/lib/not-found/alert'

export const maxDuration = 120

// Hourly (bundle-hourly-light): 404 alerts held while main had an undeployed change (src/lib/not-found/pending-deploy.ts) are
// checked again once a newer deployment is live, and emailed only if the page is still missing. Reads at most 50 rows of a
// table that is normally empty (~0 bytes a run).
export const GET = withCronRun('not-found-held', async () => NextResponse.json(await releaseHeldAlerts()), { recordResult: true })
