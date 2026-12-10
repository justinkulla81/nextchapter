import { NextResponse } from 'next/server'
import { withCronRun } from '@/lib/cron/run'
import { runWarnWebhooks } from '@/lib/warn/webhooks'

export const maxDuration = 180

// Hourly (bundle-hourly-light): POSTs new WARN notices to each organization's webhook for its region, and retries failed
// deliveries (src/lib/warn/webhooks.ts). Reads a few webhook rows, the notices fetched since the oldest cursor, and at most
// 50 due deliveries a run.
export const GET = withCronRun('warn-webhooks', async () => NextResponse.json(await runWarnWebhooks(120_000)), { recordResult: true })
