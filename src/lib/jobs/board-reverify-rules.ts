// Board-level re-verification: the pure half (no database, no network), so the rules are tested on their own.
// The job is src/lib/jobs/board-reverify.ts.
//
// Why a board and not a job: one request to a company's public job list (Greenhouse, Lever, Ashby, SmartRecruiters) or a
// few pages of it (Workday) confirms every job the company still lists, where checking job by job costs a request each.
// The crawler re-sends jobs it has not re-read (its last_seen stays old), so ~100k employer-listed jobs sat 15-60 days
// unconfirmed and hidden (2026-12-19).

export type BoardSystem = 'greenhouse' | 'lever' | 'ashby' | 'smartrecruiters' | 'workday'

export interface BoardRef {
  system: BoardSystem
  /** One per company board: the same for every job of the board. */
  key: string
  /** The list request (Workday: the CXS jobs endpoint, POSTed page by page). */
  api: string
}

/** Jobs a run looks at, boards it lists at once, the time it may take, and Workday's page size and per-board page cap. */
export const BOARD_REVERIFY_ROWS = 8000
export const BOARD_REVERIFY_CONCURRENCY = 8
/**
 * From the start of the run to the last board request. Leaves ~100 s of the route's 300 s for the writes: at 240 s counted after the
 * read, good runs ended at 289-298 s and 2 of 7 were cut off (2026-12-19/20).
 */
export const BOARD_REVERIFY_BUDGET_MS = 200_000
export const BOARD_REVERIFY_TIMEOUT_MS = 20_000
export const WORKDAY_PAGE = 20
/** Workday's search stops at 2,000 results: a board that reports this many is never complete, so nothing is archived from it. */
export const WORKDAY_SEARCH_CAP = 2000
/** Jobs not confirmed for this long are looked at (the public board hides them after PUBLIC_JOB_VERIFIED_DAYS = 14). */
export const BOARD_REVERIFY_AFTER_DAYS = 11
/**
 * On one board, this many stale jobs missing and none of them listed: the board moved, was renamed or changed its ids, archive none.
 * A board that still lists some of them is the right board read the right way, and its missing jobs are closed: in the first dry run
 * (2026-12-19) Northwestern Mutual listed 82 jobs and 36 of our 38 stale ones were gone, re-sent by the crawler after they closed.
 */
export const BOARD_BREAKER_MIN = 5

/** The SQL LIKE patterns for the systems read here (the WHERE of the run's read). */
export const BOARD_URL_PATTERNS = ['%.greenhouse.io/%', '%jobs.lever.co/%', '%jobs.eu.lever.co/%', '%jobs.ashbyhq.com/%', '%jobs.smartrecruiters.com/%', '%.myworkdayjobs.com/%']

function parts(url: string): { host: string; path: string[]; search: URLSearchParams } | null {
  try {
    const u = new URL(url)
    return { host: u.hostname.toLowerCase(), path: u.pathname.split('/').filter(Boolean), search: u.searchParams }
  } catch {
    return null
  }
}

const WORKDAY_LOCALE = /^[a-z]{2}-[A-Z]{2}$/

/** The board a job's link belongs to, or null for a system not read here. */
export function boardOf(url: string): BoardRef | null {
  const p = parts(url)
  if (!p) return null
  const { host, path } = p
  if (/(^|\.)greenhouse\.io$/.test(host) && path.length >= 3 && path[1] === 'jobs') {
    const eu = host.includes('.eu.')
    const token = path[0].toLowerCase()
    if (token === 'embed') return null
    return { system: 'greenhouse', key: `greenhouse:${eu ? 'eu:' : ''}${token}`, api: `https://boards-api.${eu ? 'eu.' : ''}greenhouse.io/v1/boards/${token}/jobs` }
  }
  if ((host === 'jobs.lever.co' || host === 'jobs.eu.lever.co') && path.length >= 2) {
    const eu = host === 'jobs.eu.lever.co'
    const slug = path[0].toLowerCase()
    return { system: 'lever', key: `lever:${eu ? 'eu:' : ''}${slug}`, api: `https://api.${eu ? 'eu.' : ''}lever.co/v0/postings/${slug}?mode=json` }
  }
  if (host === 'jobs.ashbyhq.com' && path.length >= 2) {
    return { system: 'ashby', key: `ashby:${path[0].toLowerCase()}`, api: `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(path[0])}` }
  }
  if (host === 'jobs.smartrecruiters.com' && path.length >= 2) {
    return { system: 'smartrecruiters', key: `smartrecruiters:${path[0].toLowerCase()}`, api: `https://api.smartrecruiters.com/v1/companies/${encodeURIComponent(path[0])}/postings` }
  }
  if (host.endsWith('.myworkdayjobs.com')) {
    const rest = WORKDAY_LOCALE.test(path[0] ?? '') ? path.slice(1) : path
    if (rest.length < 3 || rest[1] !== 'job') return null
    const tenant = host.split('.')[0]
    return { system: 'workday', key: `workday:${host}/${rest[0]}`, api: `https://${host}/wday/cxs/${tenant}/${rest[0]}/jobs` }
  }
  return null
}

/** The job's id on its board, the same whether read from our stored link or from the board's list; null when there is none. */
export function jobKeyOf(system: BoardSystem, url: string): string | null {
  const p = parts(url)
  if (!p) return null
  const { path, search } = p
  switch (system) {
    case 'greenhouse':
      return search.get('gh_jid') ?? (/^\d+$/.test(path[2] ?? '') ? path[2] : null)
    case 'lever':
    case 'ashby':
      return path[1] ? path[1].toLowerCase() : null
    case 'smartrecruiters':
      return path[1]?.match(/^(\d+)/)?.[1] ?? null
    case 'workday':
      return workdayKey(path[path.length - 1] ?? '')
  }
}

/** A Workday job's requisition, the text after the last "_" of its last path segment ("Data-Scientist_R2128453" -> "r2128453"). */
export function workdayKey(segment: string): string | null {
  const i = segment.lastIndexOf('_')
  return i >= 0 && i < segment.length - 1 ? segment.slice(i + 1).toLowerCase() : null
}

/** The ids one board's list answer holds. */
export function listedKeys(system: BoardSystem, body: unknown): string[] {
  const b = body as Record<string, unknown> | unknown[] | null
  if (!b) return []
  switch (system) {
    case 'greenhouse':
      return ((b as { jobs?: { id?: number | string }[] }).jobs ?? []).flatMap((j) => (j.id != null ? [String(j.id)] : []))
    case 'lever':
      return (Array.isArray(b) ? (b as { id?: string }[]) : []).flatMap((j) => (j.id ? [j.id.toLowerCase()] : []))
    case 'ashby':
      return ((b as { jobs?: { id?: string }[] }).jobs ?? []).flatMap((j) => (j.id ? [j.id.toLowerCase()] : []))
    case 'smartrecruiters':
      return ((b as { content?: { id?: string | number }[] }).content ?? []).flatMap((j) => (j.id != null ? [String(j.id)] : []))
    case 'workday':
      return ((b as { jobPostings?: { externalPath?: string }[] }).jobPostings ?? []).flatMap((j) => {
        const k = workdayKey((j.externalPath ?? '').split('/').pop() ?? '')
        return k ? [k] : []
      })
  }
}

export interface BoardVerdict {
  live: string[]
  missing: string[]
  /** Missing jobs are archived only from a complete list, and not when so many are missing that the board itself looks moved. */
  archive: boolean
}

/** Which of a board's stale jobs its list confirms, and whether the rest may be archived. `rows` are [url, key] pairs. */
export function judgeBoard(rows: { url: string; key: string }[], listed: Set<string>, complete: boolean): BoardVerdict {
  const live: string[] = []
  const missing: string[] = []
  for (const r of rows) (listed.has(r.key) ? live : missing).push(r.url)
  const looksMoved = listed.size === 0 || (live.length === 0 && missing.length >= BOARD_BREAKER_MIN)
  return { live, missing, archive: complete && !looksMoved && missing.length > 0 }
}

/** Boards ordered by how many stale jobs they hold, most first, so a short run clears the most jobs. */
export function groupByBoard(rows: { id: string; url: string }[]): { board: BoardRef; rows: { id: string; url: string; key: string }[] }[] {
  const byKey = new Map<string, { board: BoardRef; rows: { id: string; url: string; key: string }[] }>()
  for (const r of rows) {
    const board = boardOf(r.url)
    if (!board) continue
    const key = jobKeyOf(board.system, r.url)
    if (!key) continue
    const g = byKey.get(board.key)
    if (g) g.rows.push({ ...r, key })
    else byKey.set(board.key, { board, rows: [{ ...r, key }] })
  }
  return [...byKey.values()].sort((a, b) => b.rows.length - a.rows.length)
}

/** Boards are sharded by host and first path segment, so each board is listed once every 16 hours, not once per shard of its jobs. */
export function boardShard(now: Date): number {
  return Math.floor(now.getTime() / 3_600_000) % 16
}
