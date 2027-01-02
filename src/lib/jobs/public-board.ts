import 'server-only'
import { unstable_cache } from 'next/cache'
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { withStatementTimeout } from '@/lib/db/statement-timeout'
import { classifyLocation } from '@/lib/jobs/us-location'
import { getConfirmedGhostIds } from '@/lib/jobs/job-dismiss-server'
import { isPublicJob, isStaleVerified } from '@/lib/jobs/public-job-page'
import { PUBLIC_JOB_LIST_SELECT, withDescriptionStubs } from '@/lib/jobs/public-job-page-server'
import { codePatterns, typedPlace } from '@/lib/jobs/location-search'
import { parseScope } from '@/lib/leads/alert-scope'
import { industryRawValues } from '@/lib/seo/topics'
import { openToRelocatorIds, tagsForPostings } from '@/lib/workforce/relocation-network-server'
import { primaryTag, tagLabel, tagWhy, type JobTagRow } from '@/lib/workforce/relocation-network'

// The homepage job board: an anonymous, unpersonalized search over the same live
// board members see. No fit score, no ranking by who you are — newest first, then
// the words you typed. Personalization needs an account (see the /jobs page).
//
// Reads the narrow BoardLightRow copy (see board-light-rows.ts), then checks the
// handful of rows it returns against ExclusiveJobPosting for the two things the
// copy doesn't carry: disclosure (CONFIDENTIAL listings never show on a public
// page) and the posting URL.

export const PUBLIC_BOARD_PAGE_SIZE = 12
const MAX_WORDS = 5
const OVERFETCH = PUBLIC_BOARD_PAGE_SIZE * 5
/** Longest one board read may run in the database (a state-wide search takes about 4 s on a cold cache). */
const BOARD_STATEMENT_MS = 10_000
/**
 * The match count stops here. An exact count of a broad search (a whole state, or the bare page) is a scan of the board's copy that ran
 * 28 to 79 s (2026-11); reading at most COUNT_CAP + 1 ids in the page's own order stops as soon as it has them, and above the cap the
 * page says "More than 1,000". At or under the cap the count is exact, as before.
 */
export const COUNT_CAP = 1_000

export interface PublicBoardJob {
  id: string
  title: string
  company: string
  location: string | null
  postedAt: string | null
  salaryMin: number | null
  salaryMax: number | null
  url: string
  /** Our public page for the job (/jobs/[id]) when it has one (public-job-page.ts), else null. */
  pagePath: string | null
  /** Its relocation line ("Open to relocators", "Relocation assistance mentioned"), when it has one (relocation-network.ts). */
  relocation?: { label: string; why: string } | null
}

export interface PublicBoardResult {
  total: number
  /** True when more than COUNT_CAP jobs match: `total` is then COUNT_CAP and the page says "More than 1,000". */
  totalCapped?: boolean
  jobs: PublicBoardJob[]
  /** Mobile app paging: the `offset` for the next page, or null when the board has no more rows for this search. */
  nextOffset?: number | null
}

export interface PublicBoardQuery {
  q: string
  loc: string
  remote: boolean
  /** Only jobs posted (or first listed) after this. Used by the saved-search alert emails. */
  since?: Date
  /** Mobile app: only jobs whose listed pay reaches this yearly figure (top or bottom of the range). */
  minPay?: number
  /** Mobile app: rows to skip, for paging. */
  offset?: number
  /** Only these ncrawl seniority levels (BoardLightRow.level), e.g. ['DIRECTOR']. Off by default. */
  levels?: string[]
  /** The caller only wants the jobs, not the match count (the saved-search alerts): skips the count query and returns total 0. */
  skipTotal?: boolean
  /** "Open to relocators": only jobs tagged so, or whose employer pledged (relocation-network.ts). Off by default. */
  relocators?: boolean
}

export function cleanPublicQuery(raw: { q?: string | null; loc?: string | null; remote?: string | null; reloc?: string | null }): PublicBoardQuery {
  const clean = (v: string | null | undefined) => (v ?? '').replace(/\s+/g, ' ').trim().slice(0, 100)
  let loc = clean(raw.loc)
  let remote = raw.remote === '1' || raw.remote === 'true'
  if (/^remote$/i.test(loc)) {
    loc = ''
    remote = true
  }
  return { q: clean(raw.q), loc, remote, ...(raw.reloc === '1' ? { relocators: true } : {}) }
}

const contains = (v: string) => `%${likeLiteral(v)}%`
/** A typed %, _ or backslash is matched as itself, not as a wildcard. */
const likeLiteral = (v: string) => v.replace(/[\\%_]/g, '\\$&')

// Title and employer as one text, exactly as BoardLightRow_live_search_trgm_idx holds them (prisma/manual/2026-12-28-board-light-row-search-idx.sql).
// How common a word is in it comes from BoardLightRow_search_text_stats (2027-01-02-board-search-text-stats.sql), written the same way.
const TEXT = Prisma.sql`(title || ' ' || "companyName")`

const LETTER_OR_DIGIT = /[\p{L}\p{N}]/u
/** Two letters at most in a row and nothing before them ("HR", "GA", "C++"): text the index has no entry for, because its entries are three characters. */
export const isShortTerm = (v: string) => LETTER_OR_DIGIT.test(v[0] ?? '') && !/[\p{L}\p{N}]{3}/u.test(v)

/**
 * The text holds what was typed. A short term matches as a whole word: as part of a word it matched "Christopher" for HR and "Michigan"
 * for GA, and it read every live row (~800,000), 12 to 20 s a search (2026-12-31). %> looks the word up in the same index; it needs
 * `wholeWords` on the read. It ignores punctuation, so "C++" is also looked for as typed.
 */
function hasText(column: Prisma.Sql, value: string): Prisma.Sql {
  if (!isShortTerm(value)) return Prisma.sql`${column} ILIKE ${contains(value)}`
  const word = Prisma.sql`${column} OPERATOR(extensions.%>) ${value}`
  return /^[\p{L}\p{N}]+$/u.test(value) ? word : Prisma.sql`(${word} AND strpos(lower(${column}), ${value.toLowerCase()}) > 0)`
}

/**
 * A condition that only settles what the one before it found. Both describe the same place, but the planner multiplies their odds as if
 * they were unrelated: it expected 88 jobs in Georgia where there are 23,000, so it fetched and sorted them all (2.7 s) instead of
 * reading the newest until the page was full (0.1 s, 2027-01-02). It does not look inside a CASE.
 */
const settles = (condition: Prisma.Sql) => Prisma.sql`CASE WHEN ${condition} THEN true ELSE false END`

/**
 * The job is in the place typed, whichever way the state is written (location-search.ts). The first condition is the one the index can
 * answer; the second settles it. "Washington" is also typed for the capital, so the name alone still finds every Washington.
 */
function inPlace(typed: string): Prisma.Sql[] {
  const place = typedPlace(typed)
  if (!place || (place.city && isShortTerm(place.city))) return [hasText(Prisma.sql`location`, typed)]
  if (place.city) return [Prisma.sql`location ILIKE ${contains(place.city)}`, settles(Prisma.sql`location ~* ${place.pattern} OR location ILIKE ${contains(typed)}`)]
  const [capitals, afterComma] = codePatterns(place.code)
  const nameLike = contains(place.code === 'DC' ? 'Washington, D.C' : place.name)
  const byName = place.code === 'WA' && /washington/i.test(typed) ? Prisma.sql`location ILIKE ${nameLike}` : Prisma.sql`location ~* ${place.pattern}`
  return [
    Prisma.sql`(location OPERATOR(extensions.%>) ${place.code} OR location ILIKE ${nameLike}${place.code === 'DC' ? Prisma.sql` OR location ILIKE ${contains(place.name)}` : Prisma.empty})`,
    settles(Prisma.sql`location ~ ${capitals} OR location ~* ${afterComma} OR ${byName}`),
  ]
}

/**
 * What the visitor asked for, one condition each; empty for the bare board. A word has no space in it, so finding it in TEXT is the same as
 * finding it in the title or the employer, and one index answers all the words and the place together.
 */
function searchConditions(query: PublicBoardQuery, industryIds?: string[], relocatorIds?: string[]): Prisma.Sql[] {
  const and: Prisma.Sql[] = []
  if (query.relocators) and.push(Prisma.sql`id = ANY(${relocatorIds ?? []}::text[])`)
  // A job-page alert ("company:Acme", "title:...", "industry:...", see leads/alert-scope.ts) matches one field, not every word in two.
  // The TEXT test beside a one-field test changes nothing in the result; it lets the index find the rows.
  const scope = parseScope(query.q)
  if (scope?.kind === 'company') and.push(hasText(TEXT, scope.value), Prisma.sql`"companyName" ILIKE ${likeLiteral(scope.value)}`)
  else if (scope?.kind === 'title') and.push(hasText(TEXT, scope.value), Prisma.sql`title ILIKE ${contains(scope.value)}`)
  else if (scope?.kind === 'industry') and.push(Prisma.sql`id = ANY(${industryIds ?? []}::text[])`)
  else if (scope?.kind === 'function') and.push(Prisma.sql`"targetFunction" ILIKE ${likeLiteral(scope.value)}`)
  // "Director - Finance": a lone dash or & is not a word to look for.
  for (const word of scope ? [] : query.q.split(' ').filter((w) => LETTER_OR_DIGIT.test(w)).slice(0, MAX_WORDS)) and.push(hasText(TEXT, word))
  if (query.loc) and.push(...inPlace(query.loc))
  if (query.remote) and.push(Prisma.sql`("targetRemotePolicy" = 'remote' OR location ILIKE '%remote%')`)
  if (query.minPay) and.push(Prisma.sql`("salaryMin" >= ${query.minPay} OR "salaryMax" >= ${query.minPay})`)
  if (query.levels?.length) and.push(Prisma.sql`level = ANY(${query.levels}::text[])`)
  if (query.since) {
    const since = new Date(query.since).toISOString()
    and.push(Prisma.sql`("postedAt" > ${since}::timestamp OR ("postedAt" IS NULL AND "createdAt" > ${since}::timestamp))`)
  }
  return and
}

// status and distribution are written in, not passed as values: the live-only indexes serve a statement only when it says so itself.
// Internships have their own board (/jobs/internships), not this one; the copy has no type column, so they are dropped by title.
const liveRows = (conditions: Prisma.Sql[]) => Prisma.sql`
  FROM "BoardLightRow"
  WHERE status = 'approved' AND "archivedAt" IS NULL AND "institutionScopeId" IS NULL AND distribution = 'OPEN'
    AND ("expiresAt" IS NULL OR "expiresAt" > ${new Date().toISOString()}::timestamp)
    AND NOT (title ILIKE '%internship%' OR title ILIKE 'intern %' OR title ILIKE '% intern %' OR title ILIKE '% intern')
    ${conditions.length ? Prisma.sql`AND ${Prisma.join(conditions, ' AND ')}` : Prisma.empty}`
const ROW_COLUMNS = Prisma.sql`id, title, "companyName", location, "postedAt", "createdAt", "salaryMin", "salaryMax"`
const NEWEST_FIRST = Prisma.sql`"postedAt" DESC NULLS LAST, "createdAt" DESC`

// Industry sits on the posting, not on the board copy: resolve the posting ids first (newest 2,000 is plenty for one day's alert).
async function industryPostingIds(bucket: string): Promise<string[]> {
  const rows = await prisma.exclusiveJobPosting.findMany({
    where: { industry: { in: industryRawValues(bucket) } },
    orderBy: { createdAt: 'desc' },
    take: 2000,
    select: { id: true },
  })
  return rows.map((r) => r.id)
}

/** Postgres cancelled the read at its time limit (57014). */
const timedOut = (e: unknown) => /57014|statement timeout/i.test(e instanceof Error ? e.message : String(e))

/**
 * One search. A read that passes its time limit is run once more: what it had read so far is now in the database's memory, so the second
 * try is quick. About 14 visitors a day saw "Search is unavailable right now" on a first, uncached read (2026-12-30).
 */
export async function searchPublicBoard(query: PublicBoardQuery): Promise<PublicBoardResult> {
  try {
    return await runBoardSearch(query)
  } catch (error) {
    if (!timedOut(error)) throw error
    return runBoardSearch(query)
  }
}

async function runBoardSearch(query: PublicBoardQuery): Promise<PublicBoardResult> {
  const scope = parseScope(query.q)
  const conditions = searchConditions(
    query,
    scope?.kind === 'industry' ? await industryPostingIds(scope.value) : undefined,
    query.relocators ? await openToRelocatorIds().catch(() => []) : undefined,
  )
  const offset = query.offset ?? 0
  // Each read gets BOARD_STATEMENT_MS in the database, not the two-minute default: one that cannot finish should free its connection.
  const orderedPage = () =>
    withStatementTimeout(
      // OVERFETCH is headroom: non-US and confidential rows are dropped below.
      prisma.$queryRaw<BoardRow[]>`SELECT ${ROW_COLUMNS} ${liveRows(conditions)} ORDER BY ${NEWEST_FIRST} LIMIT ${OVERFETCH} OFFSET ${offset}`,
      BOARD_STATEMENT_MS,
      { customPlan: true, wholeWords: true },
    )
  // The saved-search alerts skip the count and read the page as before.
  if (query.skipTotal) return finishSearch(query, 0, await orderedPage())
  // No search terms at all: every live job matches (~690,000), so the count is over the cap. The newest page comes off the date index.
  if (!conditions.length) return finishSearch(query, COUNT_CAP + 1, await orderedPage())
  // One read finds the matches, stopping one past the cap, counts them, and when that is all of them cuts the page from them. It used to
  // be three: a count (which Prisma sorted by id, so it gathered every match first), the same search again for the ids, and the page's
  // rows (~19,000 searches a day, the top statement on the board by database time, 2026-12-28). Plain index scans are off so the LIMIT
  // does not tempt the planner to walk an ordered index testing each row's words.
  const found = await withStatementTimeout(
    prisma.$queryRaw<({ matches: number } & (BoardRow | { id: null }))[]>`
      WITH m AS MATERIALIZED (SELECT ${ROW_COLUMNS} ${liveRows(conditions)} LIMIT ${COUNT_CAP + 1})
      SELECT c.matches, p.* FROM (SELECT count(*)::int AS matches FROM m) c
      LEFT JOIN (SELECT * FROM m ORDER BY ${NEWEST_FIRST} LIMIT ${OVERFETCH} OFFSET ${offset}) p ON c.matches <= ${COUNT_CAP}
      ORDER BY p."postedAt" DESC NULLS LAST, p."createdAt" DESC`,
    BOARD_STATEMENT_MS,
    { noIndexScan: true, customPlan: true, wholeWords: true },
  )
  const matches = found[0]?.matches ?? 0
  // Over the cap the words are common and the date-ordered walk finds a page in a few hundred rows.
  if (matches > COUNT_CAP) return finishSearch(query, matches, await orderedPage())
  return finishSearch(query, matches, found.filter((r): r is { matches: number } & BoardRow => r.id !== null))
}

type BoardRow = { id: string; title: string; companyName: string; location: string | null; postedAt: Date | null; createdAt: Date; salaryMin: number | null; salaryMax: number | null }

async function finishSearch(query: PublicBoardQuery, countedMatches: number, rows: BoardRow[]): Promise<PublicBoardResult> {
  const capped = countedMatches > COUNT_CAP
  const total = Math.min(countedMatches, COUNT_CAP)
  if (rows.length === 0) return { total, ...(capped ? { totalCapped: true } : {}), jobs: [], nextOffset: null }

  // The member board drops jobs confidently outside the US (board-shortlist keepRelevant);
  // do the same here. The count can't be filtered in SQL, so it is scaled by the US share
  // of the rows fetched and rounded, and the page says "about".
  const usRows = rows.filter((r) => classifyLocation(r.location) !== 'non_us')

  const [wide, ghosts] = await Promise.all([
    // The board never shows the posting text: read only the first characters isPublicJob checks (a full row is ~5 KB).
    prisma.exclusiveJobPosting
      .findMany({
        where: { id: { in: usRows.map((r) => r.id) }, disclosure: 'OPEN' },
        select: PUBLIC_JOB_LIST_SELECT,
      })
      .then(withDescriptionStubs),
    getConfirmedGhostIds(),
  ])
  const nowMs = Date.now()
  // A job the crawl has not confirmed open within PUBLIC_JOB_VERIFIED_DAYS is dropped: its own page 404s, and the board copy
  // (BoardLightRow) carries no verification date to filter on in SQL. The count is scaled by the share kept, like the US share.
  const stale = new Set(wide.filter((w) => isStaleVerified(w.lastVerifiedAt, nowMs)).map((w) => w.id))
  const freshUsRows = usRows.filter((r) => !stale.has(r.id))
  // Over the cap the figure is the cap itself; below it the exact count is scaled by the share kept, as before.
  const approxTotal = capped ? COUNT_CAP : roundCount(Math.round(total * (freshUsRows.length / rows.length)))
  const urlById = new Map(wide.map((w) => [w.id, w.url]))
  const publicIds = new Set(wide.filter((w) => isPublicJob(w, nowMs, ghosts.has(w.id))).map((w) => w.id))

  const jobs: PublicBoardJob[] = []
  for (const r of freshUsRows) {
    const url = urlById.get(r.id)
    if (!url) continue
    jobs.push({
      id: r.id,
      title: r.title,
      company: r.companyName,
      location: r.location,
      postedAt: (r.postedAt ?? r.createdAt).toISOString(),
      salaryMin: r.salaryMin,
      salaryMax: r.salaryMax,
      url,
      pagePath: publicIds.has(r.id) ? `/jobs/${r.id}` : null,
    })
    if (jobs.length === PUBLIC_BOARD_PAGE_SIZE) break
  }
  await addRelocationLines(jobs)
  const full = jobs.length === PUBLIC_BOARD_PAGE_SIZE
  const last = jobs[jobs.length - 1]
  const consumed = full && last ? rows.findIndex((r) => r.id === last.id) + 1 : rows.length
  const nextOffset = full || rows.length === OVERFETCH ? (query.offset ?? 0) + consumed : null
  return { total: approxTotal, ...(capped ? { totalCapped: true } : {}), jobs, nextOffset }
}

// One primary-key read of the page's ≤12 tags, and the held "open to relocators" id list for pledged employers. Fails soft.
async function addRelocationLines(jobs: PublicBoardJob[]) {
  if (!jobs.length) return
  const [tags, open] = await Promise.all([tagsForPostings(jobs.map((j) => j.id)).catch(() => new Map<string, JobTagRow[]>()), openToRelocatorIds().catch(() => [] as string[])])
  const openSet = new Set(open)
  for (const j of jobs) {
    const t = primaryTag(tags.get(j.id) ?? [])
    if (t) j.relocation = { label: tagLabel(t), why: tagWhy(t) }
    else if (openSet.has(j.id)) j.relocation = { label: 'Employer considers relocators', why: 'The employer told its workforce organization it considers relocators: people moving to the area.' }
  }
}

function roundCount(n: number): number {
  if (n < 100) return n
  const step = n < 1000 ? 10 : n < 10000 ? 100 : 1000
  return Math.round(n / step) * step
}

// The count and the newest-first read scan the whole board with title filters; run once per query every five minutes and shared by every
// visitor and crawler, instead of on each request (the bare /jobs page took 14 to 39 seconds under crawl, 2026-10-26).
const cachedSearch = unstable_cache((q: string) => searchPublicBoard(JSON.parse(q) as PublicBoardQuery), ['public-board-search-v1'], { revalidate: 300 })

export function searchPublicBoardCached(query: PublicBoardQuery): Promise<PublicBoardResult> {
  return cachedSearch(JSON.stringify(query))
}
