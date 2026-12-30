import { NextResponse } from 'next/server'
import { withCronRun } from '@/lib/cron/run'
import { prisma } from '@/lib/prisma'
import { rebuildHiringIndex } from '@/lib/companies/hiring-index'

export const maxDuration = 300

// Nightly, after company-hiring-index (in bundle-market-data at 08:20): reprices the company job openings that
// changed since this job's last good run plus a seventh of the rest, and rebuilds the company hiring profiles that are most out of
// date, employers with three or more open jobs first (src/lib/companies/hiring-index.ts).
// Split from company-hiring-index on 2026-12-20, when the two halves together ran 247-299 s. Paged, with a time budget. Rerun-safe.
export const GET = withCronRun(
  'company-hiring-pricing',
  async (_request, ctx) => {
    // Before the split, company-hiring-index did this work, so its last good run is where the first run counts from.
    const last =
      (await prisma.cronRun.findFirst({ where: { job: 'company-hiring-pricing', status: 'OK' }, orderBy: { startedAt: 'desc' }, select: { startedAt: true } })) ??
      (await prisma.cronRun.findFirst({ where: { job: 'company-hiring-index', status: 'OK' }, orderBy: { startedAt: 'desc' }, select: { startedAt: true } }))
    const result = await rebuildHiringIndex({
      since: last?.startedAt ?? new Date(Date.now() - 86_400_000),
      part: 'pricing',
      onStep: (step, ms) => ctx.progress({ step, ms }),
    })
    return NextResponse.json(result)
  },
  { recordResult: true }
)
