import { NextResponse } from 'next/server'
import { withCronRun } from '@/lib/cron/run'
import { runFilledFollowUps, runRegionAlerts } from '@/lib/regions/board-owner-server'
import { finishRegionPage, loadRegionView } from '@/lib/regions/region-board-server'

export const maxDuration = 300

// Region board mail, daily: the one "Filled?" question to employers whose job posted through an organization's board closed (or is
// 30 days old), and the weekly region job alerts (each alert waits its seven days). Both send only with JOB_ALERT_EMAILS=1 and
// share the job alerts' daily cap; otherwise the response is a dry run of counts, no addresses.
export const GET = withCronRun('region-board-mail', async () => {
  const filled = await runFilledFollowUps().catch((e) => ({ error: e instanceof Error ? e.message : String(e) }))
  const alerts = await runRegionAlerts(loadRegionView, finishRegionPage).catch((e) => ({ error: e instanceof Error ? e.message : String(e) }))
  return NextResponse.json({ filled, alerts })
})
