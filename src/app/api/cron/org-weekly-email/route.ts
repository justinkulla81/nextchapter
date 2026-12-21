import { NextResponse } from 'next/server'
import { withCronRun } from '@/lib/cron/run'
import { sendOrgWeeklyEmails } from '@/lib/workforce/weekly-email-data'

// Mondays (in bundle-monday, after ui-claims): the "what changed" email to each economic development organization's admins that
// switched it on (Admin › Overview › Monday email; off by default). Reads stored figures only (metro-stats, the One Louisville
// snapshot, the 'ui-claims' and 'org-weekly-history' rows), WARN notices of the last 14 days in the metros' states (narrow, at most
// 2,000 rows x ~200 B) and two member counts per organization: ~1 MB a week.
export const maxDuration = 300

export const GET = withCronRun('org-weekly-email', async () => {
  const result = await sendOrgWeeklyEmails()
  return NextResponse.json({ ok: true, ...result })
}, { recordResult: true })
