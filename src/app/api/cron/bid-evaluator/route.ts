import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { evaluateSource } from '@/lib/bid-evaluator/run'
import { evaluatedKeys, loadCandidates } from '@/lib/bid-evaluator/store'
import { captureServerEvent } from '@/lib/posthog/server'
import { withCronRun } from '@/lib/cron/run'

export const maxDuration = 800

/** At most this many new evaluations a day (one document read and one model call each), counted across runs, so a second run or a
 *  "Run now" cannot overspend. Owner approved a scheduled run, 2026-12-22. */
export const DAILY_EVALUATIONS = 10
export const CRON_BY = 'cron:bid-evaluator'

/**
 * Daily (in bundle-daily-1030): evaluates open RFPs, board bids and grants not yet evaluated, soonest deadline first
 * (src/lib/bid-evaluator), and files each document's named contact in the CRM. Emails no one. Stops at DAILY_EVALUATIONS a day
 * or after ~10 minutes; the next day picks up where it stopped.
 */
export const GET = withCronRun('bid-evaluator', async () => {
  const started = Date.now()
  const dayStart = new Date(); dayStart.setUTCHours(0, 0, 0, 0)
  const doneToday = await prisma.bidEvaluation.count({ where: { evaluatedBy: CRON_BY, evaluatedAt: { gte: dayStart } } })
  const budget = Math.max(0, DAILY_EVALUATIONS - doneToday)
  const [cands, done] = await Promise.all([loadCandidates(), evaluatedKeys()])
  const open = cands.filter((c) => !done.has(`${c.sourceKind}:${c.sourceId}`))
  const verdicts: Record<string, number> = {}
  let evaluated = 0
  let failed = 0
  for (const c of open.slice(0, budget)) {
    if (Date.now() - started > 600_000) break
    try {
      const r = await evaluateSource(c.sourceKind, c.sourceId, CRON_BY)
      verdicts[r.verdict] = (verdicts[r.verdict] ?? 0) + 1
      evaluated++
    } catch (e) {
      failed++
      console.error('bid-evaluator cron:', c.sourceKind, c.sourceId, e instanceof Error ? e.message : e)
    }
  }
  const summary = { ok: true, ms: Date.now() - started, waiting: open.length, evaluated, failed, verdicts, doneTodayBefore: doneToday }
  captureServerEvent('system', 'bid_evaluator_cron_ran', summary)
  return NextResponse.json(summary)
}, { recordResult: true })
