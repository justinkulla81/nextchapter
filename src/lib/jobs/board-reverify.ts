import 'server-only'
import { prisma } from '@/lib/prisma'
import { captureServerEvent } from '@/lib/posthog/server'
import { USER_AGENT } from '@/lib/jobs/gov-feed-core'
import { archiveDeadPostings, closeOpeningsQuietly, stampVerified } from '@/lib/jobs/liveness-store'
import { PUBLIC_JOB_STATIC_SQL } from '@/lib/jobs/public-job-page-server'
import {
  BOARD_REVERIFY_AFTER_DAYS, BOARD_REVERIFY_BUDGET_MS, BOARD_REVERIFY_CONCURRENCY, BOARD_REVERIFY_ROWS, BOARD_REVERIFY_TIMEOUT_MS,
  BOARD_URL_PATTERNS, WORKDAY_PAGE, WORKDAY_SEARCH_CAP, boardShard, groupByBoard, judgeBoard, listedKeys, type BoardRef,
} from '@/lib/jobs/board-reverify-rules'

export interface BoardReverifyResult {
  shard: number
  rows: number
  boards: number
  boardsListed: number
  boardsFailed: number
  confirmed: number
  archived: number
  heldBack: number
  timedOut: boolean
}

async function call(url: string, deadline: number, init: RequestInit = {}): Promise<unknown | null> {
  // No request outlives the run's deadline, so the writes after it always have their time.
  const wait = Math.min(BOARD_REVERIFY_TIMEOUT_MS, deadline - Date.now())
  if (wait <= 0) return null
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), wait)
  try {
    const res = await fetch(url, { ...init, signal: controller.signal, headers: { 'User-Agent': USER_AGENT, Accept: 'application/json', ...(init.headers ?? {}) } })
    if (!res.ok) return null
    return await res.json()
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

/** Every id a board lists, and whether the list is the whole board. Null when the board did not answer. */
export async function listBoard(board: BoardRef, deadline: number): Promise<{ keys: Set<string>; complete: boolean } | null> {
  const keys = new Set<string>()
  if (board.system === 'workday') {
    let total = Infinity
    for (let offset = 0; offset < total && offset < WORKDAY_SEARCH_CAP; offset += WORKDAY_PAGE) {
      if (Date.now() > deadline) return offset === 0 ? null : { keys, complete: false }
      const body = (await call(board.api, deadline, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ appliedFacets: {}, limit: WORKDAY_PAGE, offset, searchText: '' }),
      })) as { total?: number; jobPostings?: unknown[] } | null
      if (!body) return offset === 0 ? null : { keys, complete: false }
      // Workday gives the total on the first page only; later pages answer 0.
      if (offset === 0) total = body.total ?? 0
      const page = listedKeys('workday', body)
      page.forEach((k) => keys.add(k))
      if ((body.jobPostings ?? []).length < WORKDAY_PAGE) break
    }
    return { keys, complete: total < WORKDAY_SEARCH_CAP && keys.size >= Math.min(total, WORKDAY_SEARCH_CAP) * 0.98 }
  }
  if (board.system === 'smartrecruiters') {
    let total = Infinity
    for (let offset = 0; offset < total; offset += 100) {
      if (Date.now() > deadline) return offset === 0 ? null : { keys, complete: false }
      const body = (await call(`${board.api}?limit=100&offset=${offset}`, deadline)) as { totalFound?: number; content?: unknown[] } | null
      if (!body) return offset === 0 ? null : { keys, complete: false }
      total = body.totalFound ?? 0
      listedKeys('smartrecruiters', body).forEach((k) => keys.add(k))
      if ((body.content ?? []).length < 100) break
    }
    return { keys, complete: true }
  }
  const body = await call(board.api, deadline)
  if (body == null) return null
  listedKeys(board.system, body).forEach((k) => keys.add(k))
  return { keys, complete: true }
}

/**
 * Hourly. Employer-listed jobs on Greenhouse, Lever, Ashby, SmartRecruiters and Workday that were last confirmed open
 * BOARD_REVERIFY_AFTER_DAYS or more ago: reads one sixteenth of them (sharded by board, so a board is listed once in 16 hours), lists
 * each board once, stamps every job the board still lists as confirmed now, and archives the ones a complete list no longer holds.
 *
 * Reads only id and url (~150 bytes a row, at most BOARD_REVERIFY_ROWS a run: ~1.2 MB, ~30 MB a day). Polite: an identified user agent,
 * at most BOARD_REVERIFY_CONCURRENCY boards at once and one request at a time to a board.
 */
export async function runBoardReverify(now = new Date(), opts: { dryRun?: boolean; shard?: number } = {}): Promise<BoardReverifyResult> {
  // The budget counts from the start of the run (the read below included), so read + listing + writes stay under the route's 300 s.
  const deadline = Date.now() + BOARD_REVERIFY_BUDGET_MS
  const shard = opts.shard ?? boardShard(now)
  const out: BoardReverifyResult = { shard, rows: 0, boards: 0, boardsListed: 0, boardsFailed: 0, confirmed: 0, archived: 0, heldBack: 0, timedOut: false }
  const rows = await prisma.$queryRaw<{ id: string; url: string }[]>`
    SELECT id, url FROM "ExclusiveJobPosting"
    WHERE ${PUBLIC_JOB_STATIC_SQL}
      AND source = 'ats_feed'
      AND url LIKE ANY (${BOARD_URL_PATTERNS}::text[])
      AND (hashtext(split_part(url, '/', 3) || '/' || split_part(url, '/', 4)) & 15) = ${shard}::int
      AND ("lastVerifiedAt" IS NULL OR "lastVerifiedAt" <= now() - make_interval(days => ${BOARD_REVERIFY_AFTER_DAYS}::int))
    ORDER BY "lastVerifiedAt" ASC NULLS FIRST
    LIMIT ${BOARD_REVERIFY_ROWS}`
  out.rows = rows.length
  const groups = groupByBoard(rows)
  out.boards = groups.length
  if (groups.length === 0) return out

  const live: { url: string; at: Date }[] = []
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
      const at = new Date()
      verdict.live.forEach((url) => live.push({ url, at }))
      if (verdict.archive) dead.push(...verdict.missing)
      else out.heldBack += verdict.missing.length
    }
  }))

  if (opts.dryRun) {
    out.confirmed = live.length
    out.archived = dead.length
    return out
  }
  if (live.length) out.confirmed = await stampVerified(live)
  if (dead.length) {
    out.archived = await archiveDeadPostings({ urls: dead }, new Date())
    await closeOpeningsQuietly(dead)
  }
  captureServerEvent('system', 'board_reverify_run', { ...out })
  return out
}
