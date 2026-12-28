import { NextResponse } from 'next/server'
import { withCronRun } from '@/lib/cron/run'
import { captureServerEvent } from '@/lib/posthog/server'
import { refreshClaims } from '@/lib/workforce/ui-claims-data'

// Mondays (in bundle-monday, before org-weekly-email): weekly unemployment insurance initial claims by state from the U.S.
// Department of Labor's ETA 539 file (keyless CSV, ~13 MB), stored as the 'ui-claims' BoardFigure (~100 KB). No database reads;
// one row written a week. The org portal shows them next to layoff notices; the Monday "what changed" email reads them too.
export const maxDuration = 120

export const GET = withCronRun('ui-claims', async () => {
  const result = await refreshClaims()
  captureServerEvent('cron', 'ui_claims_refreshed', result)
  return NextResponse.json({ ok: true, ...result })
}, { recordResult: true })
