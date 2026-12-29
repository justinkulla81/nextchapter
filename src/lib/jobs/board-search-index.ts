import 'server-only'
import { prisma } from '@/lib/prisma'
import { boardFingerprint, claimSnapshotRefresh, eachPart, inBackground, readManifest, REFRESH_GRACE_MS, snapshotsDisabled, snapshotUsable, writeSnapshot, yieldToRequests } from '@/lib/jobs/board-snapshot'
import { decodeFactsPart, encodeFactsPart, isFactsPart } from '@/lib/jobs/board-snapshot-codec'
import { heapBlockCount, heapRangeSql, heapRanges, type HeapRange } from '@/lib/db/heap-ranges'
import { canCarryForward, carryForward, changedJobIds, factsChangedSince, factsSince, idsToReplace } from '@/lib/jobs/facts-changes'
import type { Prisma } from '@prisma/client'
import { inferFunctionFromTitle } from '@/lib/jobs/infer-job-function'
import { statesFromLocation } from '@/lib/pay/market-pay'
import type { LightRow } from '@/lib/jobs/board-light-rows'
import { segmentMatcher, SEGMENT_INDUSTRY_CODES } from '@/lib/segments/defs'
import {
  isEmptyQuery,
  isSearchActive,
  matchPlace,
  termsMask,
  METROS,
  metroLabel,
  normalizeSearchText,
  parseLocationQuery,
  parseSearchQuery,
  workArrangementOf,
  type BoardSearchParams,
  type LocationQuery,
  type ParsedQuery,
  type PlaceDoc,
} from '@/lib/jobs/board-search'

// The board search's per-job index (see board-search.ts for the semantics).
//
// The shared board's light rows (board-light-rows.ts) carry title, company and
// location, but not industry, O*NET occupation, skills, work arrangement or the
// import's parsed city / states. Those come from one narrow read of the wide table
// (a few seconds on a cold instance), held per server instance and refreshed in
// the background (stale-while-revalidate). The board page starts that read in the
// background once its shortlist has loaded (warmSearchIndex), so by the time a
// member types a search the index is usually in; email paths never load it. A
// search never waits for it: until it is in, the search matches the light fields
// only (title, company, function, location text — boardSearchWith with no index)
// and the page says so. Jobs newer than the held copy are still searchable on
// their light fields.
//
// Memory: no object per job. The index is one id → position map plus small typed
// arrays pointing into tables of distinct, already-normalized values (22 industries,
// ~37k skill sets, ~8k cities…). Matching keeps no per-row state either: every
// distinct title / company / location is normalized once (memo maps), and a row is
// matched through a few map lookups.

const ARRANGEMENTS = [null, 'remote', 'hybrid', 'onsite'] as const

/** Per-job search facts, compact: position by id, then a table index per field (0 = none). */
export interface SearchIndex {
  pos: Map<string, number>
  industry: Uint16Array
  soc: Uint16Array
  skills: Uint32Array
  city: Uint16Array
  states: Uint16Array
  arrangement: Uint8Array
  /** Posting type (a table index; 'recruiter_search' marks a search firm's posting, which is in no industry list). */
  postingType: Uint8Array
  /** Distinct values, normalized (normalizeSearchText); index 0 is the empty value. */
  /** Title and company as of the load (a row edited since reads its own, see boardSearchWith). */
  title: Uint32Array
  /** The title's length at load: a row whose length differs was edited since, and reads its own title. */
  titleLength: Uint16Array
  company: Uint32Array
  tables: {
    title: string[]
    /** Each title's inferred function, normalized; filled on first use (null until then). */
    titleFunction: (string | null)[]
    company: string[]
    industry: string[]
    soc: string[]
    skills: string[]
    city: string[]
    states: (readonly string[])[]
    postingType: string[]
  }
  /** Companies on the board with live job counts, most jobs first. */
  companies: { name: string; norm: string; count: number }[]
  /** "City, ST" places with job counts, most jobs first. */
  cities: { label: string; norm: string; count: number }[]
  loadedMs: number
}

const FRESH_MS = 10 * 60_000
const STALE_MS = 60 * 60_000
/**
 * How old the shared snapshot may be and still serve an instance. The search-snapshots cron rewrites it every six hours, off members'
 * pages; past this age that cron has been failing for days (Job health emails about it) and a page's instance reads the database itself.
 * A job imported since the snapshot is still found by its title, company and location (the light fields). It was two hours, rebuilt by
 * whichever member's page found it stale: on 2026-12-28, after five quiet days, that rebuild (~250k changed jobs) ran beside the board,
 * the instance was killed for memory, and every page after it started cold.
 */
const SNAPSHOT_MAX_MS = 8 * 24 * 60 * 60_000
const SNAPSHOT_RETRY_MS = 1_000
/** An instance refreshing an index it already holds waits up to this long, then looks for another instance's snapshot before reading the database. */
const REFRESH_JITTER_MS = 20_000
/** Set while the load that is running refreshes an index this instance already holds (nobody is waiting on it). */
let refreshingHeld = false
let held: { at: number; index: Promise<SearchIndex>; value: SearchIndex } | null = null
let loading: Promise<SearchIndex> | null = null
/** How long a search waits for an index already loading before it takes the fast path. */
const SEARCH_WAIT_MS = 300

export interface FactsRow {
  id: string
  title: string
  companyName: string
  industry: string | null
  socTitle: string | null
  workArrangement: string | null
  locationCity: string | null
  locationState: string | null
  states: string | null
  skills: string | null
  postingType?: string | null
}

// Strings Prisma hands back can be slices of the whole ~75 MB query response, and
// keeping one slice keeps all of it. Anything the index keeps from a row is copied.
const ownCopy = (s: string) => Buffer.from(s, 'utf8').toString('utf8')

/** A table of distinct values: index 0 is "none". */
function table<T>(empty: T, key: (raw: string) => T) {
  const values: T[] = [empty]
  const at = new Map<string, number>()
  return {
    values,
    of(raw: string | null): number {
      if (!raw) return 0
      let i = at.get(raw)
      if (i === undefined) {
        i = values.length
        values.push(key(raw))
        at.set(raw, i)
      }
      return i
    },
  }
}

/**
 * Builds the index from fact rows, a page at a time: add() folds a page in and the caller drops it, so the 578k row objects never exist at
 * once (they were most of the memory a cold load needed, on top of the board's own rows, and ran instances out of memory). The per-job
 * columns are plain number arrays while it grows and become typed arrays in finish().
 */
export class IndexAccumulator {
  private n = 0
  private readonly pos = new Map<string, number>()
  private readonly industry: number[] = []
  private readonly soc: number[] = []
  private readonly title: number[] = []
  private readonly titleLength: number[] = []
  private readonly company: number[] = []
  private readonly skills: number[] = []
  private readonly city: number[] = []
  private readonly states: number[] = []
  private readonly arrangement: number[] = []
  private readonly postingType: number[] = []
  private readonly tTitle = table(' ', normalizeSearchText)
  private readonly tCompany = table(' ', normalizeSearchText)
  private readonly tIndustry = table(' ', normalizeSearchText)
  private readonly tSoc = table(' ', normalizeSearchText)
  private readonly tSkills = table(' ', normalizeSearchText)
  private readonly tCity = table(' ', normalizeSearchText)
  private readonly tPostingType = table('', (raw) => ownCopy(raw))
  private readonly tStates = table<readonly string[]>([], (v) => v.split(',').map((x) => ownCopy(x.trim().toUpperCase())).filter(Boolean))
  private readonly companyCounts = new Map<string, { name: string; count: number }>()
  private readonly cityCounts = new Map<string, number>()

  /** Jobs folded in so far. */
  get size(): number {
    return this.n
  }

  add(rows: readonly FactsRow[]): void {
    for (const r of rows) {
      // A job updated while the table is read in block ranges can come back twice (heap-ranges.ts): the first copy counts.
      if (this.pos.has(r.id)) continue
      this.pos.set(ownCopy(r.id), this.n++)
      this.industry.push(this.tIndustry.of(r.industry))
      this.soc.push(this.tSoc.of(r.socTitle))
      this.title.push(this.tTitle.of(r.title))
      this.titleLength.push(Math.min(r.title.length, 65_535))
      this.company.push(this.tCompany.of(r.companyName))
      this.skills.push(this.tSkills.of(r.skills))
      this.city.push(this.tCity.of(r.locationCity))
      this.states.push(this.tStates.of(r.states ?? r.locationState))
      this.postingType.push(this.tPostingType.of(r.postingType ?? null))
      this.arrangement.push(Math.max(0, ARRANGEMENTS.indexOf((r.workArrangement?.toLowerCase() ?? null) as (typeof ARRANGEMENTS)[number])))
      const co = normalizeSearchText(r.companyName).trim()
      if (co) {
        const c = this.companyCounts.get(co)
        if (c) c.count++
        else this.companyCounts.set(co, { name: ownCopy(r.companyName), count: 1 })
      }
      if (r.locationCity && r.locationState && !/[|\d]| - /.test(r.locationCity)) {
        const label = ownCopy(`${r.locationCity}, ${r.locationState.toUpperCase()}`)
        this.cityCounts.set(label, (this.cityCounts.get(label) ?? 0) + 1)
      }
    }
  }

  finish(loadedMs = 0): SearchIndex {
    const index: SearchIndex = {
      pos: this.pos,
      industry: Uint16Array.from(this.industry),
      soc: Uint16Array.from(this.soc),
      title: Uint32Array.from(this.title),
      titleLength: Uint16Array.from(this.titleLength),
      company: Uint32Array.from(this.company),
      skills: Uint32Array.from(this.skills),
      city: Uint16Array.from(this.city),
      states: Uint16Array.from(this.states),
      arrangement: Uint8Array.from(this.arrangement),
      postingType: Uint8Array.from(this.postingType),
      tables: {
        title: this.tTitle.values,
        titleFunction: [],
        company: this.tCompany.values,
        industry: this.tIndustry.values,
        soc: this.tSoc.values,
        skills: this.tSkills.values,
        city: this.tCity.values,
        states: this.tStates.values,
        postingType: this.tPostingType.values,
      },
      companies: [],
      cities: [],
      loadedMs,
    }
    index.tables.titleFunction = new Array(index.tables.title.length).fill(null)
    index.companies = [...this.companyCounts.entries()].map(([norm, c]) => ({ name: c.name, norm, count: c.count })).sort((a, b) => b.count - a.count)
    // One entry per place whatever its spelling ("NEW YORK, NY" / "New York, NY"),
    // labelled with its most common one; places with only a couple of jobs are left out.
    const places = new Map<string, { label: string; top: number; norm: string; count: number }>()
    for (const [label, count] of this.cityCounts) {
      const norm = normalizeSearchText(label.split(',')[0]).trim()
      const key = `${norm}|${label.slice(label.lastIndexOf(',') + 1).trim()}`
      const p = places.get(key)
      if (!p) places.set(key, { label, top: count, norm, count })
      else {
        p.count += count
        if (count > p.top) Object.assign(p, { label, top: count })
      }
    }
    index.cities = [...places.values()]
      .filter((p) => p.count >= 3)
      .map(({ label, norm, count }) => ({ label, norm, count }))
      .sort((a, b) => b.count - a.count)
    return index
  }
}

/** Builds the index from fact rows — exported for tests. */
export function buildSearchIndex(rows: FactsRow[], loadedMs = 0): SearchIndex {
  const acc = new IndexAccumulator()
  acc.add(rows)
  return acc.finish(loadedMs)
}

/** The live jobs matching `where`: one block range of the table (heap-ranges.ts) for a whole read, or the rows changed since a moment. */
/** What takes the facts as they are read: the index being built, or only a count (the cron). */
type FactsSink = Pick<IndexAccumulator, 'size' | 'add'>

async function readFacts(where: Prisma.Sql): Promise<FactsRow[]> {
  return prisma.$queryRaw<FactsRow[]>`
    SELECT "id", "title", "companyName", "industry", "socTitle", "workArrangement", "locationCity", "locationState",
      NULLIF(array_to_string("locationStates", ','), '') AS "states", NULLIF(array_to_string("skills", ' '), '') AS "skills",
      "postingType"
    FROM "ExclusiveJobPosting"
    WHERE ${where}
      AND "status" = 'approved' AND "archivedAt" IS NULL AND "institutionScopeId" IS NULL AND "distribution" <> 'EXCLUDED'
      AND ("expiresAt" IS NULL OR "expiresAt" > now())`
}

/** One page of the wide-table read behind the index: the live jobs in one block range of the table (heap-ranges.ts). */
const readFactsPage = (range: HeapRange): Promise<FactsRow[]> => readFacts(heapRangeSql(range))

/**
 * The last snapshot carried forward to now (facts-changes.ts): its rows less every job changed since it was read, plus the changed jobs
 * that are still live, read again. A few thousand rows where a whole read is ~530k. Nothing is fed to `acc` until every read is in, so a
 * failure leaves it empty for the whole read. Null when there is no base read whole within FACTS_FULL_READ_MS, or the changed rows can't
 * be read (column missing, too many): the caller reads the whole table. A change of expiresAt alone does not count as a change (the ATS
 * feed moves it on every re-sight), so a job that expired since stays in the facts, and one that was expired at the last whole read and
 * was extended since is missing from them, until the next whole read: the facts are looked up by id for jobs the board shows, and a job
 * missing from them is still searched on its light fields (title, company, location).
 */
async function carrySearchFacts(acc: FactsSink, encoded: unknown[] | null): Promise<{ fullAt: number; changed: number } | null> {
  const manifest = await readManifest('search-facts')
  const fullAt = manifest ? manifest.fullAt ?? manifest.at : 0
  if (!manifest || manifest.parts.length === 0 || !canCarryForward(fullAt)) return null
  const since = factsSince(manifest.at)
  const changed = await changedJobIds(since)
  if (!changed) return null
  const fresh = await readFacts(factsChangedSince(since))
  const replace = idsToReplace(changed, fresh)
  const pool = new Map<string, string>()
  const complete = await eachPart(manifest, (part) => {
    if (!isFactsPart(part)) return false
    const rows = carryForward(decodeFactsPart(part, pool)!, replace, [])
    if (rows.length > 0) {
      acc.add(rows)
      if (encoded) encoded.push(encodeFactsPart(rows))
    }
    return true
  })
  if (!complete) return null
  if (fresh.length > 0) {
    acc.add(fresh)
    if (encoded) encoded.push(encodeFactsPart(fresh))
  }
  return { fullAt, changed: changed.size }
}

/**
 * Feeds every live job's search facts into `acc`: from the shared snapshot (board-snapshot.ts; a few MB from storage), a part at a time.
 * Returns when that snapshot was read (ms). Only when there is none, or the search-snapshots cron has been down for SNAPSHOT_MAX_MS, is
 * the database read here (null returned) and the result written as the next snapshot.
 */
export async function feedSearchFacts(acc: IndexAccumulator): Promise<number | null> {
  const at = Date.now()
  let fingerprint: string | null = null
  const fromSnapshot = async (graceMs = 0): Promise<number | null> => {
    const [manifest, fp] = await Promise.all([readManifest('search-facts'), boardFingerprint()])
    fingerprint = fp
    if (!manifest || !snapshotUsable(manifest, fp, { freshMs: SNAPSHOT_MAX_MS + graceMs })) return null
    const pool = new Map<string, string>()
    const complete = await eachPart(manifest, (part) => {
      if (!isFactsPart(part)) return false
      acc.add(decodeFactsPart(part, pool)!)
      return true
    })
    // Half an index is never topped up from the database: this load fails and the next one starts over.
    if (!complete && acc.size > 0) throw new PartialFactsError()
    return complete && acc.size > 0 ? manifest.at : null
  }
  if (!snapshotsDisabled()) {
    try {
      let from = await fromSnapshot()
      if (from === null) {
        // A busy instance can time out reading the small manifest, and a page's instance has no room to rebuild the facts beside the
        // board (2026-12-28: killed for memory while doing so). So wait a moment and look again before believing there is no snapshot.
        await new Promise((resolve) => setTimeout(resolve, refreshingHeld ? Math.random() * REFRESH_JITTER_MS : SNAPSHOT_RETRY_MS))
        from = await fromSnapshot()
      }
      // Another instance is already reading the replacement: keep using the last snapshot until it is stored.
      if (from === null && !(await claimSnapshotRefresh('search-facts'))) from = await fromSnapshot(REFRESH_GRACE_MS)
      if (from !== null) return from
    } catch (error) {
      if (error instanceof PartialFactsError) throw error
      console.error('Board search index: snapshot unreadable, reading the database', error)
    }
  }
  await readFactsFromDatabase(acc, at, fingerprint)
  return null
}

class PartialFactsError extends Error {
  constructor() {
    super('search facts snapshot read in part')
  }
}

/**
 * Reads the facts from the database into `acc` (the last snapshot plus the jobs changed since, else the whole table a block range at a
 * time) and, when `fingerprint` is known, starts writing them as the next snapshot (`factsWrite`). A page is folded in and dropped, so no
 * more than one page of row objects exists at a time: the whole table as one array (578k rows) ran instances out of memory (2026-11-10).
 */
async function readFactsFromDatabase(acc: FactsSink, at: number, fingerprint: string | null): Promise<void> {
  const started = Date.now()
  const keep = !!fingerprint // the pages are kept, encoded, only when they will be stored
  const encoded: unknown[] = []
  let fullAt = at
  void recordFactsStep({ phase: 'read_start' })
  try {
    const carried = snapshotsDisabled()
      ? null
      : await carrySearchFacts(acc, keep ? encoded : null).catch((error) => {
          console.error('Board search index: carrying the snapshot forward failed, reading the whole table', error)
          return null
        })
    if (carried) {
      fullAt = carried.fullAt
      void recordFactsStep({ phase: 'carried', rows: acc.size, changed: carried.changed, ms: Date.now() - started })
    } else if (acc.size > 0 || encoded.length > 0) {
      // A carry that failed part-way: start over from nothing.
      throw new Error('search facts carried in part')
    }
    if (!carried) for (const range of heapRanges(await heapBlockCount('ExclusiveJobPosting'))) {
      const rows = await readFactsPage(range)
      if (rows.length > 0) {
        acc.add(rows)
        if (keep) encoded.push(encodeFactsPart(rows))
      }
      await yieldToRequests()
    }
  } catch (error) {
    void recordFactsStep({ phase: 'read_failed', rows: acc.size, ms: Date.now() - started, error: errorText(error) })
    throw error
  }
  void recordFactsStep({ phase: 'read_done', rows: acc.size, ms: Date.now() - started })
  if (!fingerprint || acc.size === 0) return

  // Written in the background, after the response; a failure only means the next cold instance reads the database. The write is kept in
  // `factsWrite` so warmSearchIndex, which the board page runs inside after(), stays pending until it is done: after() keeps the instance
  // alive only while the promise it was given is pending.
  const total = acc.size
  const done = new Promise<void>((resolve) => {
    inBackground(async () => {
      const writeStarted = Date.now()
      try {
        await recordFactsStep({ phase: 'write_start', rows: total })
        await writeSnapshot('search-facts', fingerprint!, at, encoded, total, { fullAt })
        // writeSnapshot reports its own failures to the log and returns, so the outcome is read back from the manifest.
        const stored = await readManifest('search-facts').catch(() => null)
        await recordFactsStep({ phase: stored?.fingerprint === fingerprint ? 'write_done' : 'write_failed', rows: total, ms: Date.now() - writeStarted })
      } catch (error) {
        await recordFactsStep({ phase: 'write_failed', rows: total, ms: Date.now() - writeStarted, error: errorText(error) })
      } finally {
        resolve()
      }
    })
  })
  factsWrite = done
  void done.then(() => {
    if (factsWrite === done) factsWrite = null
  })
}

const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error)).slice(0, 300)

/**
 * One row per step of an index load that reads the database (read_start, then read_done or read_failed; write_start, then write_done or
 * write_failed), so a load that never finishes shows in the database: a step with nothing after it means the instance died or was frozen
 * there. The Vercel runtime logs were not readable when the first versions wrote nothing (2026-11-09, 11-10).
 */
async function recordFactsStep(properties: { phase: string; rows?: number; changed?: number; ms?: number; error?: string }): Promise<void> {
  await prisma.analyticsEvent.create({ data: { distinctId: 'system', event: 'search_facts_load', properties } }).catch(() => undefined)
}

/** The snapshot write started by this instance's last database read of the facts, until it is done. */
let factsWrite: Promise<void> | null = null
/** The longest a warm-up waits for that write; the write itself carries on if it is slower. */
const FACTS_WRITE_WAIT_MS = 120_000

async function readIndex(): Promise<SearchIndex> {
  const started = Date.now()
  // The snapshot this instance's index was built from is still the latest: nothing to download, and no second index in memory.
  if (held?.value && heldFrom !== null && !snapshotsDisabled()) {
    const manifest = await readManifest('search-facts')
    if (manifest?.at === heldFrom && Date.now() - heldFrom < SNAPSHOT_MAX_MS) return held.value
  }
  const acc = new IndexAccumulator()
  const from = await feedSearchFacts(acc)
  const index = acc.finish(Date.now() - started)
  heldFrom = from
  return index
}

/** When the snapshot behind the held index was read (ms); null = none, or built from the database. */
let heldFrom: number | null = null

/**
 * The search-snapshots cron: brings the shared facts snapshot up to now in an instance that holds no board, and waits for it to be stored.
 * Skips when one younger than `skipIfYoungerMs` is there. Throws when the snapshot was not stored, so Job health says so.
 */
export async function refreshSearchFactsSnapshot(skipIfYoungerMs: number): Promise<{ read: boolean; ageMs?: number; jobs?: number }> {
  if (snapshotsDisabled()) return { read: false }
  const manifest = await readManifest('search-facts')
  if (manifest && Date.now() - manifest.at < skipIfYoungerMs) return { read: false, ageMs: Date.now() - manifest.at }
  const at = Date.now()
  const fingerprint = await boardFingerprint()
  if (!fingerprint) throw new Error('search facts: the board version is unreadable')
  let jobs = 0
  const count: FactsSink = {
    get size() {
      return jobs
    },
    add: (rows) => {
      jobs += rows.length
    },
  }
  await readFactsFromDatabase(count, at, fingerprint)
  await factsWrite
  const stored = await readManifest('search-facts')
  if (!stored || stored.at < at) throw new Error('search facts: the snapshot was not stored')
  return { read: true, jobs }
}

let read: () => Promise<SearchIndex> = readIndex

/** The held index; a cold instance waits for the first load, later callers never do. */
export function loadSearchIndex(): Promise<SearchIndex> {
  const now = Date.now()
  if (held && now - held.at < FRESH_MS) return held.index
  if (!loading) {
    const started = now
    refreshingHeld = !!held && now - held.at < STALE_MS
    const next = read()
    loading = next
    next.then(
      (value) => {
        held = { at: started, index: next, value }
        loading = null
      },
      (error) => {
        console.error('Board search index: load failed', error)
        loading = null
      }
    )
  }
  if (held && now - held.at < STALE_MS) return held.index
  return loading
}

/** Starts (or refreshes) the index load in the background; resolves once it is in, never rejects. */
export function warmSearchIndex(): Promise<void> {
  return loadSearchIndex().then(
    async () => {
      // Also wait for the snapshot write this load started, so an instance kept alive by after() stays alive until it is stored.
      const write = factsWrite
      if (!write) return
      let timer: ReturnType<typeof setTimeout> | undefined
      await Promise.race([write, new Promise<void>((resolve) => (timer = setTimeout(resolve, FACTS_WRITE_WAIT_MS)))])
      clearTimeout(timer)
    },
    () => undefined
  )
}

/**
 * The index this instance holds (any age; past FRESH_MS a reload starts in the
 * background), else null. Never waits. With nothing held, `startCold` starts the
 * first load; a board render leaves that to its own warm-up after the board's read,
 * since on a cold instance the two big reads at once compete for the connection
 * pool and both get slower.
 */
export function peekSearchIndex({ startCold = true }: { startCold?: boolean } = {}): SearchIndex | null {
  if (held ? Date.now() - held.at >= FRESH_MS : startCold) void warmSearchIndex()
  return held?.value ?? null
}

/**
 * The import's stored place facts for one live job — every US state it lists
 * (locationStates, else locationState) and its work arrangement — from the held
 * index, without starting a load. null when the index isn't in or doesn't have the job.
 */
export function storedPlaceFacts(id: string): { states: readonly string[]; arrangement: 'remote' | 'hybrid' | 'onsite' | null } | null {
  const index = held?.value
  const j = index?.pos.get(id)
  if (!index || j === undefined) return null
  return { states: index.tables.states[index.states[j]] ?? [], arrangement: ARRANGEMENTS[index.arrangement[j]] ?? null }
}

/** The index now, or within `waitMs` while one is loading; else null (the caller takes the fast path). */
export async function searchIndexWithin(waitMs: number, opts?: { startCold?: boolean }): Promise<SearchIndex | null> {
  const now = peekSearchIndex(opts)
  if (now || waitMs <= 0 || !loading) return now
  let timer: ReturnType<typeof setTimeout> | undefined
  const late = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), waitMs)
  })
  try {
    return await Promise.race([loading.catch(() => null), late])
  } finally {
    clearTimeout(timer)
  }
}

/** Tests only: swap the database read and forget the held index. */
export function resetSearchIndexForTests(reader?: () => Promise<SearchIndex>): void {
  read = reader ?? readIndex
  factsWrite = null
  heldFrom = null
  held = null
  loading = null
}

// ── Matching a row ──────────────────────────────────────────────────────────

type DocRow = Pick<LightRow, 'id' | 'title' | 'companyName' | 'location' | 'targetFunction' | 'targetRemotePolicy'>

// Distinct value → normalized form, shared by every search on this instance. Bounded:
// cleared when it grows past what the board can hold (~250k titles at most).
const MEMO_MAX = 400_000
function memo<V>(compute: (k: string) => V) {
  const m = new Map<string, V>()
  return (k: string): V => {
    let v = m.get(k)
    if (v === undefined) {
      if (m.size >= MEMO_MAX) m.clear()
      v = compute(k)
      m.set(k, v)
    }
    return v
  }
}
const normOf = memo(normalizeSearchText)
const functionOf = memo((title) => normalizeSearchText(inferFunctionFromTitle(title)))
const placeOf = memo((location) => ({ states: statesFromLocation(location).states as readonly string[], text: normalizeSearchText(location) }))
const NO_PLACE = { states: [] as readonly string[], text: ' ' }

export interface BoardSearch {
  parsed: ParsedQuery
  location: LocationQuery | null
  /** Relevance tier per row (0 best), null to drop it. */
  relevance: (row: DocRow) => number | null
  /** Same matcher for jobs that aren't board rows (partner-search jobs): title, company, location only. */
  matchesPlain: (job: { title: string; companyName: string | null; location: string | null }) => number | null
  /** False while this instance's index is still loading: matched on title, company, function and location text only. */
  indexReady: boolean
}

/**
 * The search for rankBoardRows' relevance option; null when no search is entered.
 * Never waits on a cold index (beyond a moment when one is already loading): it
 * matches the light fields instead while the load carries on in the background.
 */
export async function buildBoardSearch(params: BoardSearchParams, waitMs = SEARCH_WAIT_MS): Promise<BoardSearch | null> {
  if (!isSearchActive(params)) return null
  // A cold instance's first load is started by the board page once its shortlist is in (warmSearchIndex).
  return boardSearchWith(params, await searchIndexWithin(waitMs, { startCold: false }))
}

/** buildBoardSearch with the index given — exported for tests and the perf script. */
export function boardSearchWith(params: BoardSearchParams, index: SearchIndex | null): BoardSearch {
  const parsed = parseSearchQuery(params.q)
  const location = parseLocationQuery(params.loc)
  // A location nobody can read matches nothing rather than everything.
  const unreadable = params.loc !== '' && location === null
  const hasPlaceFilter = location !== null || params.remote !== null
  const t = index?.tables

  const noText = isEmptyQuery(parsed)
  const terms = parsed.terms
  const all = (1 << terms.length) - 1
  // Per search: which words each distinct value holds (tables from the index; maps filled as rows come).
  const tableBits = (values: readonly string[]) => Uint32Array.from(values, (v) => termsMask(v, terms))
  const socBits = t && terms.length > 0 ? tableBits(t.soc) : new Uint32Array(0)
  const skillsBits = t && terms.length > 0 ? tableBits(t.skills) : new Uint32Array(0)
  const industryBits = t && terms.length > 0 ? tableBits(t.industry) : new Uint32Array(0)
  const titleBits = t && terms.length > 0 ? new Int32Array(t.title.length).fill(-1) : new Int32Array(0)
  const fnBits = new Map<string, number>()
  const companyBits = new Map<string, number>()
  const bitsOf = (m: Map<string, number>, hay: string) => {
    let b = m.get(hay)
    if (b === undefined) {
      b = termsMask(hay, terms)
      m.set(hay, b)
    }
    return b
  }
  const relevance = (row: DocRow): number | null => {
    if (unreadable) return null
    if (hasPlaceFilter) {
      const lp = row.location ? placeOf(row.location) : NO_PLACE
      const j = posOf(row)
      const factStates = j >= 0 ? t!.states[index!.states[j]] : undefined
      const cityNorm = j >= 0 ? t!.city[index!.city[j]] : ' '
      const place: PlaceDoc = {
        states: factStates && factStates.length > 0 ? factStates : lp.states,
        // The import's city counts as part of the location text.
        text: cityNorm === ' ' ? lp.text : `${lp.text}${cityNorm.slice(1)}`,
        arrangement: workArrangementOf(j >= 0 ? ARRANGEMENTS[index!.arrangement[j]] : null, row.location, row.targetRemotePolicy),
      }
      if (!matchPlace(place, location, params.remote)) return null
    }
    if (noText) return 0
    // The index's normalized title / company when it has this job (and the title
    // hasn't been edited since it loaded), else normalized now (memoised).
    const j = posOf(row)
    const ti = j >= 0 ? index!.title[j] : 0
    const fresh = ti > 0 && index!.titleLength[j] === Math.min(row.title.length, 65_535)
    const company = fresh ? t!.company[index!.company[j]] : normOf(row.companyName)
    for (const c of parsed.companyNeedles) if (!company.includes(c)) return null
    const title = fresh ? t!.title[ti] : normOf(row.title)
    for (const x of parsed.excludeNeedles) if (title.includes(x) || company.includes(x)) return null
    if (terms.length === 0) return 0
    // Same tiers as matchSearchDoc, from one bit per word: in the title, else the
    // role fields, else company / industry. Every field but the title takes its
    // bits from a per-search table, so a row costs a few includes and lookups.
    let inTitle: number
    if (fresh) {
      // Titles repeat across jobs: each distinct one is checked once per search.
      inTitle = titleBits[ti]
      if (inTitle < 0) inTitle = titleBits[ti] = termsMask(title, terms)
    } else inTitle = termsMask(title, terms)
    if (inTitle === all) return title.includes(parsed.phraseNeedle) ? 0 : 1
    const inRole =
      inTitle |
      bitsOf(fnBits, fresh ? (t!.titleFunction[ti] ??= functionOf(row.title)) : functionOf(row.title)) |
      (row.targetFunction ? bitsOf(fnBits, normOf(row.targetFunction)) : 0) |
      (j >= 0 ? socBits[index!.soc[j]] | skillsBits[index!.skills[j]] : 0)
    if (inRole === all) return 2
    const inAny = inRole | bitsOf(companyBits, company) | (j >= 0 ? industryBits[index!.industry[j]] : 0)
    return inAny === all ? 3 : null
  }
  const posOf = (row: DocRow) => (index ? (index.pos.get(row.id) ?? -1) : -1)
  return {
    parsed,
    location,
    relevance,
    matchesPlain: (job) =>
      relevance({ id: '', title: job.title, companyName: job.companyName ?? '', location: job.location, targetFunction: null, targetRemotePolicy: null }),
    indexReady: index !== null,
  }
}

// ── Industry filter ─────────────────────────────────────────────────────────

type IndustryRow = Pick<LightRow, 'id' | 'title' | 'companyName' | 'sourceCategory' | 'employerSector' | 'requirementTags'>

/**
 * The portal's industry filter: a yes/no on a board row using the public industry page's own rules (segments/defs.ts), so a
 * member's list for "Retail" is the list on /jobs/industry/retail. The rules read the posting's industry code and type, which the
 * light rows do not carry, so they come from this index (the code is held normalized; the rules' codes are matched the same way).
 * A job newer than the held index is judged without them. null for a slug that is not an industry.
 */
export function industryKeep(slug: string, index: SearchIndex): ((p: IndustryRow) => boolean) | null {
  const match = segmentMatcher(slug)
  if (!match) return null
  const codeByNorm = new Map(SEGMENT_INDUSTRY_CODES.map((c) => [normalizeSearchText(c), c]))
  const codeOf = index.tables.industry.map((v) => codeByNorm.get(v) ?? null)
  return (p) => {
    const j = index.pos.get(p.id) ?? -1
    return match({
      title: p.title,
      company: p.companyName,
      industry: j >= 0 ? codeOf[index.industry[j]] : null,
      reqTags: p.requirementTags ?? null,
      postingType: j >= 0 ? index.tables.postingType[index.postingType[j]] || null : null,
      sourceCategory: p.sourceCategory ?? null,
      sector: p.employerSector ?? null,
    })
  }
}

/** industryKeep with the held index, waiting for a cold one (a few seconds) because without it the industry codes cannot be read. null when the slug is no industry or the index did not arrive in time. */
export async function industryKeepWithin(slug: string, waitMs = INDUSTRY_WAIT_MS): Promise<((p: IndustryRow) => boolean) | null> {
  const index = await searchIndexWithin(waitMs, { startCold: true })
  return index ? industryKeep(slug, index) : null
}
const INDUSTRY_WAIT_MS = 8_000

// ── Typeahead ───────────────────────────────────────────────────────────────

export interface SearchSuggestion {
  kind: 'remote' | 'metro' | 'state' | 'city' | 'company'
  label: string
  /** What goes in the box (loc) or is added to the query (company:"…"). */
  value: string
  count?: number
}

const STATES: [string, string][] = [
  ['AL', 'Alabama'], ['AK', 'Alaska'], ['AZ', 'Arizona'], ['AR', 'Arkansas'], ['CA', 'California'], ['CO', 'Colorado'],
  ['CT', 'Connecticut'], ['DE', 'Delaware'], ['DC', 'District of Columbia'], ['FL', 'Florida'], ['GA', 'Georgia'], ['HI', 'Hawaii'],
  ['ID', 'Idaho'], ['IL', 'Illinois'], ['IN', 'Indiana'], ['IA', 'Iowa'], ['KS', 'Kansas'], ['KY', 'Kentucky'], ['LA', 'Louisiana'],
  ['ME', 'Maine'], ['MD', 'Maryland'], ['MA', 'Massachusetts'], ['MI', 'Michigan'], ['MN', 'Minnesota'], ['MS', 'Mississippi'],
  ['MO', 'Missouri'], ['MT', 'Montana'], ['NE', 'Nebraska'], ['NV', 'Nevada'], ['NH', 'New Hampshire'], ['NJ', 'New Jersey'],
  ['NM', 'New Mexico'], ['NY', 'New York'], ['NC', 'North Carolina'], ['ND', 'North Dakota'], ['OH', 'Ohio'], ['OK', 'Oklahoma'],
  ['OR', 'Oregon'], ['PA', 'Pennsylvania'], ['PR', 'Puerto Rico'], ['RI', 'Rhode Island'], ['SC', 'South Carolina'],
  ['SD', 'South Dakota'], ['TN', 'Tennessee'], ['TX', 'Texas'], ['UT', 'Utah'], ['VT', 'Vermont'], ['VA', 'Virginia'],
  ['WA', 'Washington'], ['WV', 'West Virginia'], ['WI', 'Wisconsin'], ['WY', 'Wyoming'],
]

const startsWord = (hay: string, prefix: string) => hay.startsWith(prefix) || hay.includes(` ${prefix}`)

/** Up to `limit` location or company suggestions for what's typed so far. */
export function suggestFrom(index: SearchIndex | null, kind: 'location' | 'company', typed: string, limit = 8): SearchSuggestion[] {
  const p = normalizeSearchText(typed).trim()
  if (!p) return []
  if (kind === 'company') {
    if (!index) return []
    const out: SearchSuggestion[] = []
    for (const c of index.companies) {
      if (!startsWord(c.norm, p)) continue
      out.push({ kind: 'company', label: c.name, value: c.name, count: c.count })
      if (out.length >= limit) break
    }
    return out
  }
  const out: SearchSuggestion[] = []
  if ('remote'.startsWith(p)) out.push({ kind: 'remote', label: 'Remote', value: 'Remote' })
  for (const m of METROS) if (startsWord(normalizeSearchText(m.label).trim(), p)) out.push({ kind: 'metro', label: metroLabel(m.key), value: m.label })
  for (const [code, name] of STATES) {
    if (code.toLowerCase() === p || startsWord(name.toLowerCase(), p)) out.push({ kind: 'state', label: name, value: name })
  }
  if (index) {
    for (const c of index.cities) {
      if (out.length >= limit) break
      if (c.norm.startsWith(p)) out.push({ kind: 'city', label: c.label, value: c.label, count: c.count })
    }
  }
  return out.slice(0, limit)
}
