/**
 * Which opportunity the evaluator reads next, and how a run spends its daily allowance. Pure (no database, no network).
 *
 * The first scheduled run (2026-12-23) spent the day on CRM "Possible re-bid" deals whose link is a usaspending.gov award page
 * (a script-only page with no text) and a state tax-credit page that answers 403, while open board bids and federal notices waited.
 */

/** A page that could not be read waits this long before the evaluator tries it again. */
export const UNREAD_RETRY_DAYS = 14

interface Queued {
  sourceKind: 'FEDERAL' | 'BOARD_BID' | 'CRM_GRANT'
  title: string
  url: string
  dueAt: Date | null
}

/** Why a CRM grant deal is not something to read as a bid, or null. Cheap signals only: the link and the title. */
export function notABid(c: Pick<Queued, 'sourceKind' | 'title' | 'url'>): string | null {
  if (c.sourceKind !== 'CRM_GRANT') return null
  let host = ''
  try { host = new URL(c.url).hostname.toLowerCase() } catch { return 'no readable link' }
  // A past award's page: nothing to bid on there, and the site is a script app that returns no text.
  if (host === 'usaspending.gov' || host.endsWith('.usaspending.gov')) return 'a past award page (usaspending.gov)'
  if (/\btax credits?\b/i.test(c.title)) return 'a tax credit, not a bid or grant'
  return null
}

/** Real solicitations first (board bids, federal notices), then CRM grant deals, then CRM re-bid guesses. */
export function candidateRank(c: Pick<Queued, 'sourceKind' | 'title'>): number {
  if (c.sourceKind !== 'CRM_GRANT') return 0
  return /^possible re-?bid\b/i.test(c.title.trim()) ? 2 : 1
}

/** Drops what is not a bid, then orders by rank and soonest deadline. */
export function orderCandidates<T extends Queued>(cands: T[]): T[] {
  return cands
    .filter((c) => !notABid(c))
    .sort((a, b) => candidateRank(a) - candidateRank(b) || (a.dueAt?.getTime() ?? Infinity) - (b.dueAt?.getTime() ?? Infinity))
}

export interface RunLimits {
  /** Documents read and scored this run (one model call each). Unreadable pages and errors do not count. */
  budget: number
  /** Most opportunities tried in one run, readable or not (one page fetch each). */
  maxAttempts: number
  /** Stop after this many errors: an error is usually the same for every item (the model API refusing the request). */
  maxFailures: number
  /** Stop starting new items after this many milliseconds. */
  maxMs: number
}

export interface RunTally {
  evaluated: number
  unread: number
  failed: number
  attempted: number
  verdicts: Record<string, number>
}

/** Work through the queue in order until the read budget, the attempt cap, the error cap or the time runs out. */
export async function runQueue<T>(
  queue: T[],
  limits: RunLimits,
  evaluateOne: (c: T) => Promise<{ verdict: string }>,
  onError: (c: T, e: unknown) => void = () => {},
  clock: () => number = Date.now,
): Promise<RunTally> {
  const t: RunTally = { evaluated: 0, unread: 0, failed: 0, attempted: 0, verdicts: {} }
  const started = clock()
  for (const c of queue) {
    if (t.evaluated >= limits.budget || t.attempted >= limits.maxAttempts || t.failed >= limits.maxFailures) break
    if (clock() - started > limits.maxMs) break
    t.attempted++
    try {
      const r = await evaluateOne(c)
      t.verdicts[r.verdict] = (t.verdicts[r.verdict] ?? 0) + 1
      if (r.verdict === 'UNREAD') t.unread++
      else t.evaluated++
    } catch (e) {
      t.failed++
      onError(c, e)
    }
  }
  return t
}
