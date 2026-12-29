import 'server-only'
import { promisify } from 'node:util'
import { gunzip as gunzipCb, gzip as gzipCb } from 'node:zlib'
import { prisma } from '@/lib/prisma'

// The prepared board, kept between server instances.
//
// A cold instance used to rebuild the whole board before its first board view: read
// ~370k light rows and ~215k job-occupation rows from Postgres and decode them
// (~12 s and ~4 s of CPU, almost all of it the database driver's row decoding),
// filter them (~1 s), and only then rank. That was the 14-21 s first load.
//
// Now an instance that has read the board from the database also writes what it read
// — the rows it kept, already filtered — to a private Supabase Storage bucket as a few
// gzipped JSON parts (board-snapshot-codec.ts). A cold instance reads those instead:
// a few MB from storage in the same AWS region and a JSON.parse, about a second.
//
// Never stale: a snapshot is used only when the board has not changed since it was
// read. Every write to the board's rows goes through BoardLightRow (its triggers, see
// board-light-rows.ts), so Postgres' own write counters for that table — inserts,
// updates, deletes since the server started — mark the board's version
// (boardFingerprint). A snapshot carries the version it was read at; any write since,
// and it is ignored and the database is read as before. What changes with the clock
// alone (a job expiring, a listing aging into ghost risk) is re-applied on load
// (board-shortlist.ts stillLive). The same version check lets a warm instance skip
// re-reading a board that hasn't changed.
//
// Snapshots are per deployment (a new build may filter differently) and per
// environment. Off with BOARD_SNAPSHOT=off.
//
// Four kinds are the exception (SHARED_ACROSS_BUILDS): the job occupations, the board search's
// raw facts, and the two boards (core, early career; those with a short age limit on another build's
// snapshot, see board-shortlist.ts, because a deploy can change how rows are kept). Both are one narrow read of the wide table, and a deploy does not change what that
// read returns. Keyed to the build, every deploy threw them away, so each cold instance after
// one read the database itself, and a day with a dozen deploys made a dozen rounds of 50-60 MB
// reads at once (a slow-pages alert on 2026-11-09 with eight connections held at the pooler).
// They are checked against a SHAPE string instead: bump it whenever the codec or the query
// behind the kind changes, and an older snapshot is ignored.

const BUCKET = 'board-snapshots'
const FORMAT = 2
const READ_TIMEOUT_MS = 8_000
const WRITE_TIMEOUT_MS = 60_000
/** Parts older than this that no manifest names are deleted when a new snapshot is written. */
const ORPHAN_AGE_MS = 15 * 60_000
const BACKGROUND_DELAY_MS = 2_000

/** Lets other work (a request being answered) run between chunks of a long background job. */
export const yieldToRequests = () => new Promise<void>((resolve) => setImmediate(resolve))

const gzip = promisify(gzipCb)
const gunzip = promisify(gunzipCb)

export type SnapshotKind = 'board-core' | 'board-early' | 'occupations' | 'search-facts' | 'market-rows' | 'pivot-rows'

/** Kinds a snapshot of another build may serve (see the header). The other kinds are read only by the build that wrote them. */
export const SHARED_ACROSS_BUILDS: ReadonlySet<SnapshotKind> = new Set<SnapshotKind>(['occupations', 'search-facts', 'board-core', 'board-early', 'market-rows', 'pivot-rows'])

/** What a build-independent snapshot must have been written as. Bump with its codec (board-snapshot-codec.ts) or its query. */
export const SNAPSHOT_SHAPES: Partial<Record<SnapshotKind, string>> = {
  // -2 (2026-12-20): carried forward on changed rows (facts-changes.ts), so a snapshot read before the change stamp existed is never a base;
  // the occupations also carry each job's stored industry. A change to jobIndustryBucket needs no bump: a carried copy is re-bucketed.
  occupations: 'occupations-2',
  'search-facts': 'search-facts-2',
  // The market-size pass's rows (market-size-stats.ts), as stored: every count is derived from them again each night.
  'market-rows': 'market-rows-1',
  // The pivot-market pass's rows (pivots/rebuild-market-stats.ts) with each generic title's role read from its description.
  'pivot-rows': 'pivot-rows-1',
  // The board's rows are what keepRelevant (board-shortlist.ts) kept, with each row's prior closures and title function. A new LIGHT_SELECT
  // column needs no bump (the codec refuses a part with other columns), but a change to what keepRelevant keeps, priorClosures counts or
  // inferFunctionFromTitle returns does: bump it, or a deploy's cold instances serve the old build's board for up to BOARD_OTHER_BUILD_MAX_MS.
  // Parts are marked 'kept' or 'parked' (rows off the board only for ghost risk) since 2026-12-20; an older snapshot has neither and is
  // still read, as a base that is read whole again on the old 12-hour cadence (board-shortlist.ts parkedKnown), so no bump was needed.
  'board-core': 'board-1',
  'board-early': 'board-1',
}

/** A part of a snapshot, or a function that builds it when it is about to be written. */
export type SnapshotPart = unknown

export interface SnapshotManifest {
  v: number
  build: string
  kind: SnapshotKind
  /** boardFingerprint() when the data was read (unchanged until the read was done). */
  fingerprint: string
  /** When the data was read (ms). */
  at: number
  parts: string[]
  rows: number
  /** For a build-independent kind: the SNAPSHOT_SHAPES value it was written as. */
  shape?: string
  /** A board built from an earlier one plus the rows changed since: when its last whole-board read was (ms). Absent = `at`. */
  fullAt?: number
}

export function snapshotsDisabled(env: Record<string, string | undefined> = process.env): boolean {
  if (env.BOARD_SNAPSHOT === 'off' || !env.NEXT_PUBLIC_SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return true
  // A deployed server that can't name its build never shares snapshots (it could read another build's).
  return env.NODE_ENV === 'production' && !!env.VERCEL && !buildId(env)
}

const buildId = (env: Record<string, string | undefined>) => env.VERCEL_GIT_COMMIT_SHA || env.VERCEL_DEPLOYMENT_ID || env.BOARD_SNAPSHOT_BUILD

/** This deployment's id: a snapshot written by another build is never read. */
export function snapshotBuild(env: Record<string, string | undefined> = process.env): string {
  return buildId(env) || 'dev'
}

function folder(kind: SnapshotKind): string {
  return `${process.env.VERCEL_ENV ?? 'local'}/${kind}`
}

/**
 * The board's version: Postgres' cumulative insert / update / delete counts for
 * BoardLightRow, and the server's start time (the counters restart with it). Any write
 * to a board row changes it; one catalog read, no table scan. Null when unreadable.
 * (Counters can lag a write by up to a few seconds — the shared board already
 * tolerates a minute.)
 */
export async function boardFingerprint(): Promise<string | null> {
  try {
    const rows = await prisma.$queryRaw<{ fp: string }[]>`
      SELECT concat_ws(':', extract(epoch from pg_postmaster_start_time())::bigint, n_tup_ins, n_tup_upd, n_tup_del) AS fp
      FROM pg_stat_user_tables WHERE relid = to_regclass('"BoardLightRow"')`
    return rows[0]?.fp ?? null
  } catch (error) {
    console.error('Board snapshot: version unreadable', error)
    return null
  }
}

function storage(path: string): { url: string; headers: Record<string, string> } {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY!
  return {
    url: `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/${path}`,
    headers: { authorization: `Bearer ${key}`, apikey: key },
  }
}

async function getObject(path: string, opts: { fresh?: boolean } = {}): Promise<Buffer | null> {
  const s = storage(`object/${BUCKET}/${path}`)
  // Supabase's CDN caches objects, and a rewritten manifest can be served stale for a
  // while: the manifest is read past the cache. Parts never change once written.
  const res = await fetch(opts.fresh ? `${s.url}?at=${Date.now()}` : s.url, { headers: s.headers, signal: AbortSignal.timeout(READ_TIMEOUT_MS), cache: 'no-store' })
  if (res.status === 404 || res.status === 400) return null
  if (!res.ok) throw new Error(`storage read ${path}: ${res.status}`)
  return Buffer.from(await res.arrayBuffer())
}

async function putObject(path: string, body: Buffer, contentType: string): Promise<void> {
  const send = async () => {
    const s = storage(`object/${BUCKET}/${path}`)
    return fetch(s.url, {
      method: 'POST',
      headers: { ...s.headers, 'content-type': contentType, 'x-upsert': 'true', 'cache-control': 'no-cache' },
      body: new Uint8Array(body),
      signal: AbortSignal.timeout(WRITE_TIMEOUT_MS),
    })
  }
  let res = await send()
  if (!res.ok && /bucket not found/i.test(await res.clone().text())) {
    // First write ever: make the (private) bucket.
    const b = storage('bucket')
    await fetch(b.url, {
      method: 'POST',
      headers: { ...b.headers, 'content-type': 'application/json' },
      body: JSON.stringify({ id: BUCKET, name: BUCKET, public: false }),
    })
    res = await send()
  }
  if (!res.ok) throw new Error(`storage write ${path}: ${res.status} ${await res.text()}`)
}

async function removeOrphans(kind: SnapshotKind, keep: Set<string>): Promise<void> {
  const l = storage(`object/list/${BUCKET}`)
  const res = await fetch(l.url, {
    method: 'POST',
    headers: { ...l.headers, 'content-type': 'application/json' },
    body: JSON.stringify({ prefix: `${folder(kind)}/`, limit: 1000 }),
  })
  if (!res.ok) return
  const items = (await res.json()) as { name: string; created_at?: string }[]
  const old = items
    .map((i) => `${folder(kind)}/${i.name}`)
    .filter((p, idx) => !keep.has(p) && !p.endsWith('/manifest.json') && Date.now() - Date.parse(items[idx].created_at ?? '') > ORPHAN_AGE_MS)
  if (old.length === 0) return
  const d = storage(`object/${BUCKET}`)
  await fetch(d.url, { method: 'DELETE', headers: { ...d.headers, 'content-type': 'application/json' }, body: JSON.stringify({ prefixes: old }) })
}

/** The latest manifest for a kind written by this build, or null. */
export async function readManifest(kind: SnapshotKind): Promise<SnapshotManifest | null> {
  if (snapshotsDisabled()) return null
  try {
    const buf = await getObject(`${folder(kind)}/manifest.json`, { fresh: true })
    if (!buf) return null
    const m = JSON.parse(buf.toString('utf8')) as SnapshotManifest
    if (m.v !== FORMAT || m.kind !== kind) return null
    // A build-independent kind is matched on its shape, and a manifest written before shapes existed has none: ignored, then rewritten.
    if (SHARED_ACROSS_BUILDS.has(kind)) return m.shape !== undefined && m.shape === SNAPSHOT_SHAPES[kind] ? m : null
    return m.build === snapshotBuild() ? m : null
  } catch (error) {
    console.error(`Board snapshot (${kind}): manifest unreadable`, error)
    return null
  }
}

/** True when this deployment did not write the manifest (only meaningful for a SHARED_ACROSS_BUILDS kind). */
export const isOtherBuild = (m: SnapshotManifest, env: Record<string, string | undefined> = process.env): boolean => m.build !== snapshotBuild(env)

/**
 * Whether a manifest may be used now. Fresh (younger than `freshMs`), or the board has not changed since it was read. A snapshot another
 * build wrote follows the same rule unless `otherBuildMaxMs` is given: then it is used only while younger than that, whatever the board did,
 * because a deploy can change what is derived from the rows after they are read (the occupations' industry buckets).
 */
export function snapshotUsable(m: SnapshotManifest, fingerprint: string | null, opts: { freshMs: number; otherBuildMaxMs?: number; now?: number; env?: Record<string, string | undefined> }): boolean {
  const age = (opts.now ?? Date.now()) - m.at
  if (opts.otherBuildMaxMs !== undefined && isOtherBuild(m, opts.env)) return age < opts.otherBuildMaxMs
  return age < opts.freshMs || (fingerprint !== null && m.fingerprint === fingerprint)
}

/** A manifest's parts, parsed (in order); null when any part can't be read. */
export async function readParts(m: SnapshotManifest): Promise<unknown[] | null> {
  try {
    const bufs = await Promise.all(m.parts.map((p) => getObject(p)))
    if (bufs.some((b) => !b)) return null
    const out: unknown[] = []
    // Decompressed on libuv's thread pool; parsed one part at a time to bound the peak.
    for (const b of bufs) out.push(JSON.parse((await gunzip(b!)).toString('utf8')))
    return out
  } catch (error) {
    console.error(`Board snapshot (${m.kind}): parts unreadable`, error)
    return null
  }
}

/**
 * A manifest's parts handed to `take` one at a time, in order, each dropped before the next is parsed: readParts holds every part's parsed
 * JSON at once, which on top of a ~640k-row board ran 2 GB instances out of memory (2026-12-28). Requests get a turn between parts.
 * False when a part can't be read or `take` refuses one (returns false); parts before it were already used.
 */
export async function eachPart(m: SnapshotManifest, take: (part: unknown, index: number) => boolean): Promise<boolean> {
  try {
    const bufs: (Buffer | null)[] = await Promise.all(m.parts.map((p) => getObject(p)))
    if (bufs.some((b) => !b)) return false
    for (let i = 0; i < bufs.length; i++) {
      const json = (await gunzip(bufs[i]!)).toString('utf8')
      bufs[i] = null
      if (!take(JSON.parse(json), i)) return false
      await yieldToRequests()
    }
    return true
  } catch (error) {
    console.error(`Board snapshot (${m.kind}): parts unreadable`, error)
    return false
  }
}

const lastWrite = new Map<SnapshotKind, string>()

/**
 * Writes a snapshot: its parts, then the manifest that names them (so a reader never
 * sees a manifest whose parts aren't there yet), then removes parts no manifest names.
 * Best effort and in the background — a failure only means the next cold instance reads
 * the database. Skipped when this instance already wrote that version.
 */
export async function writeSnapshot(kind: SnapshotKind, fingerprint: string, at: number, parts: SnapshotPart[], rows: number, extra: { fullAt?: number } = {}): Promise<void> {
  if (snapshotsDisabled() || lastWrite.get(kind) === fingerprint) return
  const started = Date.now()
  lastWrite.set(kind, fingerprint)
  try {
    const current = await readManifest(kind)
    if (current && current.fingerprint === fingerprint && current.at >= at) return console.log(`[board-snapshot] ${kind} already written at this version`)
    const stamp = `${at}-${Math.random().toString(36).slice(2, 8)}`
    const paths: string[] = []
    for (let i = 0; i < parts.length; i++) {
      await yieldToRequests()
      const path = `${folder(kind)}/${stamp}-${i}.json.gz`
      // A function is a part built when its turn comes, so only one part's JSON and compressed copy exist at a time (a 578k-row snapshot built whole took ~600 MB).
      const part = typeof parts[i] === 'function' ? (parts[i] as () => unknown)() : parts[i]
      await putObject(path, await gzip(Buffer.from(JSON.stringify(part)), { level: 6 }), 'application/gzip')
      paths.push(path)
    }
    const shape = SNAPSHOT_SHAPES[kind]
    const manifest: SnapshotManifest = { v: FORMAT, build: snapshotBuild(), kind, fingerprint, at, parts: paths, rows, ...(shape ? { shape } : {}), ...(extra.fullAt !== undefined && extra.fullAt < at ? { fullAt: extra.fullAt } : {}) }
    await putObject(`${folder(kind)}/manifest.json`, Buffer.from(JSON.stringify(manifest)), 'application/json')
    console.log(`[board-snapshot] wrote ${kind}`, JSON.stringify({ rows, parts: paths.length, fingerprint, ms: Date.now() - started }))
    await removeOrphans(kind, new Set(paths)).catch(() => undefined)
  } catch (error) {
    lastWrite.delete(kind)
    console.error(`Board snapshot (${kind}): write failed`, error)
  }
}

/**
 * Runs a background write past the response when the request allows it (Next's after()),
 * and as a plain promise otherwise (scripts, crons outside a request scope).
 */
export function inBackground(task: () => Promise<void>): void {
  // Started a moment later, so the request that read the board answers first.
  const run = new Promise((resolve) => setTimeout(resolve, BACKGROUND_DELAY_MS))
    .then(task)
    .catch((error) => console.error('Board snapshot: background task failed', error))
  import('next/server')
    .then(({ after }) => after(run))
    .catch(() => undefined)
}

/** This instance's name on a refresh lease. */
const LEASE_HOLDER = `${process.pid}-${Math.random().toString(36).slice(2, 10)}`
/** How long a claimed refresh is left to its instance: a whole-board read and its snapshot write take about a minute. */
export const REFRESH_LEASE_MS = 5 * 60_000
/**
 * How far past its usual age a snapshot is still served while another instance is reading its replacement. It was 15 minutes, which
 * only covered a snapshot that had just gone stale. After a quiet spell the last snapshot is hours old (20 h on 2026-11-18, the board
 * unchanged overnight), so every instance that lost the lease found it too old, read the whole table anyway, and the lease saved
 * nothing: 2-3 instances read the search facts (~690k rows each) in the same second at every reload. An instance that loses the lease
 * now keeps serving the last snapshot, up to a day old, and takes the new one at its next refresh (minutes later, once the lease
 * holder has written it). Rows in it that closed since are dropped on read where the caller checks liveness (stillLive).
 */
export const REFRESH_GRACE_MS = 24 * 60 * 60_000

/**
 * Claims the database read that replaces a stale snapshot of `kind`, so one instance reads and the rest wait for its snapshot. When a
 * snapshot went stale, every instance that refreshed before the new one was stored read the whole table itself: two instances wrote the
 * same search-facts snapshot in the same second, and the board was read ~32 times a day where ~12 were due (2026-11-17, egress alert).
 * true = this instance holds the lease (or the lease table can't be read: read as before); false = another instance is reading now.
 * Table: prisma/manual/2026-11-17-snapshot-refresh-lease.sql.
 */
export async function claimSnapshotRefresh(kind: SnapshotKind, leaseMs = REFRESH_LEASE_MS): Promise<boolean> {
  try {
    const rows = await prisma.$queryRaw<{ kind: string }[]>`
      INSERT INTO "SnapshotRefreshLease" (kind, "until", holder) VALUES (${kind}, now() + make_interval(secs => ${leaseMs / 1000}::float8), ${LEASE_HOLDER})
      ON CONFLICT (kind) DO UPDATE SET "until" = EXCLUDED."until", holder = EXCLUDED.holder
        WHERE "SnapshotRefreshLease"."until" < now() OR "SnapshotRefreshLease".holder = EXCLUDED.holder
      RETURNING kind`
    return rows.length > 0
  } catch (error) {
    console.error(`Board snapshot (${kind}): refresh lease unreadable, reading the database`, error)
    return true
  }
}
