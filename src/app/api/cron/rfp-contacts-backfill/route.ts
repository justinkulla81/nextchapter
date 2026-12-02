import { NextResponse, type NextRequest } from 'next/server'
import { prisma } from '@/lib/prisma'
import { backfillRfpContacts } from '@/lib/crm/rfp-contacts-backfill'
import { withCronRun } from '@/lib/cron/run'

export const maxDuration = 300

// Hourly (vercel.json): files the named contacts of the RFPs, grants and bids stored in the CRM (owner, 2026-12-02). Each run reads
// up to ~200 s of workforce-board bid documents (each bid once, so the stored ~1,000 are done in about a day, and after that a run
// reads only the few new ones). The small sources (leads, Grants.gov, digest notes, bid evaluations) run when no run finished in
// the last 20 hours, so once a day. ?dryRun=1 writes nothing and reads no documents. Idempotent throughout.
// Data: a bid run reads at most ~100 narrow BoardBid rows plus CRM lookups (<1 MB); the daily sources ~225 lead rows (~1 MB).
export const GET = withCronRun('rfp-contacts-backfill', async (request: NextRequest) => {
  const dryRun = request.nextUrl.searchParams.get('dryRun') === '1'
  const recent = await prisma.cronRun.findFirst({
    where: { job: 'rfp-contacts-backfill', status: 'OK', startedAt: { gte: new Date(Date.now() - 20 * 3_600_000) } },
    select: { id: true },
  })
  const result = await backfillRfpContacts({ commit: !dryRun, bids: !dryRun, sources: !recent || dryRun, bidDeadlineMs: 200_000 })
  return NextResponse.json(result)
}, { recordResult: true })
