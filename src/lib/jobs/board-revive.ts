import 'server-only'
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { captureServerEvent } from '@/lib/posthog/server'
import { THIRTY_DAYS_MS } from '@/lib/jobs/gov-feed-core'
import { listBoard } from '@/lib/jobs/board-reverify'
import { BOARD_REVERIFY_CONCURRENCY, boardShard, groupByBoard, judgeBoard } from '@/lib/jobs/board-reverify-rules'
import {
  BOARD_REVIVE_BUDGET_MS, BOARD_REVIVE_PREDICATE_SQL, BOARD_REVIVE_REASONS, BOARD_REVIVE_ROWS, BOARD_REVIVE_WITHIN_DAYS, reviveKey,
} from '@/lib/jobs/board-revive-rules'

// Literal SQL (constants, no input), so the planner matches the partial index prisma/manual/2026-12-21-board-revive-index.sql.
const REVIVE_INDEX_PREDICATE = Prisma.raw(BOARD_REVIVE_PREDICATE_SQL)

// Bringing back jobs that were closed for age, not because they closed (2026-12-21). On Dec 18-20 about 82k bulk-imported jobs reached
// the 30-day expiry ('expired') and the crawler dropped ~28k it had not re-read ('aged_out'), though many were still listed by the
// employer. This job lists the boards (Greenhouse, Lever, Ashby, SmartRecruiters, Workday) of those rows the same way board-reverify
// does, one sixteenth of the boards an hour:
//   - a job the board still lists is reopened (archivedAt and closeReason cleared, confirmed now, expiring in 30 days), unless we
//     already hold an open row for the same employer and title;
//   - a job a complete list no longer holds is marked 'expired_checked', so it is not looked at again;
//   - a board that did not answer, or looks moved, is left for its next turn.
// Database reads per run: up to BOARD_REVIVE_ROWS rows of id, url, companyName, title (~250 B) = ~2 MB, plus a title check per employer
// with reopened jobs (~100 B a row). 24 runs a day = under 0.05 GB a day, falling to almost nothing once the backlog is cleared.

export interface BoardReviveResult {
  shard: number
  rows: number
  boards: number
  boardsListed: number
  boardsFailed: number
  revived: number
  heldElsewhere: number
  checkedClosed: number
  heldBack: number
  timedOut: boolean
}

export async function runBoardRevive(now = new Date(), opts: { dryRun?: boolean; shard?: number } = {}): Promise<BoardReviveResult> {
  const deadline = Date.now() + BOARD_REVIVE_BUDGET_MS
  const shard = opts.shard ?? boardShard(now)
  const out: BoardReviveResult = { shard, rows: 0, boards: 0, boardsListed: 0, boardsFailed: 0, revived: 0, heldElsewhere: 0, checkedClosed: 0, heldBack: 0, timedOut: false }
  const rows = await prisma.$queryRaw<{ id: string; url: string; companyName: string | null; title: string }[]>`
    SELECT id, url, "companyName", title FROM "ExclusiveJobPosting"
    WHERE ${REVIVE_INDEX_PREDICATE}
      AND (hashtext(split_part(url, '/', 3) || '/' || split_part(url, '/', 4)) & 15) = ${shard}::int
      AND "archivedAt" >= now() - make_interval(days => ${BOARD_REVIVE_WITHIN_DAYS}::int)
    ORDER BY "archivedAt" DESC
    LIMIT ${BOARD_REVIVE_ROWS}`
  out.rows = rows.length
  const groups = groupByBoard(rows)
  out.boards = groups.length
  if (!groups.length) return out

  const live = new Set<string>()
  const dead: string[] = []
  let next = 0
  await Promise.all(Array.from({ length: BOARD_REVERIFY_CONCURRENCY }, async () => {
    while (next < groups.length) {
      if (Date.now() > deadline) { out.timedOut = true; return }
      const g = groups[next++]
      const listed = await listBoard(g.board, deadline)
      if (!listed) { out.boardsFailed++; continue }
      out.boardsListed++
      const verdict = judgeBoard(g.rows, listed.keys, listed.complete)
      verdict.live.forEach((url) => live.add(url))
      if (verdict.archive) dead.push(...verdict.missing)
      else out.heldBack += verdict.missing.length
    }
  }))

  // One row per job: an open row for the same employer and title (another source's copy, or the job re-added since) keeps it.
  const back = rows.filter((r) => live.has(r.url))
  const byEmployer = new Map<string, Set<string>>()
  for (const r of back) if (r.companyName) byEmployer.set(r.companyName, (byEmployer.get(r.companyName) ?? new Set()).add(r.title))
  const open: { companyName: string | null; title: string }[] = []
  for (const [companyName, titles] of byEmployer) {
    open.push(...await prisma.exclusiveJobPosting.findMany({
      where: { companyName, title: { in: [...titles] }, archivedAt: null },
      select: { companyName: true, title: true },
      take: 2000,
    }))
  }
  const held = new Set(open.map((o) => reviveKey(o.companyName, o.title)))
  const revive: string[] = []
  for (const r of back) {
    const k = reviveKey(r.companyName, r.title)
    if (held.has(k)) { out.heldElsewhere++; continue }
    held.add(k)
    revive.push(r.id)
  }

  if (opts.dryRun) {
    out.revived = revive.length
    out.checkedClosed = dead.length
    return out
  }
  const at = new Date()
  const expiresAt = new Date(at.getTime() + THIRTY_DAYS_MS)
  for (let i = 0; i < revive.length; i += 1000) {
    const r = await prisma.exclusiveJobPosting.updateMany({
      where: { id: { in: revive.slice(i, i + 1000) }, archivedAt: { not: null } },
      data: { archivedAt: null, closeReason: null, lastVerifiedAt: at, lastConfirmedAt: at, expiresAt },
    })
    out.revived += r.count
  }
  for (let i = 0; i < dead.length; i += 1000) {
    const r = await prisma.exclusiveJobPosting.updateMany({
      where: { url: { in: dead.slice(i, i + 1000) }, archivedAt: { not: null }, closeReason: { in: [...BOARD_REVIVE_REASONS] } },
      data: { closeReason: 'expired_checked' },
    })
    out.checkedClosed += r.count
  }
  captureServerEvent('system', 'board_revive_run', { ...out })
  return out
}
