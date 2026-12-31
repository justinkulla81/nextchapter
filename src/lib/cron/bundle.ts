import 'server-only'
import { NextResponse, type NextRequest } from 'next/server'
import { isBearerAuthorized } from '@/lib/auth/bearer-secret'

type JobRoute = (request: NextRequest) => Promise<Response> | Response

/**
 * One vercel.json cron that runs several small jobs one after another. Vercel allows 100 crons in all, so jobs that
 * take a second or two and run around the same time share a slot instead.
 *
 * Each job is still its own route, already wrapped in withCronRun, so it keeps its own ledger row, its own retry and
 * its own "Run now". One job failing does not stop the rest.
 *
 * `capMs` is for a job that can hang: past its cap the bundle moves on to the next job. A hang used to hold the bundle until Vercel cut
 * it off, and every job behind it was skipped that day (bundle-daily-1200, five times from Dec 23 to 31, 2026). The hung job's
 * ledger row stays open, so the watchdog still reports it.
 * The jobs and the bundle's schedule are listed in
 * CRON_BUNDLES (schedule.ts), which is how the watchdog keeps checking each job by name.
 */
export function cronBundle(jobs: Record<string, JobRoute>, capMs: Record<string, number> = {}) {
  return async function GET(request: NextRequest): Promise<Response> {
    if (!isBearerAuthorized(request.headers.get('authorization'), process.env.CRON_SECRET)) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }
    const results: Record<string, number> = {}
    for (const [job, route] of Object.entries(jobs)) {
      try {
        results[job] = await withinCap(job, (async () => (await route(request)).status)(), capMs[job])
      } catch (e) {
        console.error('Cron bundle: job threw', job, e)
        results[job] = 500
      }
    }
    const ok = Object.values(results).every((status) => status >= 200 && status < 300)
    return NextResponse.json({ ok, results }, { status: ok ? 200 : 500 })
  }
}

/** The job's status, or 504 once its cap passes. */
async function withinCap(job: string, run: Promise<number>, cap?: number): Promise<number> {
  if (!cap) return run
  let timer: ReturnType<typeof setTimeout> | undefined
  const late = new Promise<number>((resolve) => {
    timer = setTimeout(() => {
      console.error(`Cron bundle: ${job} passed its ${Math.round(cap / 1000)} s cap; moving on`)
      resolve(504)
    }, cap)
  })
  // A job left behind may still fail later; that must not surface as an unhandled rejection.
  run.catch(() => {})
  try {
    return await Promise.race([run, late])
  } finally {
    clearTimeout(timer)
  }
}
