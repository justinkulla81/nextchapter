import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { withCronRun } from '@/lib/cron/run'

// Fires daily, 30 minutes before the ats-job-board-feed cron — freshness
// enforcement runs on the same cadence as the fetch that repopulates the
// queue, so a company's removed listing never lingers longer than one
// fetch cycle after it stops being reconfirmed. Anything whose expiresAt
// has passed gets archived (soft-hidden, not deleted) so it's actually
// removed from candidate view without losing admin history. A pending
// posting that was never approved after 30 days, or one that's gone quiet
// because the company took it down, ages out the same way. The only way
// expiresAt moves forward is a genuine reconfirmJobBoardPosting call (see
// src/lib/jobs/job-board-submission.ts) or the ATS feed re-finding the same
// URL still live — never a bare "bump."
export const maxDuration = 300

const EXPIRE_BATCH = 2000
const EXPIRE_MAX_BATCHES = 60
const TRIM_BATCH = 500
const TRIM_MAX_BATCHES = 100
/** The time the trim may take in one run. */
const TRIM_BUDGET_MS = 120_000
const DAY_MS = 86_400_000

/** Closing time up to which descriptions are trimmed, from the newest run that recorded one; 62 days ago when none did. */
async function lastTrimmedThrough(): Promise<number> {
  const runs = await prisma.cronRun.findMany({ where: { job: 'expire-job-postings', status: 'OK', detail: { contains: 'trimmedThrough' } }, orderBy: { startedAt: 'desc' }, take: 1, select: { detail: true } })
  const at = Date.parse(/"trimmedThrough":"([^"]+)"/.exec(runs[0]?.detail ?? '')?.[1] ?? '')
  return Number.isFinite(at) ? at : Date.now() - 62 * DAY_MS
}

export const GET = withCronRun('expire-job-postings', async () => {
  // closeReason 'expired': not reconfirmed in time (src/lib/jobs/job-status.ts).
  // Bounded batches through the partial index "ExclusiveJobPosting_open_expiresAt_idx"
  // (prisma/manual/exclusive-job-posting-open-expires-idx.sql). One unbounded updateMany over the
  // ~2M-row table hit the statement timeout on 2026-12-16 and 12-17 and expired nothing, leaving
  // ~80k stale postings open. A batch that times out stops the expiry for this run without failing
  // it; the committed batches stand and the next run continues.
  let expired = 0
  let expireStopped: string | null = null
  for (let i = 0; i < EXPIRE_MAX_BATCHES; i++) {
    let n: number
    try {
      n = await prisma.$transaction(async (tx) => {
        await tx.$executeRawUnsafe(`SET LOCAL statement_timeout = '20s'`)
        await tx.$executeRawUnsafe(`SET LOCAL lock_timeout = '5s'`)
        return tx.$executeRaw`
          UPDATE public."ExclusiveJobPosting" SET "archivedAt" = now(), "closeReason" = 'expired'
          WHERE id IN (
            SELECT id FROM public."ExclusiveJobPosting"
            WHERE "archivedAt" IS NULL AND "expiresAt" IS NOT NULL AND "expiresAt" < now()
            LIMIT ${EXPIRE_BATCH}
            FOR UPDATE SKIP LOCKED
          )`
      }, { timeout: 30_000 })
    } catch (err) {
      expireStopped = err instanceof Error ? err.message.slice(-200) : String(err).slice(0, 200)
      console.error('expire-job-postings: expiry stopped', err)
      break
    }
    expired += n
    if (n < EXPIRE_BATCH) break
  }
  if (expired === 0 && expireStopped) throw new Error(`expire-job-postings: no batch committed: ${expireStopped}`)

  // Full descriptions are stored for open jobs (aggregator feeds need them). A posting closed
  // over 30 days ago goes back to the ~1,000-character excerpt, so closed rows don't grow the
  // database without bound; if it is listed again the next import stores the full text.
  // Bounded batches with a short statement timeout, so the cron never holds long locks.
  // Batches of 500 (2,000 hit the 20 s timeout on 2026-11-17). A batch that still times out stops the
  // trim for today without failing the run: the expiry batches above have already committed, and tomorrow's
  // run picks the rest up.
  // One closing day at a time from where the last run got to (trimmedThrough, kept in the run's own record). Searched as one range, each
  // run began at the oldest closed posting and re-read every row already trimmed (about 310,000 by late December) before reaching one
  // that was not, so every run timed out and trimmed nothing, without a word to anyone.
  let trimmed = 0
  let batches = 0
  let trimStopped: string | null = null
  const trimUntil = Date.now() + TRIM_BUDGET_MS
  const trimEnd = Date.now() - 30 * DAY_MS
  let trimmedThrough = await lastTrimmedThrough()
  while (trimmedThrough < trimEnd && !trimStopped) {
    const from = new Date(trimmedThrough).toISOString()
    const to = Math.min(trimmedThrough + DAY_MS, trimEnd)
    for (;;) {
      if (batches >= TRIM_MAX_BATCHES || Date.now() > trimUntil) { trimStopped = 'budget'; break }
      let n: number
      try {
        n = await prisma.$transaction(async (tx) => {
          await tx.$executeRawUnsafe(`SET LOCAL statement_timeout = '20s'`)
          await tx.$executeRawUnsafe(`SET LOCAL lock_timeout = '5s'`)
          return tx.$executeRaw`
            UPDATE public."ExclusiveJobPosting" SET "description" = left("description", 1000) || '…'
            WHERE id IN (
              SELECT id FROM public."ExclusiveJobPosting"
              WHERE "archivedAt" >= ${from}::timestamp AND "archivedAt" < ${new Date(to).toISOString()}::timestamp
                AND octet_length("description") > 4000
              LIMIT ${TRIM_BATCH}
            )`
        }, { timeout: 30_000 })
      } catch (err) {
        trimStopped = err instanceof Error ? err.message.slice(-200) : String(err).slice(0, 200)
        console.error('expire-job-postings: description trim stopped', err)
        break
      }
      batches++
      trimmed += n
      if (n < TRIM_BATCH) { trimmedThrough = to; break }
    }
  }

  return NextResponse.json({ expired, expireStopped, trimmedClosedDescriptions: trimmed, trimmedThrough: new Date(trimmedThrough).toISOString(), trimStopped })
}, { recordResult: true })
