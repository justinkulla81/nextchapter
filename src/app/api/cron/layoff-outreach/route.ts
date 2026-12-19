import { NextResponse } from 'next/server'
import { withCronRun } from '@/lib/cron/run'
import { runOutreachSweep } from '@/lib/warn/outreach/sweep'
import { queueOutreachFollowUps } from '@/lib/warn/outreach/follow-up-queue'

export const maxDuration = 300

// Hourly: emails the contacts of layoffs of 50+ jobs that never got a full alert (the alert path covers 250+ and CRM employers), then
// queues the one follow-up for employer-HR emails sent 5 to 12 days ago with no answer (follow-up.ts).
// Reads at most 60 notices and their outreach editions, and at most 200 narrow recipient rows, per run; sends nothing itself (the
// mailing-send cron does).
export const GET = withCronRun('layoff-outreach', async () => NextResponse.json({ sweep: await runOutreachSweep(), followUps: await queueOutreachFollowUps() }))
