import 'server-only'
import type { ExclusiveJobPosting, Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { captureServerEvent } from '@/lib/posthog/server'
import { excerptOf } from '@/lib/jobs/posting-text'
import { computeBoardListingFitBucket } from '@/lib/jobs/job-fit-bucket'
import { boardListingFitBucketScorerFor, type FitScoringVersion } from '@/lib/jobs/email-fit-scoring'
import { FIT_BUCKET_SORT_RANK } from '@/lib/jobs/fit-bucket-types'
import { normalizeOrgName } from '@/lib/text/org-name-match'
import { inferFunctionFromTitle, inferLevelFromTitle, rememberTitleFunction } from '@/lib/jobs/infer-job-function'
import { candidateScaleLevel } from '@/lib/jobs/job-seniority'
import { COMPETITION_SORT_RANK, isFresh, scoreCompetition } from '@/lib/jobs/competition'
import { classifyLocation } from '@/lib/jobs/us-location'
import { ghostRisk, repostKey, stillListedDirect } from '@/lib/jobs/ghost-risk'
import { getClosedPostingCounts, getStillListedDirect } from '@/lib/jobs/ghost-risk-data'
import { calibratedLevelDistanceToRange, calibratedLevelRank } from '@/lib/scoring/level-rank'
import { flexRungRange, jobLevelFlex } from '@/lib/jobs/level-flex'
import { boardCompanySizeBand, setBoardCompanySizes } from '@/lib/jobs/company-size-map'
import { loadBoardCompanySizes } from '@/lib/market/company-size'
import { ALL_STAGES_WINDOW, CAREER_STAGES, EARLY_CAREER_RUNGS, MID_LEVEL_RUNGS, memberStageWindow, stageOfRung, stageWindowWhere, type StageWindow } from '@/lib/jobs/career-stage'
import { isInternshipJob, memberWorkType, type WorkType } from '@/lib/jobs/work-type'
import { notInternshipWhere } from '@/lib/internships/exclude'
import { emailLevelFit } from '@/lib/jobs/email-level-fit'
import { boardLightRowsReady, findLightRowsPage, logBoardMemory, LIGHT_SELECT, mirrorCanAnswer, type LightRow } from '@/lib/jobs/board-light-rows'
import { boardFingerprint, claimSnapshotRefresh, eachPart, inBackground, readManifest, REFRESH_GRACE_MS, snapshotsDisabled, snapshotUsable, writeSnapshot, type SnapshotKind } from '@/lib/jobs/board-snapshot'
import { decodeBoardPart, encodeBoardPart } from '@/lib/jobs/board-snapshot-codec'
import { annualPayForSort, type BoardSort } from '@/lib/jobs/board-search'
import { sectorKeep } from '@/lib/jobs/employer-sector'
import { jobSocsHeld, loadBreadthClassifier, loadJobSocs, type JobOccupations, type BreadthClassifier, type BreadthPlacement } from '@/lib/jobs/search-breadth-server'
import { emailBreadthFor, type Breadth } from '@/lib/jobs/search-breadth'
import {
  marketTierFor,
  MARKET_TIERS,
  NARROW_SHOW,
  RINGS,
  ringKind,
  ringNotes,
  ringOf,
  WIDE_EXTRAS_WHEN_FULL,
  WIDE_TOTAL_WHEN_SHORT,
  WIDE_SHORT_MAX_FIT_RANK,
  AUTO_WIDEN_FILL,
  type MarketTier,
  type Relaxed,
} from '@/lib/jobs/relevance'
import { type DismissRules } from '@/lib/jobs/job-dismiss'
import { loadDismissRules } from '@/lib/jobs/job-dismiss-server'

type FitCandidate = Parameters<typeof computeBoardListingFitBucket>[0]

/** Jobs a candidate's board can show: approved, live, not excluded, unexpired. */
export function liveBoardWhere(extra: Prisma.ExclusiveJobPostingWhereInput = {}): Prisma.ExclusiveJobPostingWhereInput {
  return {
    status: 'approved',
    archivedAt: null,
    institutionScopeId: null,
    distribution: { not: 'EXCLUDED' },
    OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
    // AND, not a spread: an extra OR must not replace the expiry OR above.
    // Internships are never on the mid-career board (they have their own journey,
    // docs/internship-journey.md): rows typed as internships stay out here, and
    // intern titles are dropped in keepRelevant.
    AND: [notInternshipWhere(), extra],
  }
}

const PER_COMPANY = 5

// Every board render ranks the whole live board, and that fetch was the single
// most expensive thing the site did. Two caches, per server instance, a minute each:
//
// - The whole board (light columns, US and not ghost risk), read from the narrow
//   BoardLightRow copy (board-light-rows.ts), sorted by id. Every view that only
//   narrows it by level and/or a date window — the board page, the coach view,
//   skill gaps, the dashboard's fresh-jobs prompt, and the email paths (fresh-job
//   alerts, Job Search Daily, coach digest; splitBoardWhere) — is cut from this one
//   copy in memory instead of each loading its own. After the minute, the next
//   caller still gets the held copy at once while a fresh one loads (up to
//   SHARED_STALE_MS old). The fresh one is the held copy again when the board hasn't
//   changed since (board-snapshot.ts boardFingerprint) — no re-read — and a cold
//   instance starts from the snapshot another instance wrote, when the board hasn't
//   changed since it was read; only otherwise is the database read.
// - Any other filter: its own rows from the wide table, keyed by the filter.
//
// Rows are read-only downstream; per-row work is memoised on them (rowFacts).
const LIGHT_TTL_MS = 5 * 60_000
const SHARED_STALE_MS = 2 * 60 * 60_000 + 5 * 60_000
/**
 * How old another instance's snapshot may be and still serve a refresh, whether or not the board changed since. Imports change the board
 * every few minutes, so "unchanged since" almost never held and each instance re-read the whole board (~370k rows, 19 pages) every minute
 * it was in use (about 4.7M BoardLightRow rows in 17 hours in pg_stat_statements, 2026-11-13). A held copy is already served up to
 * SHARED_STALE_MS old while a refresh loads, so three minutes is inside what members already see. Same build only (snapshotBuild).
 */
// Owner decisions (Supabase egress over quota): 30 minutes on 2026-11-14, two hours on 2026-11-16 (the board read was still ~2.8 GB a
// day, the largest single cost). A new job reaches the board within two hours.
const BOARD_SNAPSHOT_FRESH_MS = 2 * 60 * 60_000
/**
 * How old a snapshot another build wrote may be and still serve a cold or refreshing instance, whatever the board did since. Snapshots
 * survive a deploy (SNAPSHOT_SHAPES 'board-1'): a deploy used to send every instance back to the database for the whole board (~370k rows) at
 * once. A deploy can change what keepRelevant keeps, so another build's board is held to the longest a member's held copy is already served.
 */
const BOARD_OTHER_BUILD_MAX_MS = SHARED_STALE_MS
/** An instance refreshing a board it already holds waits up to this long, then looks for another instance's snapshot before reading the database itself. */
const BOARD_REFRESH_JITTER_MS = 15_000
const LIGHT_MAX_KEYS = 20
const lightCache = new Map<string, { at: number; rows: Promise<LightRow[]> }>()

/** A job's prior closures (ghost-risk.ts) for its company + title + location. */
const priorClosures = (p: LightRow, closedCounts: Map<string, number>) => closedCounts.get(repostKey(p.companyName, p.title, p.location)) ?? 0

// What this keeps (and priorClosures counts) is stored in the shared board snapshot, which outlives a deploy: when it changes, bump
// SNAPSHOT_SHAPES['board-core'] and ['board-early'] in board-snapshot.ts.
/** Not confidently outside the US, and not a listing that looks evergreen or fake (ghost-risk.ts). */
function keepRelevant(all: LightRow[], closedCounts: Map<string, number>, listed: Map<string, number>): LightRow[] {
  const nowMs = Date.now()
  return onBoardSave(all).filter((p) => notGhost(p, priorClosures(p, closedCounts), nowMs, listed))
}

/** keepRelevant for one row read on its own (board-quick.ts), without the closure counts and still-listed confirmations a whole board has. */
export function keepBoardRow(row: BoardRankRow): boolean {
  return keepRelevant([row], new Map(), new Map()).length > 0
}

/** The rows that pass everything keepRelevant tests but ghost risk: what a row's own fields decide, so it changes only with the row. */
function onBoardSave(all: LightRow[]): LightRow[] {
  // Only relevant jobs reach a member. Excluded rows are kept in the database —
  // this filters the view, it deletes nothing — and the board totals are
  // computed over what is kept, so they match what is shown.
  // Locations repeat (~30k distinct over 150k jobs).
  const nonUs = new Map<string | null, boolean>()
  return all.filter((p) => {
    // Internships are their own journey (docs/internship-journey.md), never on the
    // mid-career board, emails, alerts or counts — all of which are cut from these rows.
    if (isInternshipJob(p)) return false
    let outside = nonUs.get(p.location)
    if (outside === undefined) {
      outside = classifyLocation(p.location) === 'non_us'
      nonUs.set(p.location, outside)
    }
    return !outside
  })
}

/** listed: direct listings confirmed still listed, id -> lastVerifiedAt ms (getStillListedDirect). */
function notGhost(p: LightRow, priorClosedCount: number, nowMs: number, listed: Map<string, number>): boolean {
  const verifiedAt = listed.get(p.id)
  return ghostRisk({
    priorClosedCount,
    ageDays: (nowMs - p.createdAt.getTime()) / 86_400_000,
    stillListed: verifiedAt !== undefined && stillListedDirect(true, verifiedAt, nowMs),
  }).level !== 'likely'
}

// Postgres returns rows in storage order, which every import reshuffles; ranking
// ties (same fit, level, age…) then fell out differently from one load to the
// next. Sorted by id, the same board always ranks the same way.
const byId = (a: LightRow, b: LightRow) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)

// The previous load's rows by id (per shared board). A reload hands back the
// previous object for any row that hasn't changed, so the per-row work memoised
// on it (rowFacts, the fit scorer's posting side — ~2-3 s for the whole board)
// is only redone for rows that did change.
const LIGHT_KEYS = Object.keys(LIGHT_SELECT) as (keyof LightRow)[]
function sameRow(a: LightRow, b: LightRow): boolean {
  for (const k of LIGHT_KEYS) {
    const x = a[k]
    const y = b[k]
    if (x instanceof Date && y instanceof Date ? x.getTime() !== y.getTime() : x !== y) return false
  }
  return true
}
// Columns whose values repeat across many rows: one string per distinct value
// instead of one per row (the shared board is ~160k rows).
const REPEATED_COLUMNS = [
  'companyName', 'audienceTier', 'source', 'targetFunction', 'targetLevel', 'targetRemotePolicy',
  'targetLocation', 'location', 'level', 'sourceCategory', 'employmentType', 'employerSector', 'requirementTags',
] as const satisfies readonly (keyof LightRow)[]
function internRepeated(rows: LightRow[], pool: Map<string, string>): void {
  for (const r of rows) {
    const row = r as Record<(typeof REPEATED_COLUMNS)[number], string | null>
    for (const k of REPEATED_COLUMNS) {
      const v = row[k]
      if (v === null) continue
      const hit = pool.get(v)
      if (hit === undefined) pool.set(v, v)
      else row[k] = hit
    }
  }
}

/**
 * One shared board as held in memory: the kept rows (id order) and, per row, what the
 * clock alone can change — its expiry (ms; NaN = none) and the prior closures its ghost
 * risk was read with — so a held board can be brought up to now without a re-read.
 */
interface HeldBoard {
  rows: LightRow[]
  expires: Float64Array
  priors: Uint32Array
  byId: Map<string, LightRow>
  /**
   * Rows that pass every test but ghost risk (id order), with their expiry. Ghost risk moves without a write to the row (the nightly
   * closure counts, a direct listing's still-listed confirmation), so these are tested again at every refresh (stillLive) and come back
   * the moment they pass, as a whole read would bring them back. A few thousand rows (live jobs past 90 days: 1,829 on 2026-12-20).
   */
  parked: LightRow[]
  parkedExpires: Float64Array
  /** False for a board from a snapshot written before parked rows were kept: it cannot bring a row back, so it is read whole every LEGACY_FULL_READ_MS. */
  parkedKnown: boolean
  /** The closure counts `priors` were read with (getClosedPostingCounts); null = unknown, read again at the next refresh. */
  countsRef: Map<string, number> | null
  /** The board's version when these rows were read (boardFingerprint); null = unknown, never reused. */
  fingerprint: string | null
  /** When the rows were read (ms). */
  readAt: number
  /** When the last whole-board read behind these rows was (ms): readAt for a whole read, the base's for one built from changed rows. */
  fullAt: number
}

type BoardRows = Pick<HeldBoard, 'rows' | 'expires' | 'priors'> & Partial<Pick<HeldBoard, 'parked' | 'parkedExpires' | 'countsRef'>>

/**
 * The held board as a read now would give it: jobs that expired since dropped; ghost risk (listed: direct listings confirmed still listed,
 * getStillListedDirect) read again for every row, with each row's prior closures read again from `closedCounts` when those are another
 * map than the ones the board was read with; rows that now look like ghost jobs parked, and parked rows that no longer do put back. The
 * rest of the filter can't change without a write to the row (readSharedDelta). The same object when nothing moved.
 */
export function stillLive<B extends BoardRows>(board: B, nowMs = Date.now(), listed: Map<string, number> = new Map(), closedCounts?: Map<string, number>): B {
  const n = board.rows.length
  const recount = closedCounts !== undefined && closedCounts !== (board.countsRef ?? null)
  const priors = recount ? Uint32Array.from(board.rows, (r) => priorClosures(r, closedCounts!)) : board.priors
  const parked = board.parked ?? []
  const parkedExpires = board.parkedExpires ?? new Float64Array(0)
  // 0 = gone (expired), 1 = on the board, 2 = parked.
  const fate = new Uint8Array(n)
  let moved = false
  for (let i = 0; i < n; i++) {
    fate[i] = board.expires[i] <= nowMs ? 0 : notGhost(board.rows[i], priors[i], nowMs, listed) ? 1 : 2
    if (fate[i] !== 1) moved = true
  }
  const parkedFate = new Uint8Array(parked.length)
  const counts = closedCounts ?? null
  for (let i = 0; i < parked.length; i++) {
    const prior = counts ? priorClosures(parked[i], counts) : 0
    parkedFate[i] = parkedExpires[i] <= nowMs ? 0 : counts && notGhost(parked[i], prior, nowMs, listed) ? 1 : 2
    if (parkedFate[i] !== 2) moved = true
  }
  const withCounts = (b: B): B => (recount ? { ...b, countsRef: closedCounts } : b)
  if (!moved) {
    if (!recount) return board
    let same = true
    for (let i = 0; i < n && same; i++) same = priors[i] === board.priors[i]
    return same ? withCounts(board) : withCounts({ ...board, priors })
  }
  // Both lists are in id order: merge what stays or comes back onto the board, and what is (still) parked.
  const rows: LightRow[] = []
  const expires: number[] = []
  const keptPriors: number[] = []
  const nextParked: LightRow[] = []
  const nextParkedExpires: number[] = []
  let i = 0
  let j = 0
  while (i < n || j < parked.length) {
    const fromBoard = j >= parked.length || (i < n && byId(board.rows[i], parked[j]) <= 0)
    const row = fromBoard ? board.rows[i] : parked[j]
    const f = fromBoard ? fate[i] : parkedFate[j]
    const expiry = fromBoard ? board.expires[i] : parkedExpires[j]
    if (f === 1) {
      rows.push(row)
      expires.push(expiry)
      keptPriors.push(fromBoard ? priors[i] : priorClosures(row, counts!))
    } else if (f === 2) {
      nextParked.push(row)
      nextParkedExpires.push(expiry)
    }
    if (fromBoard) i++
    else j++
  }
  return withCounts({
    ...board,
    rows,
    expires: Float64Array.from(expires),
    priors: Uint32Array.from(keptPriors),
    parked: nextParked,
    parkedExpires: Float64Array.from(nextParkedExpires),
    ...('byId' in board ? { byId: new Map(rows.map((r) => [r.id, r])) } : {}),
  })
}

// The board is read a page at a time (findLightRowsPage), and each page is interned,
// filtered and folded into the rows the board keeps before the next is read. Reading
// the whole table into one array, then filtering and sorting copies of it, held the
// board's rows two or three times over at every reload — the peak that ran instances
// out of memory once the board grew past ~350k live jobs.
const PAGE_ROWS = 20_000
async function readSharedRows(
  where: Prisma.ExclusiveJobPostingWhereInput,
  closedCounts: Map<string, number>,
  listed: Map<string, number>,
  previous: Map<string, LightRow>
): Promise<Omit<HeldBoard, 'fingerprint' | 'readAt' | 'fullAt'>> {
  const pool = new Map<string, string>()
  const rows: LightRow[] = []
  const expiresAt: number[] = []
  const priors: number[] = []
  const parked: LightRow[] = []
  const parkedExpires: number[] = []
  const kept = new Map<string, LightRow>()
  const nowMs = Date.now()
  let afterId: string | null = null
  for (;;) {
    const read = await findLightRowsPage(where, afterId, PAGE_ROWS)
    if (read.length === 0) break
    afterId = read[read.length - 1].id
    const expiry = new Map<string, number>()
    const page = read.map(({ expiresAt: at, ...row }) => {
      if (at) expiry.set(row.id, at.getTime())
      return row as LightRow
    })
    internRepeated(page, pool)
    for (const r of onBoardSave(page)) {
      const before = previous.get(r.id)
      const keep = before && sameRow(before, r) ? before : r
      const prior = priorClosures(r, closedCounts)
      if (!notGhost(r, prior, nowMs, listed)) {
        parked.push(keep)
        parkedExpires.push(expiry.get(r.id) ?? NaN)
        continue
      }
      kept.set(keep.id, keep)
      rows.push(keep)
      expiresAt.push(expiry.get(r.id) ?? NaN)
      priors.push(prior)
    }
    if (read.length < PAGE_ROWS) break
  }
  // Already id-ordered by the pages; sorted anyway so ranking ties never depend on the database's collation.
  const order = rows.map((_, i) => i).sort((a, b) => byId(rows[a], rows[b]))
  const parkedOrder = parked.map((_, i) => i).sort((a, b) => byId(parked[a], parked[b]))
  return {
    rows: order.map((i) => rows[i]),
    expires: Float64Array.from(order, (i) => expiresAt[i]),
    priors: Uint32Array.from(order, (i) => priors[i]),
    byId: kept,
    parked: parkedOrder.map((i) => parked[i]),
    parkedExpires: Float64Array.from(parkedOrder, (i) => parkedExpires[i]),
    parkedKnown: true,
    countsRef: closedCounts,
  }
}

/**
 * How long a board may be carried forward by reading only the rows changed since (readSharedDelta) before it is read whole again: a
 * safety net only. What a row's own changes don't move — its prior closures as the nightly counts change, a direct listing coming back
 * into the still-listed set — is re-applied at every refresh from the held parked rows (stillLive). Twelve hours until 2026-12-20, when
 * the whole read was the board's largest cost (~1.4M BoardLightRow rows a day across both boards, ~0.36 GB).
 */
const BOARD_FULL_READ_MS = 7 * 24 * 60 * 60_000
/** The old cadence, for a board from a snapshot written before parked rows were kept (it cannot bring a parked row back). */
const LEGACY_FULL_READ_MS = 12 * 60 * 60_000
/**
 * The oldest snapshot a cold instance carries forward on changed rows; older, and the whole board is read. ~45k rows change in 12 hours,
 * so a day and a half of changes stays well under DELTA_MAX_ROWS.
 */
const DELTA_BASE_MAX_MS = 36 * 60 * 60_000
const canCarry = (board: Pick<HeldBoard, 'fullAt' | 'parkedKnown'>, nowMs: number) =>
  nowMs - board.fullAt < (board.parkedKnown ? BOARD_FULL_READ_MS : LEGACY_FULL_READ_MS)
/** Changed rows are read from this long before the base was read, so a write that committed late (a long import) is not missed. */
const DELTA_OVERLAP_MS = 10 * 60_000
/** More changed rows than this and the whole board is read instead (a full re-import): the delta would not be much smaller. */
const DELTA_MAX_ROWS = 200_000

/**
 * The board `base` carried forward to now: its rows with every row changed since it was read (BoardLightRow."changedAt", set by a
 * trigger on each real change, prisma/manual/2026-11-17-board-light-row-changed-at.sql) taken out, and those that are still on the
 * board read again and put back. ~17k rows change an hour against a ~700k-row board, so a refresh reads a few percent of what a whole
 * read does (2026-11-17 egress alert: the whole board was read 6-10 times a day, ~1.4 GB). Null when the copy table can't answer `where`
 * or too many rows changed: the caller reads the whole board.
 */
async function readSharedDelta(
  base: HeldBoard,
  where: Prisma.ExclusiveJobPostingWhereInput,
  closedCounts: Map<string, number>,
  listed: Map<string, number>
): Promise<Omit<HeldBoard, 'fingerprint' | 'readAt' | 'fullAt'> | null> {
  if (!mirrorCanAnswer(where) || !(await boardLightRowsReady())) return null
  const since = new Date(base.readAt - DELTA_OVERLAP_MS)
  // Every changed id, on the board or not: a job that closed or moved to the other board leaves this one.
  const changedIds = await prisma.boardLightRow.findMany({ where: { changedAt: { gt: since } }, select: { id: true }, take: DELTA_MAX_ROWS + 1 })
  if (changedIds.length > DELTA_MAX_ROWS) return null
  const changed = new Set(changedIds.map((r) => r.id))
  // The changed rows still on this board, a page at a time.
  const pool = new Map<string, string>()
  const fresh: { row: LightRow; expires: number; prior: number }[] = []
  const freshParked: { row: LightRow; expires: number }[] = []
  const nowMs = Date.now()
  const live = { AND: [where, { changedAt: { gt: since } }] } as Prisma.BoardLightRowWhereInput
  let afterId: string | null = null
  for (;;) {
    const read: (LightRow & { expiresAt: Date | null })[] = await prisma.boardLightRow.findMany({
      where: afterId === null ? live : { AND: [live, { id: { gt: afterId } }] },
      select: { ...LIGHT_SELECT, expiresAt: true },
      orderBy: { id: 'asc' },
      take: PAGE_ROWS,
    })
    if (read.length === 0) break
    afterId = read[read.length - 1].id
    const expiry = new Map<string, number>()
    const page = read.map(({ expiresAt: at, ...row }) => {
      if (at) expiry.set(row.id, at.getTime())
      return row as LightRow
    })
    internRepeated(page, pool)
    for (const r of onBoardSave(page)) {
      const before = base.byId.get(r.id)
      const row = before && sameRow(before, r) ? before : r
      const prior = priorClosures(r, closedCounts)
      if (notGhost(r, prior, nowMs, listed)) fresh.push({ row, expires: expiry.get(r.id) ?? NaN, prior })
      else freshParked.push({ row, expires: expiry.get(r.id) ?? NaN })
    }
    if (read.length < PAGE_ROWS) break
  }
  // The carried rows' priors were read with the base's counts: stillLive reads them again when the counts are another map.
  return { ...mergeChangedRows(base, changed, fresh, freshParked), parkedKnown: base.parkedKnown, countsRef: base.countsRef }
}

/**
 * `base` (id-ordered) with every `changed` id taken out and the `fresh` rows (re-read changed rows still on the board, any order) put
 * back, in id order; the same for its parked rows and `freshParked`. Exported for tests.
 */
export function mergeChangedRows(
  base: Pick<HeldBoard, 'rows' | 'expires' | 'priors'> & Partial<Pick<HeldBoard, 'parked' | 'parkedExpires'>>,
  changed: Set<string>,
  fresh: { row: LightRow; expires: number; prior: number }[],
  freshParked: { row: LightRow; expires: number }[] = []
): Omit<HeldBoard, 'fingerprint' | 'readAt' | 'fullAt' | 'parkedKnown' | 'countsRef'> {
  const kept = mergeSorted(base.rows, (i) => ({ expires: base.expires[i], prior: base.priors[i] }), changed, fresh)
  const parked = mergeSorted(base.parked ?? [], (i) => ({ expires: base.parkedExpires![i], prior: 0 }), changed, freshParked.map((p) => ({ ...p, prior: 0 })))
  return {
    rows: kept.rows,
    expires: Float64Array.from(kept.expires),
    priors: Uint32Array.from(kept.priors),
    byId: new Map(kept.rows.map((r) => [r.id, r])),
    parked: parked.rows,
    parkedExpires: Float64Array.from(parked.expires),
  }
}

function mergeSorted(
  rowsIn: LightRow[],
  at: (i: number) => { expires: number; prior: number },
  changed: Set<string>,
  fresh: { row: LightRow; expires: number; prior: number }[]
): { rows: LightRow[]; expires: number[]; priors: number[] } {
  const sorted = [...fresh].sort((a, b) => byId(a.row, b.row))
  const n = rowsIn.length
  const rows: LightRow[] = []
  const expires: number[] = []
  const priors: number[] = []
  let i = 0
  let j = 0
  while (i < n || j < sorted.length) {
    if (i < n && changed.has(rowsIn[i].id)) {
      i++
      continue
    }
    if (j >= sorted.length || (i < n && byId(rowsIn[i], sorted[j].row) < 0)) {
      const x = at(i)
      rows.push(rowsIn[i])
      expires.push(x.expires)
      priors.push(x.prior)
      i++
    } else {
      rows.push(sorted[j].row)
      expires.push(sorted[j].expires)
      priors.push(sorted[j].prior)
      j++
    }
  }
  return { rows, expires, priors }
}

const SNAPSHOT_PART_ROWS = 50_000

/**
 * The version a freshly read board's snapshot is stamped with. Unchanged across the read: that version, so the snapshot serves for as
 * long as the board stays at it. Changed while it was read (on 2026-11-16 the board took 100+ row changes a minute against a 20-40 s
 * read, so this was every read, no snapshot was written for 9 hours, and every cold instance read the whole board from the database and
 * ran out of memory): written anyway under a mark no version equals, so it serves only its two fresh hours. Null when unreadable.
 */
export function snapshotVersion(before: string | null, after: string | null): string | null {
  if (!before) return null
  return before === after ? before : `${before}~moved`
}
const SLOW_SHORTLIST_MS = 2_000

/**
 * Writes the held board as a snapshot (board-snapshot.ts) for the next cold instance. `fingerprint` is the version stamped on it:
 * the board's version when it held still across the read, else snapshotVersion's mark that matches no version, so readers take it
 * only within BOARD_SNAPSHOT_FRESH_MS of `board.readAt` (when the read started), the same age every snapshot is trusted for.
 */
function publishBoard(kind: SnapshotKind, board: HeldBoard, fingerprint: string | null): void {
  if (snapshotsDisabled()) return
  if (!fingerprint) return console.log(`[board-snapshot] ${kind} not written: the board's version is unreadable`)
  inBackground(async () => {
    // Each part is built when writeSnapshot reaches it, so one part's JSON exists at a time instead of the whole board's beside it.
    const parts: (() => unknown)[] = []
    for (let i = 0; i < board.rows.length || i === 0; i += SNAPSHOT_PART_ROWS) {
      const end = Math.min(board.rows.length, i + SNAPSHOT_PART_ROWS)
      parts.push(() =>
        encodeBoardPart({
          rows: board.rows.slice(i, end),
          expires: Array.from(board.expires.subarray(i, end), (x) => (Number.isNaN(x) ? null : x)),
          priors: Array.from(board.priors.subarray(i, end)),
          // Each title's function too: a cold instance would otherwise work it out for every job.
          titleFns: board.rows.slice(i, end).map((r) => inferFunctionFromTitle(r.title)),
          kind: 'kept',
        })
      )
    }
    for (let i = 0; i < board.parked.length; i += SNAPSHOT_PART_ROWS) {
      const end = Math.min(board.parked.length, i + SNAPSHOT_PART_ROWS)
      parts.push(() =>
        encodeBoardPart({
          rows: board.parked.slice(i, end),
          expires: Array.from(board.parkedExpires.subarray(i, end), (x) => (Number.isNaN(x) ? null : x)),
          priors: new Array(end - i).fill(0),
          kind: 'parked',
        })
      )
    }
    await writeSnapshot(kind, fingerprint, board.readAt, parts, board.rows.length, { fullAt: board.fullAt })
  })
}

/**
 * The snapshot of this board, when one was written at the board's current version or within BOARD_SNAPSHOT_FRESH_MS; else null.
 * With `held`, a snapshot no newer than the copy already held is that copy (nothing to download), and a newer one hands back the held
 * object for every row that hasn't changed, as a database read does: without it a refresh held two whole boards at once.
 */
async function readBoardSnapshot(kind: SnapshotKind, fingerprint: Promise<string | null>, held: HeldBoard | null = null, graceMs = 0): Promise<HeldBoard | null> {
  const [manifest, now] = await Promise.all([readManifest(kind), fingerprint])
  if (!manifest) return null
  if (!snapshotUsable(manifest, now, { freshMs: BOARD_SNAPSHOT_FRESH_MS + graceMs, otherBuildMaxMs: BOARD_OTHER_BUILD_MAX_MS + graceMs })) return null
  if (held && manifest.at <= held.readAt) return held
  const pool = new Map<string, string>()
  const rows: LightRow[] = new Array(manifest.rows)
  const expires = new Float64Array(manifest.rows)
  const priors = new Uint32Array(manifest.rows)
  const parked: LightRow[] = []
  const parkedExpires: number[] = []
  let parkedKnown = true
  let k = 0
  const reuse = (row: LightRow): LightRow => {
    const before = held?.byId.get(row.id)
    return before && sameRow(before, row) ? before : row
  }
  const complete = await eachPart(manifest, (encoded) => {
    const part = decodeBoardPart(encoded, pool)
    if (!part) return false
    if (part.kind === 'parked') {
      for (let i = 0; i < part.rows.length; i++) {
        parked.push(part.rows[i])
        parkedExpires.push(part.expires[i] ?? NaN)
      }
      return true
    }
    if (part.kind !== 'kept') parkedKnown = false
    if (k + part.rows.length > manifest.rows) return false
    for (let i = 0; i < part.rows.length; i++, k++) {
      if (part.titleFns) rememberTitleFunction(part.rows[i].title, part.titleFns[i])
      rows[k] = reuse(part.rows[i])
      expires[k] = part.expires[i] ?? NaN
      priors[k] = part.priors[i]
    }
    return true
  })
  if (!complete || k !== manifest.rows) return null
  return {
    rows,
    expires,
    priors,
    byId: new Map(rows.map((r) => [r.id, r])),
    parked,
    parkedExpires: Float64Array.from(parkedExpires),
    parkedKnown,
    // The writer's counts: read again at the first refresh.
    countsRef: null,
    fingerprint: manifest.fingerprint,
    readAt: manifest.at,
    fullAt: manifest.fullAt ?? manifest.at,
  }
}

// Two shared boards: the core one (everything but the early-career rungs) that
// every view reads, and the early-career one (ENTRY_IC, EARLY_IC), loaded only
// when a view's level window includes those rungs — so members who never see
// early-career jobs, and every email path, don't pay to load them.
interface SharedBoardLoader {
  /** The board's rows. `staleOk`: a member is waiting, so a cold instance may answer from a snapshot past its usual age (up to a day). */
  rows: (staleOk?: boolean) => Promise<LightRow[]>
  /** This instance already holds the board. */
  held: () => boolean
}

function sharedBoard(extra: Prisma.ExclusiveJobPostingWhereInput, kind: SnapshotKind): SharedBoardLoader {
  const name = kind === 'board-core' ? 'core' : 'early career'
  // `stale`: past the usual age, served to a waiting member while its replacement loads. Only a caller that said staleOk gets it.
  let shared: { at: number; board: HeldBoard; stale: boolean } | null = null
  let loading: Promise<{ board: HeldBoard; stale: boolean }> | null = null
  const load = async (held: HeldBoard | null, staleOk: boolean): Promise<{ board: HeldBoard; stale: boolean }> => {
    const started = Date.now()
    const fingerprint = snapshotsDisabled() ? Promise.resolve(null) : boardFingerprint()
    // Unchanged since the held copy was read: the held copy, brought up to now.
    // Read every load: a direct listing's still-listed confirmation moves without a board write.
    const listed = getStillListedDirect()
    const counts = getClosedPostingCounts()
    if (held && held.fingerprint && (await fingerprint) === held.fingerprint) return { board: stillLive(held, Date.now(), await listed, await counts), stale: false }
    // The snapshot another instance wrote, when the board hasn't changed since or it is only minutes old. An instance that already holds a
    // board waits a random moment and looks again before reading the database, so one instance's read serves the rest.
    if (!snapshotsDisabled()) {
      const fromSnapshot = (graceMs = 0) =>
        readBoardSnapshot(kind, fingerprint, held, graceMs).catch((error) => {
          console.error(`Board snapshot (${name}): unreadable, reading the database`, error)
          return null
        })
      let snap = await fromSnapshot()
      if (!snap && held) {
        await new Promise((resolve) => setTimeout(resolve, Math.random() * BOARD_REFRESH_JITTER_MS))
        snap = await fromSnapshot()
      }
      // A member is waiting and this instance holds nothing: the last snapshot (up to a day old) now, its replacement behind the
      // response. Reading the changed rows first made one member in every two hours wait 21 s (2026-12-29).
      if (!snap && !held && staleOk) {
        const last = await fromSnapshot(REFRESH_GRACE_MS)
        if (last) {
          logBoardMemory(`shared board (${name}) from an older snapshot`, { rows: last.rows.length, ms: Date.now() - started, ageMin: Math.round((started - last.readAt) / 60_000) })
          return { board: stillLive(last, Date.now(), await listed, await counts), stale: true }
        }
      }
      // Another instance is already reading the replacement: keep serving the last snapshot (up to a day old) or the held copy until it is stored.
      if (!snap && !(await claimSnapshotRefresh(kind))) snap = await fromSnapshot(REFRESH_GRACE_MS)
      if (snap) {
        logBoardMemory(`shared board (${name}) from snapshot`, { rows: snap.rows.length, ms: Date.now() - started })
        return { board: stillLive(snap, Date.now(), await listed, await counts), stale: false }
      }
    }
    const before = await fingerprint
    const where = liveBoardWhere(extra)
    const [closedCounts, listedNow] = await Promise.all([counts, listed])
    // A board read whole within BOARD_FULL_READ_MS (the held copy, else the last snapshot) is carried forward with only the rows changed
    // since; otherwise, or when that can't be done, the whole board is read.
    let base = held && canCarry(held, started) ? held : null
    if (!base && !snapshotsDisabled()) {
      const last = await readBoardSnapshot(kind, fingerprint, null, DELTA_BASE_MAX_MS).catch(() => null)
      if (last && canCarry(last, started)) base = last
    }
    const delta = base ? await readSharedDelta(base, where, closedCounts, listedNow).catch((error) => {
      console.error(`Board light rows (${name}): changed-rows read failed, reading the whole board`, error)
      return null
    }) : null
    const out = delta ?? (await readSharedRows(where, closedCounts, listedNow, held?.byId ?? new Map()))
    // Version unchanged across the whole read: these rows are that version, and can be reused / shared.
    const after = before ? await boardFingerprint() : null
    const read: HeldBoard = { ...out, fingerprint: before && before === after ? before : null, readAt: started, fullAt: delta && base ? base.fullAt : started }
    // Rows carried from the base may have expired, or moved in or out of ghost risk, since it was read; a whole read does that itself.
    const board = delta ? stillLive(read, Date.now(), listedNow, closedCounts) : read
    logBoardMemory(`shared board (${name})${delta ? ' from changed rows' : ''}`, { rows: board.rows.length, ms: Date.now() - started })
    publishBoard(kind, board, snapshotVersion(before, after))
    return { board, stale: false }
  }
  const start = (staleOk: boolean): Promise<{ board: HeldBoard; stale: boolean }> => {
    if (loading) return loading
    const started = Date.now()
    const next = load(shared?.board ?? null, staleOk)
    loading = next
    next.then(
      ({ board, stale }) => {
        shared = { at: started, board, stale }
        loading = null
        // The held copy is now the older one, so this load brings it up to date (one instance reads, under the lease).
        if (stale) inBackground(async () => void (await start(false)))
      },
      (error) => {
        console.error(`Board light rows (${name}): load failed`, error)
        loading = null
      }
    )
    return next
  }
  const rows = async (staleOk = false): Promise<LightRow[]> => {
    const now = Date.now()
    const usable = shared && (staleOk || !shared.stale) ? shared : null
    if (usable && now - usable.at < LIGHT_TTL_MS) return usable.board.rows
    const next = start(staleOk)
    // Past the minute: the held copy, while the new one loads.
    if (usable && now - usable.at < SHARED_STALE_MS) return usable.board.rows
    const got = await next
    // A strict caller that joined a member's load gets the replacement, never the older copy.
    return got.stale && !staleOk ? (await start(false)).board.rows : got.board.rows
  }
  return { rows, held: () => shared !== null && Date.now() - shared.at < SHARED_STALE_MS }
}

const coreBoard = sharedBoard({ OR: [{ level: null }, { level: { notIn: EARLY_CAREER_RUNGS } }] }, 'board-core')
const earlyCareerBoard = sharedBoard({ level: { in: EARLY_CAREER_RUNGS } }, 'board-early')

/** Whether a board view is quick on this instance: the board and the job occupations are already in memory. */
export const boardHeld = (): boolean => coreBoard.held() && jobSocsHeld()

// Both boards in one id-sorted array, kept while neither changes (so subsets cut
// from it are reused too).
let merged: { core: LightRow[]; early: LightRow[]; rows: LightRow[] } | null = null
function mergeById(core: LightRow[], early: LightRow[]): LightRow[] {
  if (merged && merged.core === core && merged.early === early) return merged.rows
  const rows: LightRow[] = new Array(core.length + early.length)
  let i = 0
  let j = 0
  let k = 0
  while (i < core.length && j < early.length) rows[k++] = byId(core[i], early[j]) <= 0 ? core[i++] : early[j++]
  while (i < core.length) rows[k++] = core[i++]
  while (j < early.length) rows[k++] = early[j++]
  merged = { core, early, rows }
  return rows
}

async function loadSharedBoard(withEarlyCareer: boolean, staleOk = false): Promise<LightRow[]> {
  if (!withEarlyCareer) return coreBoard.rows(staleOk)
  const [core, early] = await Promise.all([coreBoard.rows(staleOk), earlyCareerBoard.rows(staleOk)])
  return mergeById(core, early)
}

/** Exported for tests: the core board's rows, as loadSharedBoard reads them. */
export const loadSharedBoardForTest = (staleOk: boolean): Promise<LightRow[]> => loadSharedBoard(false, staleOk)

// Subsets of the shared board, by filter key, so a view's array (and everything
// memoised on it — company counts) is reused across requests until the board reloads.
const subsets = new Map<string, LightRow[]>()

function subsetOf(all: LightRow[], key: string, keep: (p: LightRow) => boolean): LightRow[] {
  let hit = subsets.get(key)
  if (!hit || subsetSource.get(hit) !== all) {
    hit = all.filter(keep)
    subsetSource.set(hit, all)
    if (subsets.size >= LIGHT_MAX_KEYS) subsets.delete(subsets.keys().next().value as string)
    subsets.set(key, hit)
  }
  return hit
}
const subsetSource = new WeakMap<LightRow[], LightRow[]>()

/**
 * A where the shared board can answer in memory: nothing, a level window, a
 * level list, or an AND of those — as the JS equivalent of the SQL Prisma
 * writes for it. null for anything else.
 */
export function levelOnlyFilter(where: Prisma.ExclusiveJobPostingWhereInput | undefined): ((p: { level: string | null }) => boolean) | null {
  if (where === undefined || where === null) return () => true
  if (typeof where !== 'object' || Array.isArray(where)) return null
  const keys = Object.keys(where)
  if (keys.length === 0) return () => true
  if (keys.length !== 1) return null
  if (keys[0] === 'AND') {
    const parts = Array.isArray(where.AND) ? where.AND : [where.AND]
    const filters = parts.map((w) => levelOnlyFilter(w as Prisma.ExclusiveJobPostingWhereInput))
    if (filters.some((f) => f === null)) return null
    return (p) => filters.every((f) => f!(p))
  }
  // { level: { in: [...] } } — SQL IN: a job with no level never matches.
  if (keys[0] === 'level') {
    const level = where.level
    if (level && typeof level === 'object' && !Array.isArray(level) && Object.keys(level).length === 1 && Array.isArray((level as { in?: unknown }).in)) {
      const allowed = new Set((level as { in: string[] }).in)
      return (p) => p.level !== null && allowed.has(p.level)
    }
    return null
  }
  // An OR of level conditions — a stage window (career-stage.ts stageWindowWhere:
  // no level, or a level in the window) or EXCLUDE_MID_LEVEL_WHERE.
  if (keys[0] === 'OR') {
    const parts = (Array.isArray(where.OR) ? where.OR : [where.OR]) as Prisma.ExclusiveJobPostingWhereInput[]
    const filters = parts.map(levelCondition)
    if (filters.length === 0 || filters.some((f) => f === null)) return null
    return (p) => filters.some((f) => f!(p))
  }
  return null
}

// One OR branch: { level: null }, { level: { not: X } } (SQL: a job with no level
// never matches), or anything levelOnlyFilter answers.
function levelCondition(where: Prisma.ExclusiveJobPostingWhereInput): ((p: { level: string | null }) => boolean) | null {
  if (where && typeof where === 'object' && Object.keys(where).length === 1 && 'level' in where) {
    const level = where.level
    if (level === null) return (p) => p.level === null
    if (level && typeof level === 'object' && Object.keys(level).length === 1 && typeof (level as { not?: unknown }).not === 'string') {
      const not = (level as { not: string }).not
      return (p) => p.level !== null && p.level !== not
    }
  }
  return levelOnlyFilter(where)
}

/** postedWithinWhere(hours) in memory: posted in the window, or (no posting date) imported in it. */
export function postedWithinFilter(hours: number, now = Date.now()): (p: { postedAt: Date | null; createdAt: Date }) => boolean {
  const since = now - hours * 3_600_000
  return (p) => (p.postedAt !== null ? p.postedAt.getTime() >= since : p.createdAt.getTime() >= since)
}

type DateRow = { postedAt: Date | null; createdAt: Date }

const isDate = (v: unknown): v is Date => v instanceof Date && !Number.isNaN(v.getTime())
const onlyKeys = (o: unknown, keys: string[]): o is Record<string, unknown> =>
  !!o && typeof o === 'object' && !Array.isArray(o) && Object.keys(o).length === keys.length && keys.every((k) => k in (o as object))
const gteDate = (v: unknown): Date | null => (onlyKeys(v, ['gte']) && isDate(v.gte) ? v.gte : null)

/**
 * A date window the email paths pass as a where, as the JS equivalent of the
 * SQL Prisma writes for it; null for anything else:
 * - postedWithinWhere(h): posted since, or (no posting date) imported since;
 * - { createdAt: { gte } }: imported since.
 */
export function dateWindowFilter(where: unknown): ((p: DateRow) => boolean) | null {
  if (onlyKeys(where, ['createdAt'])) {
    const since = gteDate(where.createdAt)
    if (!since) return null
    const t = since.getTime()
    return (p) => p.createdAt.getTime() >= t
  }
  if (onlyKeys(where, ['OR']) && Array.isArray(where.OR) && where.OR.length === 2) {
    const [a, b] = where.OR as unknown[]
    if (!onlyKeys(a, ['postedAt']) || !onlyKeys(b, ['postedAt', 'createdAt']) || b.postedAt !== null) return null
    const since = gteDate(a.postedAt)
    const since2 = gteDate(b.createdAt)
    if (!since || !since2 || since.getTime() !== since2.getTime()) return null
    const t = since.getTime()
    return (p) => (p.postedAt !== null ? p.postedAt.getTime() >= t : p.createdAt.getTime() >= t)
  }
  return null
}

/**
 * Splits a where into a level-only part (answered from a cached subset of the
 * shared board) and date windows (applied per call). null when any part is
 * neither — that where goes to the database.
 */
export function splitBoardWhere(
  where: Prisma.ExclusiveJobPostingWhereInput | undefined
): { levelWhere: Prisma.ExclusiveJobPostingWhereInput | undefined; windows: ((p: DateRow) => boolean)[] } | null {
  const whole = dateWindowFilter(where)
  if (whole) return { levelWhere: undefined, windows: [whole] }
  if (where && onlyKeys(where, ['AND'])) {
    const parts = (Array.isArray(where.AND) ? where.AND : [where.AND]) as Prisma.ExclusiveJobPostingWhereInput[]
    const windows: ((p: DateRow) => boolean)[] = []
    const rest: Prisma.ExclusiveJobPostingWhereInput[] = []
    for (const part of parts) {
      const w = dateWindowFilter(part)
      if (w) windows.push(w)
      else rest.push(part)
    }
    if (windows.length > 0) {
      const levelWhere = rest.length === 0 ? undefined : { AND: rest }
      return levelOnlyFilter(levelWhere) ? { levelWhere, windows } : null
    }
  }
  return levelOnlyFilter(where) ? { levelWhere: where, windows: [] } : null
}

async function loadLightBoardRows(where: Prisma.ExclusiveJobPostingWhereInput | undefined, postedWithinHours?: number, staleOk = false): Promise<LightRow[]> {
  const split = splitBoardWhere(where)
  if (split) {
    const keep = levelOnlyFilter(split.levelWhere)!
    const withEarlyCareer = EARLY_CAREER_RUNGS.some((level) => keep({ level }))
    const all = await loadSharedBoard(withEarlyCareer, staleOk)
    const byLevel = subsetOf(all, JSON.stringify(split.levelWhere ?? null), keep)
    const windows = [...split.windows, ...(postedWithinHours === undefined ? [] : [postedWithinFilter(postedWithinHours)])]
    if (windows.length === 0) return byLevel
    // A window moves every call, so this cut isn't kept.
    return byLevel.filter((p) => windows.every((w) => w(p)))
  }
  // Not expected: postedWithinHours is only passed with a level-only where.
  if (postedWithinHours !== undefined) where = { AND: [where ?? {}, postedWithinWhere(postedWithinHours)] }

  const key = JSON.stringify(where ?? null)
  const hit = lightCache.get(key)
  if (hit && Date.now() - hit.at < LIGHT_TTL_MS) return hit.rows

  const rows = (async () => {
    const [all, closedCounts, listed] = await Promise.all([
      prisma.exclusiveJobPosting.findMany({ where: liveBoardWhere(where), select: LIGHT_SELECT }),
      getClosedPostingCounts(),
      getStillListedDirect(),
    ])
    return keepRelevant(all, closedCounts, listed)
  })()

  if (lightCache.size >= LIGHT_MAX_KEYS) lightCache.delete(lightCache.keys().next().value as string)
  lightCache.set(key, { at: Date.now(), rows })
  rows.catch(() => {
    if (lightCache.get(key)?.rows === rows) lightCache.delete(key)
  })
  return rows
}

// Light rows are shared from the caches above, so what ranking reads off a row
// that doesn't depend on the member is worked out once per row per cache fill.
interface RowFacts {
  company: string
  titleKey: string
  // The title's function, lowercased ('' when none).
  titleFunction: string
  // The job's level on the calibrated scale (null when unknown).
  levelRank: number | null
  // The same, widened by the job's level flex (level-flex.ts); equal to levelRank with none.
  levelRankLo: number | null
  levelRankHi: number | null
  workType?: WorkType
}
const factsByRow = new WeakMap<BoardRankRow, RowFacts>()
// Company names repeat (~55k distinct over the board): normalized once per name. Every
// light row is counted per company, so this runs for the whole board on a cold instance.
const COMPANY_KEYS_MAX = 200_000
const companyKeys = new Map<string, string>()
function companyKey(name: string | null): string {
  if (!name) return ''
  let key = companyKeys.get(name)
  if (key === undefined) {
    if (companyKeys.size >= COMPANY_KEYS_MAX) companyKeys.clear()
    companyKeys.set(name, (key = normalizeOrgName(name)))
  }
  return key
}
function rowFacts(p: BoardRankRow): RowFacts {
  let f = factsByRow.get(p)
  if (!f) {
    const levelRank = calibratedLevelRank(p.targetLevel ?? candidateScaleLevel(p.level) ?? inferLevelFromTitle(p.title), null)
    // Level flex (level-flex.ts) on the calibrated scale; a recruiter-set target level has none.
    const range = p.targetLevel
      ? null
      : flexRungRange(p.level, jobLevelFlex({ ...p, companySizeBand: boardCompanySizeBand(p.companyName) }))
    const at = (rung: string | undefined) => (rung ? calibratedLevelRank(candidateScaleLevel(rung), null) : null) ?? levelRank
    f = {
      company: companyKey(p.companyName),
      titleKey: p.title.trim().toLowerCase(),
      titleFunction: (inferFunctionFromTitle(p.title) ?? '').toLowerCase(),
      levelRank,
      levelRankLo: range ? at(range.low) : levelRank,
      levelRankHi: range ? at(range.high) : levelRank,
    }
    factsByRow.set(p, f)
  }
  return f
}
function workTypeOf(p: BoardRankRow): WorkType {
  const f = rowFacts(p)
  // keepRelevant already dropped internships; 'contract' only satisfies the type.
  if (!f.workType) f.workType = memberWorkType({ title: p.title, employmentType: p.employmentType }) ?? 'contract'
  return f.workType
}

// Live jobs per company over one light-row array — the same for every member, so
// kept per array (the shared board's subsets live for the cache minute).
const companyCountsByRows = new WeakMap<BoardRankRow[], Map<string, number>>()
function companyCounts(light: BoardRankRow[]): Map<string, number> {
  let counts = companyCountsByRows.get(light)
  if (!counts) {
    counts = new Map()
    for (const p of light) {
      // Not rowFacts: that works out every fact, and only the jobs a member could see need them.
      const company = companyKey(p.companyName)
      if (company) counts.set(company, (counts.get(company) ?? 0) + 1)
    }
    companyCountsByRows.set(light, counts)
  }
  return counts
}

/** Board views: everything, posted in the last 72 hours, or low competition only. */
export type BoardView = 'all' | 'fresh' | 'low_competition'

/** Jobs posted (or, with no posting date, imported) in the last 72 hours. */
export function postedWithinWhere(hours: number): Prisma.ExclusiveJobPostingWhereInput {
  const since = new Date(Date.now() - hours * 3_600_000)
  return { OR: [{ postedAt: { gte: since } }, { postedAt: null, createdAt: { gte: since } }] }
}

export interface BoardShortlist {
  /** Full rows of the best-fitting jobs the candidate can open, best first. */
  open: ExclusiveJobPosting[]
  /** Always empty now: every member sees every job (owner's rule, 2026-10-16). Kept so callers need no change. */
  locked: ExclusiveJobPosting[]
  openTotal: number
  lockedTotal: number
  /** Good-or-better fits the candidate can open, across the whole board: posted in the last 72 hours / low competition. */
  freshOpenTotal: number
  lowCompetitionOpenTotal: number
  /** Live board jobs per company (normalizeOrgName key), across the whole board. Shared between requests — read only. */
  countByCompany: ReadonlyMap<string, number>
  /** Jobs the candidate can open, per work type (work-type.ts), before the type filter; zeros unless workTypes was passed. */
  countByWorkType: Record<WorkType, number>
  /**
   * Search breadth (search-breadth.ts): the breadth applied (null = not narrowed: no
   * basis, or turned off), jobs each breadth would show (open + locked, every other
   * filter applied), and the member's classifier for the reason labels.
   */
  breadth: {
    applied: Breadth | null
    narrowTotal: number
    wideTotal: number
    /** Jobs relevant on every criterion (relevance.ts), before the market tier and the display cap. */
    relevantTotal: number
    /** The member's whole market (relevant in their own industries, their full level window) when this call saw only a date window of it; else relevantTotal. Null without breadth. */
    marketSize: number | null
    /** The market tier applied (relevance.ts MARKET_TIERS key); null = no breadth. */
    marketTier: string | null
    /** Wide's one-relaxed extras shown. */
    extrasTotal: number
    /** "Show more good matches": the next good matches by fit (ids, open jobs only), paged in on request. */
    goodMoreIds: string[]
    /** Narrow was short of the band, so it widened with bridge jobs (shown after the strong matches). */
    autoWidened: boolean
    /** Jobs shown that need a bridge, and the criterion each relaxes. */
    bridges: ReadonlyMap<string, BridgeInfo>
    classifier: BreadthClassifier | null
  }
  /** What the member's dismissals changed (job-dismiss.ts): jobs left out, and the rules, for "Because you passed on …". */
  dismiss: { hidden: number; rules: DismissRules | null }
  /** The list was ranked from part of the board (board-quick.ts): more jobs may match, so its totals are "at least". */
  partial?: boolean
  /** For each of opts.views: the jobs the board would show with that view (openTotal). */
  keptCounts: Record<string, number>
  /** Jobs each source view would show (job-source.ts); empty when the source gate is off. */
  sourceCounts: Record<string, number>
}

/**
 * The board holds tens of thousands of jobs, so a candidate's view is a
 * shortlist: every live job is ranked by fit on its light fields (no
 * description — the heavy column), and only the best `size` per side
 * (open / locked) are loaded in full. Callers then score those exactly,
 * with description and company size, which is also what keeps the
 * company-size lookup (an LLM call the first time a company is seen)
 * bounded to the jobs actually shown.
 *
 * fitScoring: which fit scorer ranks the jobs — 'v2' (default, the board)
 * or 'legacy', the pre-v2 logic the emails stay on until the owner flips
 * FIT_SCORING_V2_FOR_EMAILS (see email-fit-scoring.ts).
 */
export async function loadBoardShortlist(opts: {
  candidate: FitCandidate
  isCandidatePlus: boolean
  where?: Prisma.ExclusiveJobPostingWhereInput
  size?: number
  view?: BoardView
  fitScoring?: FitScoringVersion
  /** Include mid-level (MID_IC) jobs. Off by default — every email path relies on that (mid-level.ts). */
  includeMidLevel?: boolean
  /** Include early-career (ENTRY_IC, EARLY_IC) jobs. Off by default — every email path relies on that. */
  includeEarlyCareer?: boolean
  /**
   * The ladder window to show (career-stage.ts). Omitted: the candidate's own
   * stage window (their stage, one up, one down), or every stage with no candidate.
   * An explicit seniority-filter choice passes ALL_STAGES_WINDOW and its own where.
   */
  stageWindow?: StageWindow
  /** One-board work types to keep; omitted keeps every type (emails, reports). */
  workTypes?: WorkType[]
  /**
   * Only jobs posted (or, with no posting date, imported) in the last this-many
   * hours — postedWithinWhere, answered from the shared board in memory. With a
   * level-only where (or none); see loadLightBoardRows.
   */
  postedWithinHours?: number
  /**
   * Only jobs this keeps (the board's "Great pay" / "Great benefits" filters,
   * great-employers.ts). Applied before everything else, so every total —
   * including the per-work-type counts — is over the kept jobs. Omitted keeps all.
   */
  keep?: (p: BoardRankRow) => boolean
  /** Board search (board-search-index.ts): relevance tier per job (0 best), null drops it. Board only — never the emails. */
  relevance?: (p: BoardRankRow) => number | null
  /** Board sort; omitted or 'best' is the fit order (within relevance tiers when searching). */
  sort?: BoardSort
  /** Jobs per company before the rest are held back (default PER_COMPANY); a company: search lifts it. */
  perCompany?: number
  /**
   * Employer sectors to leave out (employer-sector.ts). Omitted: the member's own
   * saved choice (candidate.hiddenEmployerSectors) — so every email path, which
   * passes the member's profile, never includes a sector they turned off.
   */
  hiddenSectors?: readonly string[]
  /**
   * Search breadth (search-breadth.ts). Omitted: Narrow unless the member chose Wide —
   * what every job email gets. The board passes boardBreadthFor (URL, saved, stage
   * default); 'off' shows every job in the window (a pivot path, an explicit function).
   */
  breadth?: Breadth | 'off'
  /** Rank by breadth and label, but keep jobs neither breadth would show (a search: the member asked for them). */
  breadthKeepUnmatched?: boolean
  /** A short Narrow auto-widens with bridge jobs up to this many (relevance.ts AUTO_WIDEN_FILL by default). */
  autoWidenTo?: number
  /**
   * Load one level beyond the member's window for the seniority ring. Default: on when the
   * window is the member's own (stageWindow omitted); the board passes its own choice.
   */
  seniorityRing?: boolean
  /**
   * A choice of views on top of `keep` (the board's AI / Non-AI / All buttons): the board shows
   * `current`, and keptCounts says how many jobs each view would show (null keep = every job).
   * Each other view is one more ranking pass over the rows already in memory, no database read.
   */
  views?: { current: string; keeps: Record<string, ((p: BoardRankRow) => boolean) | null> }
  /**
   * The source gate (job-source.ts): "From employers" / "Employers and recruiters". Applied with `keep`
   * and `views`; sourceCounts says how many jobs each source view would show, in memory, no read.
   */
  sourceViews?: { current: string; keeps: Record<string, (p: BoardRankRow) => boolean> }
  /**
   * The welcome lift (posting-signals.ts): jobs this returns true for rank first WITHIN the same fit
   * level and breadth rank — a tie-break, never a new job in the window (the level gate is applied first).
   * The board passes it for members changing careers or early in their career.
   */
  lift?: (p: BoardRankRow) => boolean
  /** A member is waiting on the page: a cold instance answers from the last board snapshot, up to a day old, and refreshes behind it. Never the emails. */
  staleOk?: boolean
  /**
   * The jobs to rank, instead of the whole board: a few thousand read for this member (board-quick.ts), with their occupations. Every
   * total is then over those jobs, so the caller sets `partial` when more may match. For a server that holds no board.
   */
  rowsFrom?: (levelWhere: Prisma.ExclusiveJobPostingWhereInput) => Promise<{ rows: BoardRankRow[]; occupations: JobOccupations }>
}): Promise<BoardShortlist> {
  // Only relevant jobs reach a member: not confidently outside the US, and not a
  // listing that looks evergreen or fake (see ghost-risk.ts). Excluded rows are kept
  // in the database — this filters the view, it deletes nothing — and the board
  // totals below are computed over what is kept, so they match what is shown.
  // The level window is part of the filter (and so of the light-row cache key).
  const window = opts.stageWindow ?? (opts.candidate ? memberStageWindow(opts.candidate) : ALL_STAGES_WINDOW)
  const breadth = opts.breadth ?? (opts.candidate ? emailBreadthFor(opts.candidate) : 'off')
  // The seniority ring (relevance.ts): with breadth on and the member's own window, load one
  // level beyond it each side; jobs out there only show as that ring's bridge jobs.
  const seniorityRing = breadth !== 'off' && !!opts.candidate && (opts.seniorityRing ?? opts.stageWindow === undefined)
  const rowsWindow = seniorityRing ? { lo: Math.max(0, window.lo - 1), hi: Math.min(CAREER_STAGES.length - 1, window.hi + 1) } : window
  const levelWhere = boardLevelWindowWhere(opts.where, { window: rowsWindow, includeMidLevel: opts.includeMidLevel, includeEarlyCareer: opts.includeEarlyCareer })
  const hidden = opts.hiddenSectors ?? (opts.candidate as { hiddenEmployerSectors?: string[] | null } | null)?.hiddenEmployerSectors ?? []
  const inSector = sectorKeep(hidden)
  const baseKeep = inSector && opts.keep ? (p: BoardRankRow) => inSector(p) && opts.keep!(p) : (inSector ?? opts.keep)
  const withView = (view: ((p: BoardRankRow) => boolean) | null | undefined) =>
    view && baseKeep ? (p: BoardRankRow) => baseKeep(p) && view(p) : (view ?? baseKeep)
  const sourceKeepFor = (name: string) => opts.sourceViews?.keeps[name]
  const withSource = (v: ((p: BoardRankRow) => boolean) | null | undefined, name: string) => {
    const src = sourceKeepFor(name)
    return src && v ? (p: BoardRankRow) => v(p) && src(p) : (v ?? src)
  }
  const keep = withSource(withView(opts.views?.keeps[opts.views.current]), opts.sourceViews?.current ?? '')
  // The member's classifier loads alongside the board (cold: the job-occupation read runs in parallel).
  const candidateId = (opts.candidate as { id?: string | null } | null)?.id ?? null
  const t0 = Date.now()
  const lap: Record<string, number> = {}
  const timed = <T,>(name: string, p: Promise<T>) => p.finally(() => (lap[name] = Date.now() - t0))
  const given = opts.rowsFrom?.(levelWhere)
  const givenOccupations = given?.then((g) => g.occupations)
  givenOccupations?.catch(() => {}) // `rows` below fails with the same error
  const [light, classifier, dismissRules] = await Promise.all([
    timed('rows', given ? given.then((g) => g.rows) : loadLightBoardRows(levelWhere, opts.postedWithinHours, opts.staleOk)),
    breadth === 'off' ? null : timed('classifier', loadBreadthClassifier(opts.candidate, givenOccupations)).catch((error) => {
      console.error('Search breadth unavailable, showing the whole window:', error)
      return null
    }),
    // Dismissals (job-dismiss.ts) apply everywhere a member's jobs are picked: board and emails.
    loadDismissRules(candidateId, undefined, givenOccupations).catch((error) => {
      console.error('Dismiss preferences unavailable:', error)
      return null
    }),
    // Employer sizes for the level flex (level-flex.ts), registered before ranking.
    // Fail-soft: an unknown size never moves a level.
    loadBoardCompanySizes()
      .then(setBoardCompanySizes)
      .catch((error) => console.error('Company sizes unavailable, no level flex by size:', error)),
  ])
  // An email's date window sees only part of the member's market: the market tier is set
  // from their whole window instead, so big markets get fewer, better jobs everywhere.
  const windowed = opts.postedWithinHours !== undefined || (splitBoardWhere(opts.where)?.windows.length ?? 0) > 0
  const marketSize =
    classifier && windowed
      ? countRelevant(await loadLightBoardRows(boardLevelWindowWhere(undefined, { window, includeMidLevel: opts.includeMidLevel, includeEarlyCareer: opts.includeEarlyCareer })), classifier.placeFresh)
      : undefined
  lap.inputs = Date.now() - t0
  // Years fit (owner, 2026-10-19): an in-window job asking far more — or far fewer — years
  // than the member has (email-level-fit.ts) ranks after the jobs that fit, never hidden.
  // Ranked over a few more rows than shown, so a demoted job makes room for the next good one.
  // Only the fit order (no explicit sort, no search tiers) and only with a member.
  const size = opts.size ?? 300
  const demoteYears = !!opts.candidate && (!opts.sort || opts.sort === 'best') && !opts.relevance
  const rankWith = (keepRow: typeof keep) =>
    rankBoardRows(light, {
      ...opts,
      size: demoteYears ? size + Math.min(size, YEARS_DEMOTE_BUFFER) : opts.size,
      keep: keepRow,
      place: classifier?.place,
      breadth: breadth === 'off' ? undefined : breadth,
      dismiss: dismissRules ?? undefined,
      marketSize,
      levelWindow: seniorityRing ? window : undefined,
    })
  const ranked = rankWith(keep)
  lap.ranked = Date.now() - t0
  // The other views' counts (the board's AI / Non-AI / All buttons): same rows, no read.
  const keptCounts: Record<string, number> = {}
  for (const [name, view] of Object.entries(opts.views?.keeps ?? {})) {
    keptCounts[name] = name === opts.views!.current ? ranked.openTotal : rankWith(withView(view)).openTotal
  }
  if (opts.views) lap.viewCounts = Date.now() - t0
  const sourceCounts: Record<string, number> = {}
  for (const name of Object.keys(opts.sourceViews?.keeps ?? {})) {
    sourceCounts[name] = name === opts.sourceViews!.current ? ranked.openTotal : rankWith(withSource(withView(opts.views?.keeps[opts.views.current]), name)).openTotal
  }
  const full = new Map(
    // Descriptions are stored whole; the board's cards and fit checks get the ~1,000-character
    // excerpt they were built on, so the page payload stays the size it was.
    (await prisma.exclusiveJobPosting.findMany({ where: { id: { in: [...ranked.openIds, ...ranked.lockedIds] } } })).map((p) => [p.id, { ...p, description: excerptOf(p.description) }])
  )
  const inOrder = (ids: string[]) => ids.map((id) => full.get(id)).filter((p): p is ExclusiveJobPosting => !!p)
  lap.total = Date.now() - t0
  // A slow shortlist (a cold instance, a board reload) says where the time went, in Vercel's logs.
  if (lap.total >= SLOW_SHORTLIST_MS) {
    console.log('[board-timing]', JSON.stringify({ ...lap, jobs: light.length }))
    // Also as an event, so a slow Find a job load can be read back afterwards (Vercel's logs only stream live).
    captureServerEvent(candidateId ?? 'system', 'board_shortlist_slow', { ...lap, jobs: light.length, quick: !!given, views: Object.keys(opts.views?.keeps ?? {}).length, sourceViews: Object.keys(opts.sourceViews?.keeps ?? {}).length })
  }

  let open = inOrder(ranked.openIds)
  if (demoteYears) open = demoteYearsMismatch(opts.candidate as Parameters<typeof emailLevelFit>[0], open, size)

  return {
    open,
    locked: inOrder(ranked.lockedIds),
    openTotal: ranked.openTotal,
    lockedTotal: ranked.lockedTotal,
    freshOpenTotal: ranked.freshOpenTotal,
    lowCompetitionOpenTotal: ranked.lowCompetitionOpenTotal,
    countByCompany: ranked.countByCompany,
    countByWorkType: ranked.countByWorkType,
    breadth: {
      applied: classifier && breadth !== 'off' && !opts.breadthKeepUnmatched ? breadth : null,
      narrowTotal: ranked.narrowTotal,
      wideTotal: ranked.wideTotal,
      relevantTotal: ranked.relevantTotal,
      marketSize: classifier ? (marketSize ?? ranked.relevantTotal) : null,
      marketTier: ranked.marketTier,
      extrasTotal: ranked.extrasTotal,
      goodMoreIds: ranked.goodMoreIds,
      autoWidened: ranked.autoWidened,
      bridges: ranked.bridges,
      classifier,
    },
    dismiss: { hidden: ranked.dismissedHidden, rules: dismissRules },
    keptCounts,
    sourceCounts,
  }
}

/**
 * The board query's level window: the stage window's rungs (jobs with no level
 * always stay in), less mid-level (MID_IC) and early-career (ENTRY_IC, EARLY_IC)
 * jobs unless asked for. Part of the light-row filter and so of its cache key.
 */
export function boardLevelWindowWhere(
  where: Prisma.ExclusiveJobPostingWhereInput | undefined,
  opts: { window?: StageWindow; includeMidLevel?: boolean; includeEarlyCareer?: boolean } = {}
): Prisma.ExclusiveJobPostingWhereInput {
  const exclude = [...(opts.includeMidLevel ? [] : MID_LEVEL_RUNGS), ...(opts.includeEarlyCareer ? [] : EARLY_CAREER_RUNGS)]
  return { AND: [where ?? {}, stageWindowWhere(opts.window ?? ALL_STAGES_WINDOW, exclude)] }
}

export type BoardRankRow = LightRow

/**
 * Every live job in a member's own level window (mid-level and early-career rungs included),
 * from the shared in-memory board: what their market size and the personalization read-backs
 * (src/lib/personalization/match-compute.ts) count over.
 */
export async function loadMemberMarketRows(candidate: FitCandidate & StageMemberLike, window?: StageWindow): Promise<BoardRankRow[]> {
  return loadLightBoardRows(boardLevelWindowWhere(undefined, { window: window ?? memberStageWindow(candidate), includeMidLevel: true, includeEarlyCareer: true }))
}
type StageMemberLike = Parameters<typeof memberStageWindow>[0]

/**
 * Loads the shared board (every live job, early-career rungs included) and the job-occupation maps into this
 * instance's memory, ahead of the first member who needs a count. Onboarding calls it while a résumé is uploaded and
 * read, so the job count on the next steps does not pay for a cold load. Both loads are shared and deduplicated, so
 * calling it again, or while a member's own request is loading them, costs nothing.
 */
export async function warmSharedBoard(): Promise<void> {
  await Promise.all([loadSharedBoard(true), loadJobSocs()])
}

/** Jobs relevant on every criterion in their own industries (no fit needed): the member's market size for its tier. */
export function countRelevant(rows: BoardRankRow[], place: (p: BoardRankRow) => BreadthPlacement | null): number {
  let n = 0
  for (const p of rows) {
    const placed = place(p)
    if (placed && ringOf(placed.crit, { strongFit: false, stage: 0 }) === 0) n++
  }
  return n
}

/** A bridge job: the ring it came from (relevance.ts RINGS), its kind, and what brought it in. */
export interface BridgeInfo {
  ring: number
  kind: Relaxed
  notes: string[]
}

/**
 * The fit order with years mismatches last (email-level-fit.ts years_far / years_overqualified):
 * stable within each part, cut to `size`. Pure; exported for tests.
 */
export function demoteYearsMismatch<T extends { level: string | null; description?: string | null }>(
  member: Parameters<typeof emailLevelFit>[0],
  jobs: T[],
  size: number
): T[] {
  const fits: T[] = []
  const later: T[] = []
  for (const p of jobs) (emailLevelFit(member, p).startsWith('years_') ? later : fits).push(p)
  return [...fits, ...later].slice(0, size)
}

/** Extra rows ranked past the shown size, so years-demoted jobs make room for the next good fit. */
export const YEARS_DEMOTE_BUFFER = 30
/** Rank of a job a search kept that neither breadth would show (after every breadth kind). */
const MATCH_RANK_UNMATCHED = 9
/** "Show more good matches": at most this many more ids, paged in on request (never by default). */
export const GOOD_MORE_MAX = 450
/** Rows one "Show more good matches" page loads. */
export const GOOD_MORE_PAGE = 20

/** The ranking step of loadBoardShortlist, pure — no database. Exported for tests and analysis. */
export function rankBoardRows(
  light: BoardRankRow[],
  opts: {
    candidate: FitCandidate
    isCandidatePlus: boolean
    size?: number
    view?: BoardView
    fitScoring?: FitScoringVersion
    now?: Date
    workTypes?: WorkType[]
    keep?: (p: BoardRankRow) => boolean
    relevance?: (p: BoardRankRow) => number | null
    sort?: BoardSort
    perCompany?: number
    /** Search breadth: each job's place (search-breadth-server.ts); null = on neither board. Omitted: no breadth. */
    place?: (p: BoardRankRow) => BreadthPlacement | null
    breadth?: Breadth
    breadthKeepUnmatched?: boolean
    /** Auto-widen a short Narrow up to this many jobs (emails pass their own count). Default AUTO_WIDEN_FILL. */
    autoWidenTo?: number
    /**
     * The member's relevant-job count for the market tier (relevance.ts MARKET_TIERS), when
     * this call sees only part of it (an email's date window). Omitted: this call's own count.
     */
    marketSize?: number
    /** What the member's dismissals taught the board (job-dismiss.ts): jobs to leave out, and a rank penalty. */
    dismiss?: DismissRules
    /** The member's own level window: jobs one level beyond it are the seniority ring. Omitted: every row is in. */
    levelWindow?: StageWindow
    /** Welcome lift: a tie-break within the same fit level (see loadBoardShortlist). */
    lift?: (p: BoardRankRow) => boolean
  }
) {
  const defaultSize = opts.size ?? 300
  const fitBucket = boardListingFitBucketScorerFor(opts.fitScoring ?? 'v2', opts.candidate)
  const countByCompany = companyCounts(light)
  // Within a fit level, roles nearest the candidate's own level come first
  // (a Director sees Director roles before Manager ones), then newest…
  const candidateLevel =
    opts.candidate.levelRankScore ?? calibratedLevelRank(opts.candidate.highestLevelReached, null)
  // …and, before level, roles in the candidate's own function.
  const functions = new Set(
    [opts.candidate.primaryFunction, opts.candidate.secondaryFunction].filter(Boolean).map((f) => f!.trim().toLowerCase())
  )
  type Entry = {
    id: string
    rank: number
    offFunction: number
    crowd: number
    gap: number
    at: number
    company: string
    title: string
    rel: number
    posted: number
    pay: number
    /** Breadth rank: relevant kinds 0-3, Wide's one-relaxed extras 4-6, kept-but-unmatched 9 (0 with no breadth). */
    cls: number
    /** Learned from the member's dismissals (job-dismiss.ts): higher ranks lower. 0 = none. */
    pen: number
    /** Welcome lift (posting-signals.ts): 0 = lifted, 1 = not. Only breaks ties within a fit level. */
    lift: number
    canOpen: boolean
    fresh: boolean
    low: boolean
    workType: WorkType | null
    placed: BreadthPlacement | null | undefined
    /** Relevance ring (relevance.ts RINGS): 0 = relevant on every criterion; null = none reaches it. */
    ring: number | null
    /** What brought a ring job in ("45 mi away", "one level up"). */
    notes: string[]
  }
  const now = opts.now ?? new Date()
  const typeFilter = opts.workTypes && opts.workTypes.length > 0 ? new Set(opts.workTypes) : null
  const breadthOn = !!opts.place && !!opts.breadth
  const selecting = breadthOn && !opts.breadthKeepUnmatched

  // Pass 1 (cheap, memoised per row for this member): the jobs that could show at all —
  // relevant on every criterion (relevance.ts), or missing exactly one Wide may relax.
  const candidates: { p: BoardRankRow; placed: BreadthPlacement | null | undefined }[] = []
  let dismissedHidden = 0
  for (const p of light) {
    if (opts.keep && !opts.keep(p)) continue
    if (opts.dismiss?.hidden(p)) {
      dismissedHidden++
      continue
    }
    const placed = breadthOn ? opts.place!(p) : undefined
    if (selecting && !placed) continue
    candidates.push({ p, placed })
  }

  // Pass 2: fit and the rest of the ranking facts, for those jobs only.
  const entries: Entry[] = []
  // Level relative to the member's own window: inside, one level beyond (the seniority ring), or farther.
  const levelWindow = opts.levelWindow
  const stageOf = (level: string | null): { stage: 0 | 1 | 2; direction: 'up' | 'down' | null } => {
    if (!levelWindow) return { stage: 0, direction: null }
    const st = stageOfRung(level)
    if (!st) return { stage: 0, direction: null }
    const i = CAREER_STAGES.indexOf(st)
    if (i >= levelWindow.lo && i <= levelWindow.hi) return { stage: 0, direction: null }
    if (i === levelWindow.hi + 1) return { stage: 1, direction: 'up' }
    if (i === levelWindow.lo - 1) return { stage: 1, direction: 'down' }
    return { stage: 2, direction: null }
  }
  for (const { p, placed } of candidates) {
    const rel = opts.relevance ? opts.relevance(p) : 0
    if (rel === null) continue
    const fitRank = FIT_BUCKET_SORT_RANK[fitBucket(p)]
    let ring: number | null = null
    let notes: string[] = []
    if (placed) {
      const lvl = stageOf(p.level)
      ring = ringOf(placed.crit, { strongFit: fitRank === 0, stage: lvl.stage })
      if (ring !== null && ring > 0) notes = ringNotes(placed.crit, { strongFit: fitRank === 0, stageDirection: lvl.direction })
    }
    if (selecting && ring === null) continue
    const workType = typeFilter ? workTypeOf(p) : null
    const facts = rowFacts(p)
    const company = facts.company
    const competition = scoreCompetition(p, countByCompany.get(company) ?? 0, now).level
    entries.push({
      id: p.id,
      company,
      title: facts.titleKey,
      rank: fitRank,
      crowd: COMPETITION_SORT_RANK[competition],
      offFunction: functions.has(facts.titleFunction) ? 0 : 1,
      gap: calibratedLevelDistanceToRange(candidateLevel, facts.levelRankLo, facts.levelRankHi),
      at: p.createdAt.getTime(),
      rel,
      posted: (p.postedAt ?? p.createdAt).getTime(),
      pay: annualPayForSort(p.salaryMin, p.salaryMax) ?? -1,
      cls: placed === undefined ? 0 : placed === null || ring === null ? MATCH_RANK_UNMATCHED : ring === 0 ? placed.rank : 4 + ring,
      pen: opts.dismiss ? opts.dismiss.penalty(p) : 0,
      lift: opts.lift && opts.lift(p) ? 0 : 1,
      canOpen: true, // every member sees every job (owner's rule, 2026-10-16): `locked` is always empty
      fresh: isFresh(p, now),
      low: competition === 'low',
      workType,
      placed,
      ring,
      notes,
    })
  }

  // Selection (relevance.ts): the strict relevant set, the market tier's fit bar on it,
  // Narrow's best NARROW_SHOW.max by fit (the rest page in as "more good matches"), and
  // Wide's few one-relaxed extras with their bridges.
  const byFit = (a: Entry, b: Entry) => a.rank - b.rank || a.pen - b.pen || a.lift - b.lift || a.gap - b.gap || a.crowd - b.crowd || b.at - a.at
  const typeOk = (e: Entry) => !typeFilter || (e.workType !== null && typeFilter.has(e.workType))
  let selected: Entry[] = entries
  let relevantTotal = 0
  let narrowTotal = 0
  let wideTotal = 0
  let goodMoreIds: string[] = []
  let marketTierKey: MarketTier['key'] | null = null
  let extrasTotal = 0
  let autoWidened = false
  const bridges = new Map<string, BridgeInfo>()
  const capByType = new Map<WorkType, number>()
  if (selecting) {
    const relevantAll = entries.filter((e) => e.ring === 0)
    for (const e of relevantAll) if (e.workType && e.canOpen) capByType.set(e.workType, (capByType.get(e.workType) ?? 0) + 1)
    const relevant = relevantAll.filter(typeOk)
    relevantTotal = relevant.length
    let tierIdx = MARKET_TIERS.indexOf(marketTierFor(opts.marketSize ?? relevant.length))
    const passes = (e: Entry, t: MarketTier) =>
      e.rank <= t.maxFitRank && (!t.requireIndustryAndStage || (e.placed!.crit.industry === 'own' && e.placed!.sameStage))
    let good = relevant.filter((e) => passes(e, MARKET_TIERS[tierIdx]))
    // The bar never leaves Narrow under its minimum while easier tiers would fill it.
    while (good.length < NARROW_SHOW.min && tierIdx > 0) {
      tierIdx--
      good = relevant.filter((e) => passes(e, MARKET_TIERS[tierIdx]))
    }
    marketTierKey = MARKET_TIERS[tierIdx].key
    good.sort(byFit)
    const narrowSel = good.slice(0, NARROW_SHOW.max)
    goodMoreIds = good.slice(NARROW_SHOW.max, NARROW_SHOW.max + GOOD_MORE_MAX).filter((e) => e.canOpen).map((e) => e.id)
    const full = good.length >= NARROW_SHOW.min
    // A small strict market widens on its own (owner's rule), ring by ring in a fixed order —
    // geography, similar industries, similar functions, one level beyond — until the band fills.
    // Wide goes the same rings up to its cap; when Narrow is already full it adds only strong fits.
    autoWidened = opts.breadth === 'narrow' && !full
    const cap = full
      ? WIDE_EXTRAS_WHEN_FULL
      : Math.max(0, (autoWidened ? Math.max(NARROW_SHOW.min, opts.autoWidenTo ?? AUTO_WIDEN_FILL) : WIDE_TOTAL_WHEN_SHORT) - narrowSel.length)
    const pool = entries.filter((e) => typeOk(e) && (e.ring ?? 0) > 0 && (full ? e.rank === 0 : e.rank <= WIDE_SHORT_MAX_FIT_RANK))
    const extras: Entry[] = []
    for (let r = 1; r < RINGS.length && extras.length < cap; r++) {
      const ring = pool.filter((e) => e.ring === r).sort((a, b) => Number(a.rank > 1) - Number(b.rank > 1) || byFit(a, b))
      extras.push(...ring.slice(0, cap - extras.length))
      if (autoWidened && narrowSel.length + extras.length >= NARROW_SHOW.min) break
    }
    extrasTotal = extras.length
    narrowTotal = narrowSel.length
    wideTotal = narrowSel.length + extras.length
    for (const e of extras) bridges.set(e.id, { ring: e.ring!, kind: ringKind(e.ring!), notes: e.notes })
    selected = opts.breadth === 'narrow' && !autoWidened ? narrowSel : [...narrowSel, ...extras]
  } else {
    selected = entries.filter(typeOk)
  }

  // What the type chips and prompts count: the selection (the chips capped at what a mode can show).
  const countByWorkType: Record<WorkType, number> = { full_time: 0, part_time: 0, contract: 0, advisory: 0 }
  if (typeFilter) {
    if (selecting) {
      const cap = opts.breadth === 'narrow' ? NARROW_SHOW.max : NARROW_SHOW.max + WIDE_EXTRAS_WHEN_FULL
      for (const [t, n] of capByType) countByWorkType[t] = Math.min(n, cap)
    } else {
      for (const e of entries) if (e.workType && e.canOpen && (e.placed !== null || opts.breadthKeepUnmatched)) countByWorkType[e.workType]++
    }
  }
  let freshOpenTotal = 0
  let lowCompetitionOpenTotal = 0
  const open: Entry[] = []
  const locked: Entry[] = []
  for (const e of selected) {
    // The prompts count only jobs that fit (strong or good).
    if (e.canOpen && e.fresh && e.rank <= 1) freshOpenTotal++
    if (e.canOpen && e.low && e.rank <= 1) lowCompetitionOpenTotal++
    if (opts.view === 'fresh' && !e.fresh) continue
    if (opts.view === 'low_competition' && !e.low) continue
    // Everyone can open everything except employer / recruiter exclusives.
    if (e.canOpen) open.push(e)
    else locked.push(e)
  }

  // Best fit first, then own function, least competition, nearest level,
  // newest — but one listing per
  // title per company (big employers post the same role in dozens of
  // places) and at most PER_COMPANY per company, so one employer can't fill
  // the whole list. If that leaves room, the held-back ones fill it.
  const best = (list: Entry[], size = defaultSize) => {
    const fit = (a: Entry, b: Entry) =>
      a.cls - b.cls || a.pen - b.pen || a.rank - b.rank || a.lift - b.lift || a.offFunction - b.offFunction || a.crowd - b.crowd || a.gap - b.gap || b.at - a.at
    // Search: newest / highest pay first, or relevance tier then fit. No search: fit, as always.
    const sorted = list.sort(
      opts.sort === 'newest'
        ? (a, b) => b.posted - a.posted || fit(a, b)
        : opts.sort === 'pay'
          ? (a, b) => b.pay - a.pay || fit(a, b)
          : opts.relevance
            ? (a, b) => a.rel - b.rel || fit(a, b)
            : fit
    )
    const perCompanyCap = opts.perCompany ?? PER_COMPANY
    const picked: string[] = []
    const heldBack: string[] = []
    const seenTitles = new Set<string>()
    const perCompany = new Map<string, number>()
    for (const e of sorted) {
      if (picked.length >= size) break
      const titleKey = `${e.company}|${e.title}`
      if (seenTitles.has(titleKey)) continue
      seenTitles.add(titleKey)
      const n = perCompany.get(e.company) ?? 0
      if (e.company && n >= perCompanyCap) {
        if (heldBack.length < size) heldBack.push(e.id)
        continue
      }
      perCompany.set(e.company, n + 1)
      picked.push(e.id)
    }
    return [...picked, ...heldBack].slice(0, size)
  }

  return {
    openIds: best(open),
    lockedIds: best(locked),
    dismissedHidden,
    relevantTotal,
    marketTier: marketTierKey,
    extrasTotal,
    goodMoreIds,
    autoWidened,
    bridges,
    openTotal: open.length,
    lockedTotal: locked.length,
    freshOpenTotal,
    lowCompetitionOpenTotal,
    countByCompany,
    countByWorkType,
    narrowTotal,
    wideTotal,
  }
}
