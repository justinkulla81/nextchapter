import 'server-only'
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'

// Writes for the liveness system (liveness.ts, ncrawl/liveness.py): archive postings
// found dead (closeReason 'expired_checked'), stamp lastVerifiedAt on ones found live,
// and point a still-live aggregator job at its new link. Only feed rows (source
// 'ats_feed': the crawler import and the ATS feed cron) are ever archived this way —
// a job an employer or recruiter posted on NextChapter is theirs to close.

export async function archiveDeadPostings(where: { ids?: string[]; urls?: string[] }, now: Date = new Date()): Promise<number> {
  const or: Prisma.ExclusiveJobPostingWhereInput[] = []
  if (where.ids?.length) or.push({ id: { in: where.ids } })
  if (where.urls?.length) or.push({ url: { in: where.urls } })
  if (or.length === 0) return 0
  const r = await prisma.exclusiveJobPosting.updateMany({
    where: { OR: or, archivedAt: null, source: 'ats_feed' },
    data: { archivedAt: now, closeReason: 'expired_checked', lastVerifiedAt: now },
  })
  return r.count
}

/**
 * Company job history follows the board for the postings just archived (best-effort; the nightly hiring index closes the rest and its
 * sweep catches anything missed). Keyed by their urls, in chunks, so it touches only those openings. It used to run
 * closeArchivedOpenings() with no `since`, which walks every archived posting (~900k): 40 s a statement on average, up to the 2-minute
 * statement timeout, batch after batch, after every re-verify run that archived anything (direct-reverify ran 240-316 s of a 150 s
 * budget and once to its bundle's 800 s limit, 2026-12-18).
 */
export async function closeOpeningsQuietly(urls: string[]): Promise<number> {
  let closed = 0
  try {
    for (let i = 0; i < urls.length; i += 1000) {
      closed += await prisma.$executeRaw`
        UPDATE "CompanyJobOpening" o
        SET "closedAt" = p."archivedAt", "closeReason" = p."closeReason", "updatedAt" = now()
        FROM "ExclusiveJobPosting" p
        WHERE o.url = ANY(${urls.slice(i, i + 1000)}::text[]) AND p.url = o.url
          AND p."archivedAt" IS NOT NULL AND o."closedAt" IS NULL AND o."lastSeenAt" <= p."archivedAt"`
    }
  } catch (error) {
    console.error('liveness: could not close archived openings', error)
  }
  return closed
}

/**
 * A job confirmed again within this long of its last stamp keeps that stamp. lastVerifiedAt is in six indexes, so every stamp rewrites the
 * row and all its index entries: ~640k a day for ~255k different jobs (2026-12-28), most of them repeats within hours. Every reader of
 * the column works in days (3, 8, 11, 14); the tightest is "checked in the last 24 hours", which this stays well inside.
 */
export const RESTAMP_AFTER_HOURS = 12

/** lastVerifiedAt = `at` per url, when that is RESTAMP_AFTER_HOURS or more past what we hold. Returns how many held jobs `at` confirms, restamped or not. */
export async function stampVerified(rows: { url: string; at: Date }[]): Promise<number> {
  // Sorted, and retried on a deadlock: two feeds stamping overlapping rows at once deadlocked (usajobs-board-feed, 2026-12-21).
  const clean = rows.filter((r) => r.url && !Number.isNaN(r.at.getTime())).sort((x, y) => (x.url < y.url ? -1 : x.url > y.url ? 1 : 0))
  let n = 0
  for (let i = 0; i < clean.length; i += 1000) {
    const chunk = clean.slice(i, i + 1000)
    const [row] = await retryOnDeadlock(() => prisma.$queryRaw<{ n: number }[]>`
      WITH held AS MATERIALIZED (
        SELECT q.id, v.at, q."lastVerifiedAt" AS was
        FROM unnest(${chunk.map((r) => r.url)}::text[], ${chunk.map((r) => r.at.toISOString())}::timestamptz[]) AS v(url, at)
        JOIN "ExclusiveJobPosting" q ON q.url = v.url AND (q."lastVerifiedAt" IS NULL OR q."lastVerifiedAt" < v.at)
      ), due AS MATERIALIZED (
        SELECT q.id, h.at FROM held h JOIN "ExclusiveJobPosting" q ON q.id = h.id
        WHERE h.was IS NULL OR h.was <= h.at - make_interval(hours => ${RESTAMP_AFTER_HOURS}::int)
        ORDER BY q.id
        FOR UPDATE OF q
      ), stamped AS (
        UPDATE "ExclusiveJobPosting" p SET "lastVerifiedAt" = due.at FROM due
        WHERE p.id = due.id AND (p."lastVerifiedAt" IS NULL OR p."lastVerifiedAt" < due.at)
      )
      SELECT count(*)::int AS n FROM held
    `)
    n += row?.n ?? 0
  }
  return n
}

/** Runs a write again (up to 3 tries, a short random wait between) when Postgres picked it as a deadlock's victim. */
export async function retryOnDeadlock<T>(fn: () => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await fn()
    } catch (e) {
      const deadlock = /40P01|deadlock detected/.test(e instanceof Error ? e.message : String(e))
      if (!deadlock || attempt >= 3) throw e
      await new Promise((r) => setTimeout(r, 200 + Math.random() * 800 * attempt))
    }
  }
}

/** A live job re-listed under a new aggregator link (Jooble re-issues ids): move the row. */
export async function moveLinks(rows: { from: string; to: string; at: Date }[]): Promise<{ moved: number; collapsed: number }> {
  let moved = 0
  let collapsed = 0
  for (const r of rows) {
    if (!r.from || !r.to || r.from === r.to) continue
    const target = await prisma.exclusiveJobPosting.findUnique({ where: { url: r.to }, select: { id: true } })
    if (target) {
      // The new link is already on the board: the old row is a second copy of it.
      const c = await prisma.exclusiveJobPosting.updateMany({
        where: { url: r.from, archivedAt: null, source: 'ats_feed' },
        data: { archivedAt: r.at, closeReason: 'duplicate' },
      })
      collapsed += c.count
      await prisma.exclusiveJobPosting.updateMany({ where: { url: r.to }, data: { lastVerifiedAt: r.at } })
    } else {
      const c = await prisma.exclusiveJobPosting.updateMany({
        where: { url: r.from, source: 'ats_feed' },
        data: { url: r.to, lastVerifiedAt: r.at },
      })
      moved += c.count
    }
  }
  return { moved, collapsed }
}

/**
 * The board's highest-traffic live crawler jobs, for the crawler's 3-hourly hot liveness
 * pass: member clicks (last 30 days, weight 3), saves (2), fresh-job alert sends (last 7
 * days, 1).
 */
export async function hotPostingUrls(limit: number): Promise<string[]> {
  const rows = await prisma.$queryRaw<{ url: string }[]>`
    WITH t AS (
      SELECT "sourceId" AS id, 3 AS w FROM "JobClickEvent"
        WHERE source = 'job_board' AND "createdAt" > now() - interval '30 days'
      UNION ALL
      SELECT "sourceId", 2 FROM "TrackedJob"
        WHERE source = 'job_board' AND "savedAt" IS NOT NULL AND "dismissedAt" IS NULL
      UNION ALL
      SELECT "postingId", 1 FROM "FreshJobAlertSend" WHERE "sentAt" > now() - interval '7 days'
    )
    SELECT p.url FROM t JOIN "ExclusiveJobPosting" p ON p.id = t.id
    WHERE p."archivedAt" IS NULL AND p."addedBy" IN ('ncrawl', 'bulk_import')
    GROUP BY p.url ORDER BY sum(t.w) DESC LIMIT ${limit}
  `
  return rows.map((r) => r.url)
}

/** Crawler rows archived as dead since `since` (click-time closures the crawler should copy). */
export async function closedSince(since: Date, limit = 5000): Promise<string[]> {
  const rows = await prisma.exclusiveJobPosting.findMany({
    where: { addedBy: 'ncrawl', closeReason: 'expired_checked', archivedAt: { gte: since } },
    select: { url: true },
    take: limit,
  })
  return rows.map((r) => r.url)
}
