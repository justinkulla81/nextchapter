import { NextResponse, type NextRequest } from 'next/server'
import { backfillRfpContacts } from '@/lib/crm/rfp-contacts-backfill'
import { withCronRun } from '@/lib/cron/run'

export const maxDuration = 300

// On demand, not scheduled: files the named contacts of the RFPs, grants and bids already stored in the CRM (2026-12-02).
// ?commit=1 writes (otherwise a dry run that reads no documents); ?bids=0 skips the board-bid document reads. Each bid is read
// once, so a second call carries on where the first stopped. New RFPs are handled by their own crons from now on.
export const GET = withCronRun('rfp-contacts-backfill', async (request: NextRequest) => {
  const p = request.nextUrl.searchParams
  const result = await backfillRfpContacts({ commit: p.get('commit') === '1', bids: p.get('bids') !== '0', bidDeadlineMs: 200_000 })
  return NextResponse.json(result)
})
