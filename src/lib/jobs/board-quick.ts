import 'server-only'
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { withStatementTimeout } from '@/lib/db/statement-timeout'
import { keepBoardRow, levelOnlyFilter, type BoardRankRow } from '@/lib/jobs/board-shortlist'
import { cityLabel } from '@/lib/jobs/added-cities'
import { STAGE_RUNGS } from '@/lib/jobs/career-stage'
import { LIGHT_SELECT } from '@/lib/jobs/board-light-rows'
import { loadJobSocsFor, memberBreadthVector, type BreadthCandidate, type JobOccupations } from '@/lib/jobs/search-breadth-server'
import { quickFunctionLabels, quickPlaces, wordPatterns } from '@/lib/jobs/board-quick-rules'
import { normalizeSearchText, type LocationQuery, type ParsedQuery, type RemoteFilter } from '@/lib/jobs/board-search'
import { SEGMENT_INDUSTRY_CODES, segmentMatcher } from '@/lib/segments/defs'

// The jobs a list can be ranked from without loading the board: a few narrow reads of BoardLightRow, limited to the member's field, level
// and place (or to what they searched for), at most 3,000 rows. Used by Find a job on a server that holds no board yet (first-board.ts).
// Measured on production, 2026-12-31: 0.1-0.6 s a read, 1.5 s for the occupations of 3,000 jobs, against 11-33 s to load every job.
//
// Data: up to 3,000 rows at ~256 B plus their occupations at ~118 B, about 1.1 MB a list. The board it replaces is ~34 MB of snapshots.

const LOCAL_ROWS = 1_500
const REMOTE_ROWS = 800
const NEWEST_ROWS = 1_200
const SEARCH_ROWS = 3_000
/** States and cities looked up at once. */
const MAX_PLACES = 6
const COMMON_WORD_ROWS = 1_500
/** A first list in the member's own field starts from recent jobs: the index holds the date, so older ones are never fetched (3.8 s without). */
const FIELD_DAYS = 21
/** One read's limit in the database. A read past it is left out; when none answers, the caller loads the board instead. */
const READ_TIMEOUT_MS = 6_000
/** The word-index read of a search. A very common word ("manager", 136k jobs) takes 7-9 s there, and the newest-first read beside it answers instead. */
const SEARCH_TIMEOUT_MS = 3_000
/** Fewer jobs than this from a read limited to the member's field, and the whole board is worth the wait. */
export const QUICK_MIN_JOBS = 10

export interface QuickNeeds {
  candidate: BreadthCandidate
  /** The board search, when one is entered. */
  search: { parsed: ParsedQuery; location: LocationQuery | null; remote: RemoteFilter | null } | null
  /** The Function filter's label; replaces the member's own functions. */
  functionLabel: string | null
  /** Only jobs posted in the last this-many hours (the 72-hour view). */
  postedWithinHours: number | null
  /** Every live job in the member's field, not only the last few weeks: for a count (match-count.ts). Only when their field and a place are known. */
  allDates?: boolean
  /** The filters that need more of a job than the light row holds. */
  ai: boolean
  signals: boolean
  industry: string | null
}

export interface QuickRows {
  rows: BoardRankRow[]
  occupations: JobOccupations
}

export interface QuickSource {
  /** loadBoardShortlist's `rowsFrom`: the candidate jobs for its level window. Fills the three below before it answers. */
  rowsFrom: (levelWhere: Prisma.ExclusiveJobPostingWhereInput) => Promise<QuickRows>
  aiIds: Set<string>
  signals: Map<string, string[]>
  keepIndustry: ((p: { id: string }) => boolean) | null
  /** More jobs may match than were read. Set once rowsFrom has answered. */
  partial: () => boolean
}

const ALL_RUNGS: string[] = Object.values(STAGE_RUNGS).flat()
const COLUMNS = Prisma.raw(Object.keys(LIGHT_SELECT).map((c) => `"${c}"`).join(', '))
// Title and employer as one text, exactly as BoardLightRow_live_search_trgm_idx holds them.
const TEXT = Prisma.sql`(title || ' ' || "companyName")`
// The same text in a form no index holds, so the jobs are walked newest first: quick for a common word, which the word index is slow for.
const TEXT_UNINDEXED = Prisma.sql`(title || ' ' || "companyName" || '')`
const ilikeAny = (column: Prisma.Sql, patterns: string[]) => Prisma.sql`${column} ILIKE ANY (ARRAY[${Prisma.join(patterns)}]::text[])`
const LOCATION = Prisma.sql`location`
const REMOTE = Prisma.sql`location ILIKE '%remote%'`

/** The conditions of a search; null when it names no words or company (only a place or a work arrangement). Exported for tests. */
export function searchConditions(s: NonNullable<QuickNeeds['search']>, text: Prisma.Sql = TEXT): Prisma.Sql[] | null {
  const and: Prisma.Sql[] = s.parsed.terms.map((t) => ilikeAny(text, wordPatterns(t.forms)))
  if (s.parsed.companies.length > 0) and.push(ilikeAny(Prisma.sql`"companyName"`, wordPatterns(s.parsed.companies)))
  // A place alone is a filter on the member's own field (below), not something to look up in every field: "Texas" is 60k jobs.
  if (and.length === 0) return null
  if (s.location) and.push(ilikeAny(LOCATION, quickPlaces(s.location.states, s.location.city)))
  return and
}

/** One read: live jobs in these levels that meet `and`, newest first. Exported for tests. */
export function quickReadSql(levels: { rungs: string[]; unknown: boolean }, and: Prisma.Sql[], take: number): Prisma.Sql {
  const level = levels.unknown ? Prisma.sql`("level" IS NULL OR "level" IN (${Prisma.join(levels.rungs)}))` : Prisma.sql`"level" IN (${Prisma.join(levels.rungs)})`
  return Prisma.sql`SELECT ${COLUMNS} FROM "BoardLightRow"
    WHERE status = 'approved' AND "archivedAt" IS NULL AND "institutionScopeId" IS NULL AND distribution = 'OPEN'
      AND ("expiresAt" IS NULL OR "expiresAt" > now()) AND ${level} AND ${and.length > 0 ? Prisma.join(and, ' AND ') : Prisma.sql`true`}
    ORDER BY "postedAt" DESC NULLS LAST, "createdAt" DESC LIMIT ${take}`
}

type Facts = { id: string; ai: boolean; signals: string[]; industry: string | null; postingType: string | null }

export function quickSource(needs: QuickNeeds): QuickSource {
  const aiIds = new Set<string>()
  const signals = new Map<string, string[]>()
  const inIndustry = new Set<string>()
  let partial = true

  const rowsFrom = async (levelWhere: Prisma.ExclusiveJobPostingWhereInput): Promise<QuickRows> => {
    const inLevel = levelOnlyFilter(levelWhere)
    if (!inLevel) throw new Error('Quick list: the filter is not a level filter')
    const levels = { rungs: ALL_RUNGS.filter((level) => inLevel({ level })), unknown: inLevel({ level: null }) }
    if (levels.rungs.length === 0) throw new Error('Quick list: no level to read')
    // `sorted`: the matching rows are gathered from the place and field indexes and then sorted, never found by walking every job newest
    // first (that walk took 7 s for remote jobs in two fields).
    type Read = { rows: BoardRankRow[]; full: boolean; failed: boolean }
    const read = async (and: Prisma.Sql[], take: number, opts: { sorted: boolean; ms?: number }): Promise<Read> => {
      try {
        const rows = await withStatementTimeout(prisma.$queryRaw<BoardRankRow[]>(quickReadSql(levels, and, take)), opts.ms ?? READ_TIMEOUT_MS, { noIndexScan: opts.sorted, customPlan: true })
        return { rows, full: rows.length >= take, failed: false }
      } catch (error) {
        console.warn('Quick job list: one read did not answer', error instanceof Error ? error.message.slice(0, 200) : error)
        return { rows: [], full: false, failed: true }
      }
    }

    const shared: Prisma.Sql[] = []
    if (needs.functionLabel) shared.push(Prisma.sql`"targetFunction" = ${needs.functionLabel}`)
    if (needs.postedWithinHours !== null) {
      const since = new Date(Date.now() - needs.postedWithinHours * 3_600_000)
      shared.push(Prisma.sql`("postedAt" >= ${since} OR ("postedAt" IS NULL AND "createdAt" >= ${since}))`)
    }
    const search = needs.search
    const asked = search ? searchConditions(search) : null
    let reads: Read[]
    if (search && asked) {
      // By location alone, which the word index holds too: with the remote-policy column beside it no index applied, and it took 19 s.
      if (search.remote === 'remote') shared.push(REMOTE)
      // A rare word is quick in the word index, a common one is quick newest first: both are asked at once. The index's answer is every
      // match, so it is used when it comes in time.
      const newest = read([...shared, ...searchConditions(search, TEXT_UNINDEXED)!], COMMON_WORD_ROWS, { sorted: false, ms: SEARCH_TIMEOUT_MS })
      const all = await read([...shared, ...asked], SEARCH_ROWS, { sorted: false, ms: SEARCH_TIMEOUT_MS })
      reads = [all.failed ? await newest : all]
      partial = all.failed || all.full
    } else {
      // No words to look up: the member's own field, in the place asked for or where they can work, from the last few weeks.
      const { geo } = await memberBreadthVector(needs.candidate)
      const labels = needs.functionLabel ? [] : quickFunctionLabels(needs.candidate)
      const known = labels.length > 0 || needs.functionLabel !== null
      const home = geo && !geo.unknown ? geo : null
      const near = search?.location
        ? quickPlaces(search.location.states, search.location.city)
        : home
          ? [
              ...quickPlaces([...new Set([...(home.homeState ? [home.homeState] : []), ...home.relocation])].slice(0, MAX_PLACES), null),
              ...home.addedCities.slice(0, MAX_PLACES).flatMap((c) => quickPlaces([], cityLabel(c.name))),
            ]
          : []
      const wantsRemote = search?.remote === 'remote' || (!search?.remote && !search?.location && !!home?.acceptsRemote)
      // Without a place to narrow by, every date of a big field is too much to read (Operations: over 8 s, its last 21 days 1.4 s).
      const every = !!needs.allDates && known && (near.length > 0 || wantsRemote)
      const recent = every ? [] : [Prisma.sql`"postedAt" >= ${new Date(Date.now() - FIELD_DAYS * 86_400_000)}`]
      const field = [...shared, ...recent, ...(labels.length > 0 ? [Prisma.sql`"targetFunction" IN (${Prisma.join(labels)})`] : [])]
      const work: Promise<Read>[] = []
      if (near.length > 0) work.push(read([...field, ilikeAny(LOCATION, near)], LOCAL_ROWS, { sorted: known }))
      if (wantsRemote) work.push(read([...field, REMOTE], REMOTE_ROWS, { sorted: known }))
      // Nowhere to go on: the newest in their field.
      if (work.length === 0) work.push(read(field, NEWEST_ROWS, { sorted: false }))
      reads = await Promise.all(work)
      partial = !every || reads.some((r) => r.failed || r.full)
    }
    if (reads.every((r) => r.failed)) throw new Error('Quick job list: no read answered')

    const byId = new Map<string, BoardRankRow>()
    for (const r of reads.flatMap((x) => x.rows)) if (!byId.has(r.id) && keepBoardRow(r)) byId.set(r.id, r)
    // In id order, as the board is, so the same jobs always rank the same way.
    const rows = [...byId.values()].sort((a, b) => (a.id < b.id ? -1 : 1))
    const ids = rows.map((r) => r.id)
    const [occupations] = await Promise.all([loadJobSocsFor(ids), readFacts(rows, ids)])
    return { rows, occupations }
  }

  const readFacts = async (rows: BoardRankRow[], ids: string[]): Promise<void> => {
    if (ids.length === 0 || (!needs.ai && !needs.signals && !needs.industry)) return
    const facts = await prisma.$queryRaw<Facts[]>`
      SELECT id, cardinality("aiSkillGroups") > 0 AS ai, "postingSignals" AS signals, "industry", "postingType"
      FROM "ExclusiveJobPosting" WHERE id IN (${Prisma.join(ids)})`
    const match = needs.industry ? segmentMatcher(needs.industry) : null
    const rowById = new Map(rows.map((r) => [r.id, r]))
    for (const f of facts) {
      if (f.ai) aiIds.add(f.id)
      if (f.signals?.length > 0) signals.set(f.id, f.signals)
      const row = rowById.get(f.id)
      if (match && row) {
        const code = f.industry ? CODE_BY_NORM.get(normalizeSearchText(f.industry)) ?? null : null
        if (match({ title: row.title, company: row.companyName, industry: code, reqTags: row.requirementTags ?? null, postingType: f.postingType, sourceCategory: row.sourceCategory ?? null, sector: row.employerSector ?? null })) inIndustry.add(f.id)
      }
    }
  }

  return {
    rowsFrom,
    aiIds,
    signals,
    keepIndustry: needs.industry && segmentMatcher(needs.industry) ? (p) => inIndustry.has(p.id) : null,
    partial: () => partial,
  }
}

const CODE_BY_NORM = new Map(SEGMENT_INDUSTRY_CODES.map((c) => [normalizeSearchText(c), c]))
