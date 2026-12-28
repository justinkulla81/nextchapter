import { NextResponse } from 'next/server'
import { withCronRun } from '@/lib/cron/run'
import { captureServerEvent } from '@/lib/posthog/server'
import { snapshotAllRegions } from '@/lib/regions/hiring-history-server'

export const maxDuration = 120

// Regional hiring history (src/lib/regions/hiring-history-server.ts): this month's open and new white-collar jobs per region, by
// employer, role family and county, saved as compact rows. Daily in bundle-data-light; each run replaces this month's rows, so a rerun
// (Job health "Run now", ops-cron) is safe and a closed month keeps its figures as of its last day. ~2 MB read a run.
export const GET = withCronRun('region-hiring-snapshot', async () => {
  const results = await snapshotAllRegions()
  captureServerEvent('cron', 'region_hiring_snapshot_run', { regions: results.length, failed: results.filter((r) => r.error).length, results })
  const failed = results.filter((r) => r.error)
  return NextResponse.json({ results }, { status: failed.length && failed.length === results.length ? 500 : 200 })
})
