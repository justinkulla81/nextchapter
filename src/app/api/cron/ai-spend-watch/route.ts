import { NextResponse } from 'next/server'
import { withCronRun } from '@/lib/cron/run'
import { runAiSpendWatch } from '@/lib/ai-spend/watch'

export const maxDuration = 60

// Hourly (in bundle-hourly-light): the AI spend early warning (lib/ai-spend/watch-rules.ts). Emails the owner, at most once per
// warning a day, when the month is on pace past $1,500, the system pool runs ahead of the month, a feature spikes, one run costs
// over $25, or a pool is within 2 days of its hard stop. Owner request 2026-12-21. Safe to repeat: the dedupe holds a sent warning.
export const GET = withCronRun('ai-spend-watch', async () => NextResponse.json(await runAiSpendWatch()), { recordResult: true })
