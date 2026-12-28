import { NextResponse, type NextRequest } from 'next/server'
import { isBearerAuthorized } from '@/lib/auth/bearer-secret'
import { invokeCron } from '@/lib/cron/invoke'
import { RERUN_SAFE_JOBS } from '@/lib/cron/schedule'
import { captureServerEvent } from '@/lib/posthog/server'

export const maxDuration = 800
export const dynamic = 'force-dynamic'

// "Run now" for Claude's cloud sessions: the same as the Job health button (only jobs that are safe to repeat), for a
// session that has no admin login and cannot read CRON_SECRET. Bearer NC_OPS_TOKEN (OpsSecret), like ops-fetch.
// Body: { job: 'market-size' }. Waits for the job and returns its status; the job keeps its own CronRun row (trigger manual).
export async function POST(request: NextRequest) {
  if (!isBearerAuthorized(request.headers.get('authorization'), process.env.NC_OPS_TOKEN)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  let job = ''
  try {
    job = String(((await request.json()) as { job?: unknown }).job ?? '')
  } catch {
    return NextResponse.json({ error: 'Send JSON: { "job": "<name>" }.' }, { status: 400 })
  }
  if (!RERUN_SAFE_JOBS.has(job)) return NextResponse.json({ error: 'Only jobs that are safe to repeat can be run this way.' }, { status: 400 })
  const result = await invokeCron(job, 'manual', 780_000)
  captureServerEvent('cron', 'job_run_now_clicked', { job, ok: result.ok, status: result.status, source: 'ops-cron' })
  return NextResponse.json({ job, ...result }, { status: result.ok ? 200 : 502 })
}
