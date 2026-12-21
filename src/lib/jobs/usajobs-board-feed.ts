import 'server-only'
import { prisma } from '@/lib/prisma'
import { linkPostingsToCompanies } from '@/lib/companies/posting-company'
import { boardRow, THIRTY_DAYS_MS } from '@/lib/jobs/gov-feed-core'
import { regionPlace } from '@/lib/jobs/regional-employer-boards'
import { fetchOpenJoas, fetchRecentJoas, fetchSearchJoas, joaToKept, searchCredentials, type HistoricJoa } from '@/lib/jobs/usajobs-board-core'

// Federal jobs on the job board, from USAJOBS (see usajobs-board-core): the Search API when its key is set, otherwise the
// keyless Historic JOA API read by closing date (the announcements still open; if that query returns nothing, the ones
// opened in the last 45 days, as before). All of it is read from data.usajobs.gov, not our database. A run keeps the
// announcements open to the public and still accepting applications that pass the board's import screen (or, in the
// Louisville region, the regional screen), and adds the ones the board does not hold yet. A row expires on its closing date (at most 60 days out), so the board's own
// expiry job retires closed announcements; nothing here archives.
//
// Database reads per run: one range read of this feed's rows by url prefix (id and url only, unique url index) and the
// company links for new jobs. Writes: the new rows, once a week.

const URL_PREFIX = 'https://www.usajobs.gov/job/'
const WINDOW_DAYS = 45
const TIME_BUDGET_MS = 150_000
const OPEN_DAYS = 120
// New rows a run adds at most (region rows first), so the board grows by a bounded step a week.
const MAX_NEW_PER_RUN = 1500
const SRC = { addedBy: 'usajobs_feed', sourceName: 'USAJOBS' }

export interface UsajobsBoardResult {
  source: 'search' | 'historic-open' | 'historic-recent'
  announcements: number
  complete: boolean
  kept: number
  alreadyOnBoard: number
  created: number
  skipped: Record<string, number>
}

export async function runUsajobsBoardFeed(): Promise<UsajobsBoardResult> {
  const now = new Date()
  const deadline = Date.now() + TIME_BUDGET_MS
  const creds = searchCredentials()
  let source: UsajobsBoardResult['source']
  let items: { joa: HistoricJoa; text?: string }[]
  let complete: boolean
  if (creds) {
    const r = await fetchSearchJoas(creds, deadline)
    source = 'search'; items = r.items; complete = r.complete
  } else {
    let r = await fetchOpenJoas(OPEN_DAYS, deadline)
    source = 'historic-open'
    if (r.joas.length === 0) { r = await fetchRecentJoas(WINDOW_DAYS, deadline); source = 'historic-recent' }
    items = r.joas.map((joa) => ({ joa })); complete = r.complete
  }
  const skipped: Record<string, number> = {}
  const keptRows: { row: ReturnType<typeof boardRow>; employer: string }[] = []
  for (const { joa: j, text } of items) {
    const v = joaToKept(j, now, text)
    if (!v.keep) { skipped[v.reason] = (skipped[v.reason] ?? 0) + 1; continue }
    const closes = v.closesAt ?? new Date(now.getTime() + THIRTY_DAYS_MS)
    const expiresAt = new Date(Math.min(closes.getTime(), now.getTime() + 2 * THIRTY_DAYS_MS))
    keptRows.push({ row: boardRow(v.kept, SRC, now, expiresAt), employer: v.kept.posting.employer })
  }
  const existing = await prisma.exclusiveJobPosting.findMany({
    where: { url: { gte: URL_PREFIX, lt: URL_PREFIX + '￿', startsWith: URL_PREFIX } },
    select: { url: true },
  })
  const have = new Set(existing.map((e) => e.url))
  const fresh = keptRows
    .filter((k) => !have.has(k.row.url))
    .sort((a, b) => Number(regionPlace(b.row.location) !== null) - Number(regionPlace(a.row.location) !== null))
    .slice(0, MAX_NEW_PER_RUN)
  let created = 0
  if (fresh.length > 0) {
    const companyIds = await linkPostingsToCompanies(fresh.map((k) => k.employer))
    const result = await prisma.exclusiveJobPosting.createMany({
      skipDuplicates: true,
      data: fresh.map((k) => ({ ...k.row, companyId: companyIds.get(k.employer) ?? null })),
    })
    created = result.count
  }
  return { source, announcements: items.length, complete, kept: keptRows.length, alreadyOnBoard: keptRows.length - fresh.length, created, skipped }
}
