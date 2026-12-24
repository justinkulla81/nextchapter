import { NextResponse } from 'next/server'
import { withCronRun } from '@/lib/cron/run'
import { runMonthlyResearchSummary } from '@/lib/research-notes/monthly-summary'

export const maxDuration = 120

// Daily at 12:00 UTC (in bundle-daily-1200), but it does its work once, on the 1st: the owner's email on what they sent to research@
// last month (lib/research-notes/monthly-summary.ts). The 2nd and 3rd only retry a failed run; other days answer "skipped" with no read.
export const GET = withCronRun('research-monthly', async () => NextResponse.json(await runMonthlyResearchSummary()), { recordResult: true })
