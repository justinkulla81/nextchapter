import { NextResponse } from 'next/server'
import { withCronRun } from '@/lib/cron/run'
import { prisma } from '@/lib/prisma'
import { closeFromFrom, rebuildHiringIndex, sweepAfterFrom } from '@/lib/companies/hiring-index'

export const maxDuration = 300

// Nightly company hiring index (src/lib/companies/hiring-index.ts), incremental, the upkeep half:
// links and copies new postings, closes archived openings and sweeps open ones (benchmarks rebuilt Sundays).
// Repricing and reprofiling run after it in their own cron, company-hiring-pricing (split 2026-12-20).
// Paged, with a time budget, so no statement rewrites the whole table. Rerun-safe.
//
// The sweep of open openings resumes where the last run stopped: every ledger note and the result carry `sweepAfter`, so a run that fails
// a later phase or is cut off still hands its position on.
export const GET = withCronRun(
  'company-hiring-index',
  async (_request, ctx) => {
    const [last, prev] = await Promise.all([
      prisma.cronRun.findFirst({ where: { job: 'company-hiring-index', status: 'OK' }, orderBy: { startedAt: 'desc' }, select: { startedAt: true } }),
      prisma.cronRun.findFirst({ where: { job: 'company-hiring-index', status: { not: 'RUNNING' } }, orderBy: { startedAt: 'desc' }, select: { detail: true } }),
    ])
    let sweepAfter = sweepAfterFrom(prev?.detail)
    // Where the last run's close ran out of time, so a backlog of archived postings is carried on from, not skipped (2026-12-20).
    let closeFrom: string | null = closeFromFrom(prev?.detail)?.toISOString() ?? null
    // No successful run yet: the one-time full rebuild covered everything before today.
    const result = await rebuildHiringIndex({
      since: last?.startedAt ?? new Date(Date.now() - 86_400_000),
      sweepAfter,
      closeFrom: closeFrom ? new Date(closeFrom) : null,
      part: 'upkeep',
      onSweep: (after) => {
        sweepAfter = after
      },
      onClose: (at) => {
        closeFrom = at ? at.toISOString() : null
      },
      onStep: (step, ms) => ctx.progress({ sweepAfter, closeFrom, step, ms }),
    })
    return NextResponse.json(result)
  },
  { recordResult: true }
)
