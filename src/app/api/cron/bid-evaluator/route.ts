import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { evaluateSource } from '@/lib/bid-evaluator/run'
import { evaluatedKeys, loadCandidates } from '@/lib/bid-evaluator/store'
import { runQueue } from '@/lib/bid-evaluator/queue'
import { captureServerEvent } from '@/lib/posthog/server'
import { withCronRun } from '@/lib/cron/run'

export const maxDuration = 800

/** At most this many documents read and scored a day (one model call each), counted across runs, so a second run or a
 *  "Run now" cannot overspend. A page that could not be read (UNREAD) or an error does not count. Owner approved a scheduled
 *  run, 2026-12-22. */
export const DAILY_EVALUATIONS = 10
/** Most opportunities tried in one run (one page fetch each, no model call when the page cannot be read). */
const MAX_ATTEMPTS = 30
/** Stop after this many errors in a run: they are usually the same error for every item. */
const MAX_FAILURES = 3
export const CRON_BY = 'cron:bid-evaluator'

/**
 * Daily (in bundle-daily-1030): evaluates open RFPs, board bids and grants not yet evaluated, real solicitations first and
 * soonest deadline first (src/lib/bid-evaluator/queue.ts), and files each document's named contact in the CRM. Emails no one.
 * A page that cannot be read is marked UNREAD and skipped for 14 days. Stops at DAILY_EVALUATIONS a day, MAX_ATTEMPTS or
 * MAX_FAILURES a run, or after ~10 minutes; the next day picks up where it stopped.
 */
export const GET = withCronRun('bid-evaluator', async () => {
  const started = Date.now()
  const dayStart = new Date(); dayStart.setUTCHours(0, 0, 0, 0)
  const doneToday = await prisma.bidEvaluation.count({ where: { evaluatedBy: CRON_BY, evaluatedAt: { gte: dayStart }, verdict: { not: 'UNREAD' } } })
  const budget = Math.max(0, DAILY_EVALUATIONS - doneToday)
  const [cands, done] = await Promise.all([loadCandidates(), evaluatedKeys()])
  const open = cands.filter((c) => !done.has(`${c.sourceKind}:${c.sourceId}`))
  const tally = await runQueue(
    open,
    { budget, maxAttempts: MAX_ATTEMPTS, maxFailures: MAX_FAILURES, maxMs: 600_000 },
    (c) => evaluateSource(c.sourceKind, c.sourceId, CRON_BY),
    (c, e) => console.error('bid-evaluator cron:', c.sourceKind, c.sourceId, e instanceof Error ? e.message : e),
  )
  const summary = { ok: true, ms: Date.now() - started, waiting: open.length, ...tally, doneTodayBefore: doneToday }
  captureServerEvent('system', 'bid_evaluator_cron_ran', summary)
  return NextResponse.json(summary)
}, { recordResult: true })
