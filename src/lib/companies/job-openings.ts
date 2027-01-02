import 'server-only'
import { prisma } from '@/lib/prisma'
import { inferFunctionFromTitle } from '@/lib/jobs/infer-job-function'
import { screenJobTitle, seniorityGroupOf } from '@/lib/jobs/job-seniority'
import { annualizePay, statesFromLocation } from '@/lib/pay/market-pay'

// The company job-opening history (CompanyJobOpening): one row per listing URL we
// have ever seen, kept after the board listing is archived. Every writer goes
// through upsertOpenings so a re-sent job only moves its first/last-seen window.

export type OpeningSource = 'import' | 'crawler_history' | 'board'

export interface OpeningInput {
  url: string
  title: string
  companyName: string
  location?: string | null
  level?: string | null
  industry?: string | null
  salaryMin?: number | null
  salaryMax?: number | null
  salaryCurrency?: string | null
  postedAt?: Date | null
  sourceName?: string | null
  // Every US state the import resolved for the posting (multi-location jobs, or a
  // location text that names none); used when the location text yields no state.
  locationStates?: string[] | null
}

export interface OpeningRow {
  companyId: string
  url: string
  title: string
  companyName: string
  location: string | null
  states: string[]
  isRemote: boolean
  level: string | null
  seniorityGroup: string | null
  function: string | null
  industry: string | null
  salaryMin: number | null
  salaryMax: number | null
  salaryCurrency: string | null
  payAnnualMin: number | null
  payAnnualMax: number | null
  payAnnualMid: number | null
  postedAt: string | null
  firstSeenAt: string
  lastSeenAt: string
  closedAt: string | null
  sourceName: string | null
  source: OpeningSource
}

// A btree index entry has a size limit; no real listing URL comes close.
const MAX_URL_LENGTH = 2000

export function buildOpeningRow(
  input: OpeningInput,
  companyId: string,
  source: OpeningSource,
  seen: { firstSeenAt: Date; lastSeenAt: Date; closedAt: Date | null }
): OpeningRow | null {
  const url = input.url.trim()
  const title = input.title.trim()
  if (!url || url.length > MAX_URL_LENGTH || !title) return null
  const level = input.level?.trim() || (() => {
    const v = screenJobTitle(title)
    return v.keep ? v.level : null
  })()
  const parsed = statesFromLocation(input.location)
  const isRemote = parsed.isRemote
  const states = parsed.states.length ? parsed.states : (input.locationStates ?? []).filter((s) => /^[A-Z]{2}$/.test(s))
  const pay = annualizePay(input.salaryMin, input.salaryMax, input.salaryCurrency)
  // A date still to come is not a posting date (gov-feed-core.ts boardRow); none keeps the one the row already has.
  const posted = input.postedAt && input.postedAt.getTime() <= Date.now() ? input.postedAt : null
  return {
    companyId,
    url,
    title: title.slice(0, 500),
    companyName: input.companyName.trim().slice(0, 300),
    location: input.location?.trim().slice(0, 500) || null,
    states,
    isRemote,
    level,
    seniorityGroup: seniorityGroupOf(level),
    function: inferFunctionFromTitle(title),
    industry: input.industry?.trim() || null,
    salaryMin: typeof input.salaryMin === 'number' ? input.salaryMin : null,
    salaryMax: typeof input.salaryMax === 'number' ? input.salaryMax : null,
    salaryCurrency: input.salaryCurrency?.trim() || null,
    payAnnualMin: pay?.min ?? null,
    payAnnualMax: pay?.max ?? null,
    payAnnualMid: pay?.mid ?? null,
    postedAt: posted ? posted.toISOString() : null,
    firstSeenAt: seen.firstSeenAt.toISOString(),
    lastSeenAt: seen.lastSeenAt.toISOString(),
    closedAt: seen.closedAt ? seen.closedAt.toISOString() : null,
    sourceName: input.sourceName?.trim() || null,
    source,
  }
}

/**
 * Inserts or refreshes openings by URL, in statements of at most 200 rows. A row already held keeps its
 * earliest first-seen date and latest last-seen date; whichever write saw the job
 * most recently decides whether it is closed. Returns rows written.
 */
export async function upsertOpenings(rows: OpeningRow[]): Promise<number> {
  if (rows.length === 0) return 0
  const byUrl = new Map<string, OpeningRow>()
  for (const r of rows) byUrl.set(r.url, r)
  // Bounded statements: one giant upsert can run for many seconds under load,
  // hold row locks the whole time and queue every other page behind it.
  const unique = [...byUrl.values()]
  let written = 0
  for (let i = 0; i < unique.length; i += UPSERT_CHUNK) {
    written += await upsertOpeningChunk(unique.slice(i, i + UPSERT_CHUNK))
  }
  return written
}

const UPSERT_CHUNK = 200

async function upsertOpeningChunk(rows: OpeningRow[]): Promise<number> {
  const payload = JSON.stringify(rows)
  return prisma.$executeRawUnsafe(
    `
    INSERT INTO "CompanyJobOpening" (
      "id", "companyId", "url", "title", "companyName", "location", "states", "isRemote", "level", "seniorityGroup",
      "function", "industry", "salaryMin", "salaryMax", "salaryCurrency", "payAnnualMin", "payAnnualMax", "payAnnualMid",
      "postedAt", "firstSeenAt", "lastSeenAt", "closedAt", "sourceName", "source", "updatedAt"
    )
    SELECT
      'cjo' || substr(md5(r.url), 1, 22), r."companyId", r.url, r.title, r."companyName", r.location,
      COALESCE(ARRAY(SELECT jsonb_array_elements_text(r.states)), ARRAY[]::text[]), r."isRemote", r.level, r."seniorityGroup",
      r.function, r.industry, r."salaryMin", r."salaryMax", r."salaryCurrency", r."payAnnualMin", r."payAnnualMax", r."payAnnualMid",
      r."postedAt", r."firstSeenAt", r."lastSeenAt", r."closedAt", r."sourceName", r.source, now()
    FROM jsonb_to_recordset($1::jsonb) AS r(
      "companyId" text, url text, title text, "companyName" text, location text, states jsonb, "isRemote" boolean,
      level text, "seniorityGroup" text, function text, industry text, "salaryMin" float8, "salaryMax" float8,
      "salaryCurrency" text, "payAnnualMin" int, "payAnnualMax" int, "payAnnualMid" int, "postedAt" timestamp,
      "firstSeenAt" timestamp, "lastSeenAt" timestamp, "closedAt" timestamp, "sourceName" text, source text
    )
    ON CONFLICT ("url") DO UPDATE SET
      "companyId" = EXCLUDED."companyId",
      "title" = EXCLUDED."title",
      "companyName" = EXCLUDED."companyName",
      "location" = COALESCE(EXCLUDED."location", "CompanyJobOpening"."location"),
      "states" = CASE WHEN EXCLUDED."location" IS NULL THEN "CompanyJobOpening"."states" ELSE EXCLUDED."states" END,
      "isRemote" = CASE WHEN EXCLUDED."location" IS NULL THEN "CompanyJobOpening"."isRemote" ELSE EXCLUDED."isRemote" END,
      "level" = COALESCE(EXCLUDED."level", "CompanyJobOpening"."level"),
      "seniorityGroup" = COALESCE(EXCLUDED."seniorityGroup", "CompanyJobOpening"."seniorityGroup"),
      "function" = COALESCE(EXCLUDED."function", "CompanyJobOpening"."function"),
      "industry" = COALESCE(EXCLUDED."industry", "CompanyJobOpening"."industry"),
      "salaryMin" = COALESCE(EXCLUDED."salaryMin", "CompanyJobOpening"."salaryMin"),
      "salaryMax" = COALESCE(EXCLUDED."salaryMax", "CompanyJobOpening"."salaryMax"),
      "salaryCurrency" = COALESCE(EXCLUDED."salaryCurrency", "CompanyJobOpening"."salaryCurrency"),
      "payAnnualMin" = COALESCE(EXCLUDED."payAnnualMin", "CompanyJobOpening"."payAnnualMin"),
      "payAnnualMax" = COALESCE(EXCLUDED."payAnnualMax", "CompanyJobOpening"."payAnnualMax"),
      "payAnnualMid" = COALESCE(EXCLUDED."payAnnualMid", "CompanyJobOpening"."payAnnualMid"),
      "postedAt" = COALESCE(EXCLUDED."postedAt", "CompanyJobOpening"."postedAt"),
      "firstSeenAt" = LEAST(EXCLUDED."firstSeenAt", "CompanyJobOpening"."firstSeenAt"),
      "lastSeenAt" = GREATEST(EXCLUDED."lastSeenAt", "CompanyJobOpening"."lastSeenAt"),
      "closedAt" = CASE WHEN EXCLUDED."lastSeenAt" >= "CompanyJobOpening"."lastSeenAt" THEN EXCLUDED."closedAt" ELSE "CompanyJobOpening"."closedAt" END,
      -- A listing seen open again (reopened) drops its old close reason.
      "closeReason" = CASE WHEN EXCLUDED."lastSeenAt" >= "CompanyJobOpening"."lastSeenAt" AND EXCLUDED."closedAt" IS NULL THEN NULL ELSE "CompanyJobOpening"."closeReason" END,
      "sourceName" = COALESCE(EXCLUDED."sourceName", "CompanyJobOpening"."sourceName"),
      "updatedAt" = now()
    -- Skip a row the update would leave as it is. Most of what the crawler imports is a job seen again unchanged, and every such row was
    -- rewritten anyway: ~10 updates per insert, half of them not HOT (all 7 indexes rewritten), #6 by database time in the 2026-11-17
    -- statement stats, and the reason the table's visibility map never settles (index-only scans fetched every row). A row now changes
    -- when a field would, when it closes or reopens, or when its last sighting moves on by more than a day; lastSeenAt can lag a day
    -- (its readers look back 14 days, or compare it with the archive date), and an unchanged row no longer bumps updatedAt.
    WHERE EXCLUDED."lastSeenAt" > "CompanyJobOpening"."lastSeenAt" + interval '1 day'
       OR "CompanyJobOpening"."lastSeenAt" IS NULL
       OR EXCLUDED."firstSeenAt" < "CompanyJobOpening"."firstSeenAt"
       OR (EXCLUDED."lastSeenAt" >= "CompanyJobOpening"."lastSeenAt" AND (
            EXCLUDED."closedAt" IS DISTINCT FROM "CompanyJobOpening"."closedAt"
            OR (EXCLUDED."closedAt" IS NULL AND "CompanyJobOpening"."closeReason" IS NOT NULL)))
       OR EXCLUDED."companyId" IS DISTINCT FROM "CompanyJobOpening"."companyId"
       OR EXCLUDED."title" IS DISTINCT FROM "CompanyJobOpening"."title"
       OR EXCLUDED."companyName" IS DISTINCT FROM "CompanyJobOpening"."companyName"
       OR (EXCLUDED."location" IS NOT NULL AND (EXCLUDED."location" IS DISTINCT FROM "CompanyJobOpening"."location"
            OR EXCLUDED."states" IS DISTINCT FROM "CompanyJobOpening"."states" OR EXCLUDED."isRemote" IS DISTINCT FROM "CompanyJobOpening"."isRemote"))
       OR (EXCLUDED."level" IS NOT NULL AND EXCLUDED."level" IS DISTINCT FROM "CompanyJobOpening"."level")
       OR (EXCLUDED."seniorityGroup" IS NOT NULL AND EXCLUDED."seniorityGroup" IS DISTINCT FROM "CompanyJobOpening"."seniorityGroup")
       OR (EXCLUDED."function" IS NOT NULL AND EXCLUDED."function" IS DISTINCT FROM "CompanyJobOpening"."function")
       OR (EXCLUDED."industry" IS NOT NULL AND EXCLUDED."industry" IS DISTINCT FROM "CompanyJobOpening"."industry")
       OR (EXCLUDED."salaryMin" IS NOT NULL AND EXCLUDED."salaryMin" IS DISTINCT FROM "CompanyJobOpening"."salaryMin")
       OR (EXCLUDED."salaryMax" IS NOT NULL AND EXCLUDED."salaryMax" IS DISTINCT FROM "CompanyJobOpening"."salaryMax")
       OR (EXCLUDED."salaryCurrency" IS NOT NULL AND EXCLUDED."salaryCurrency" IS DISTINCT FROM "CompanyJobOpening"."salaryCurrency")
       OR (EXCLUDED."payAnnualMin" IS NOT NULL AND EXCLUDED."payAnnualMin" IS DISTINCT FROM "CompanyJobOpening"."payAnnualMin")
       OR (EXCLUDED."payAnnualMax" IS NOT NULL AND EXCLUDED."payAnnualMax" IS DISTINCT FROM "CompanyJobOpening"."payAnnualMax")
       OR (EXCLUDED."payAnnualMid" IS NOT NULL AND EXCLUDED."payAnnualMid" IS DISTINCT FROM "CompanyJobOpening"."payAnnualMid")
       OR (EXCLUDED."postedAt" IS NOT NULL AND EXCLUDED."postedAt" IS DISTINCT FROM "CompanyJobOpening"."postedAt")
       OR (EXCLUDED."sourceName" IS NOT NULL AND EXCLUDED."sourceName" IS DISTINCT FROM "CompanyJobOpening"."sourceName")
    `,
    payload
  )
}

/** Openings whose board listing has been archived are closed on the archive date, with its reason (job-status.ts). */
export async function closeArchivedOpenings(opts: { deadline?: number; since?: Date | null } = {}): Promise<number> {
  if (opts.since) return (await closeArchivedSince({ from: new Date(opts.since.getTime() - 86_400_000), deadline: opts.deadline })).closed
  // BATCH rows per statement: a backlog of archived listings (a mass archive) closed in
  // one UPDATE outruns the 2-minute statement timeout. Rerun-safe; leftovers wait.
  //
  // Each batch continues after the last url of the one before (keyset), so it never walks past the openings it already closed:
  // the old form restarted at the top of the url index every batch and got slower with each one, until a single statement ran
  // past the timeout (2026-11-09: "close failed after 120s"). This form (no `since`: the import finalize and the liveness pass) looks at
  // every archived posting; the nightly run uses closeArchivedSince. `p.url > $1` is spelled out: Postgres does not carry o.url > $1
  // across the join, so without it every batch walked the posting url index from the top again.
  const BATCH = 5000
  let total = 0
  let last = ''
  for (;;) {
    const rows = await prisma.$queryRawUnsafe<{ n: number; last: string | null }[]>(
      `
      WITH batch AS (
        SELECT o.id, o.url, p."archivedAt" AS at, p."closeReason" AS reason
        FROM "ExclusiveJobPosting" p
        JOIN "CompanyJobOpening" o ON o.url = p.url
        WHERE p."archivedAt" IS NOT NULL AND o."closedAt" IS NULL AND o."lastSeenAt" <= p."archivedAt"
          AND o.url > $1 AND p.url > $1
        ORDER BY o.url
        LIMIT ${BATCH}
      ), u AS (
        UPDATE "CompanyJobOpening" o
        SET "closedAt" = b.at, "closeReason" = b.reason, "updatedAt" = now()
        FROM batch b WHERE o.id = b.id
        RETURNING b.url
      )
      SELECT count(*)::int AS n, max(url) AS last FROM u
      `,
      last
    )
    const n = rows[0]?.n ?? 0
    total += n
    if (n < BATCH || !rows[0]?.last || (opts.deadline && Date.now() > opts.deadline)) return total
    last = rows[0].last
  }
}

/** Archived postings looked at per statement by closeArchivedSince: about 2 s on a cold cache (measured 2026-12-20). */
export const CLOSE_PAGE = 2_000

/**
 * The nightly close: walks the postings archived since `from` in archive order, CLOSE_PAGE of them per statement (the
 * (archivedAt, createdAt) index, keyset on archivedAt, createdAt, id), and closes their open openings. Every statement costs the same
 * however many were archived. The old form took the 5,000 matches with the lowest url, which sorted every posting archived in the
 * window on each batch: once archiving rose from ~2k to ~50k a day (2026-12-18), one statement ran past the 2-minute timeout
 * (2026-12-20, "close failed after 120s"). Stops at its deadline and returns the archive time it reached (`resumeAt`), so the next run
 * carries on from there instead of skipping the rest; null once it reached the newest.
 */
export async function closeArchivedSince(opts: { from: Date; deadline?: number }): Promise<{ closed: number; pages: number; resumeAt: Date | null }> {
  let closed = 0
  let pages = 0
  let after: { at: Date; created: Date; id: string } | null = null
  for (;;) {
    const rows: { seen: number; n: number; at: Date | null; created: Date | null; id: string | null }[] = await prisma.$queryRawUnsafe(
      `
      WITH page AS (
        SELECT p.id, p.url, p."archivedAt" AS at, p."createdAt" AS created, p."closeReason" AS reason
        FROM "ExclusiveJobPosting" p
        WHERE p."archivedAt" >= $1 ${after ? 'AND (p."archivedAt", p."createdAt", p.id) > ($2::timestamp, $3::timestamp, $4::text)' : ''}
        ORDER BY p."archivedAt", p."createdAt", p.id
        LIMIT ${CLOSE_PAGE}
      ), batch AS (
        SELECT DISTINCT ON (o.id) o.id, pg.at, pg.reason
        FROM page pg JOIN "CompanyJobOpening" o ON o.url = pg.url
        WHERE o."closedAt" IS NULL AND o."lastSeenAt" <= pg.at
      ), u AS (
        UPDATE "CompanyJobOpening" o
        SET "closedAt" = b.at, "closeReason" = b.reason, "updatedAt" = now()
        FROM batch b WHERE o.id = b.id
        RETURNING o.id
      ), tail AS (
        SELECT at, created, id FROM page ORDER BY at DESC, created DESC, id DESC LIMIT 1
      )
      SELECT (SELECT count(*)::int FROM page) AS seen, (SELECT count(*)::int FROM u) AS n,
        (SELECT at FROM tail) AS at, (SELECT created FROM tail) AS created, (SELECT id FROM tail) AS id
      `,
      ...(after ? [opts.from, after.at, after.created, after.id] : [opts.from])
    )
    pages++
    const { seen = 0, n = 0, at = null, created = null, id = null } = rows[0] ?? {}
    closed += n
    if (seen < CLOSE_PAGE || !at || !created || !id) return { closed, pages, resumeAt: null }
    after = { at, created, id }
    if (opts.deadline && Date.now() > opts.deadline) return { closed, pages, resumeAt: at }
  }
}

/** Open openings looked at per sweep statement: about 8-15 s on a cold cache (measured 2026-11-15), far inside the 2-minute statement timeout. */
export const SWEEP_WINDOW = 10_000

/**
 * The catch-all for openings the nightly pass missed (a run that failed, a posting archived before its opening was copied): walks the open
 * openings in url order, a fixed window of SWEEP_WINDOW per statement, and closes those whose posting is archived. It replaces the Sunday
 * sweep of every archived posting, which joined two 1.5M-row url indexes and ran past the 2-minute statement timeout every Sunday
 * (2026-11-08, 11-09, 11-15): its last batch, finding few matches, walked both indexes to the end.
 *
 * Each statement costs the same however many openings it closes. The run stops at its deadline and returns where it stopped (`after`), so
 * the next night carries on from there; null once it reaches the last opening, so the next night starts over from the top.
 */
export async function sweepOpenOpenings(opts: { after: string | null; deadline: number }): Promise<{ closed: number; windows: number; after: string | null }> {
  let after = opts.after ?? ''
  let closed = 0
  let windows = 0
  for (;;) {
    const rows = await prisma.$queryRawUnsafe<{ seen: number; n: number; last: string | null }[]>(
      `
      WITH win AS (
        SELECT o.id, o.url, o."lastSeenAt"
        FROM "CompanyJobOpening" o
        WHERE o."closedAt" IS NULL AND o.url > $1
        ORDER BY o.url
        LIMIT ${SWEEP_WINDOW}
      ), batch AS (
        SELECT w.id, p."archivedAt" AS at, p."closeReason" AS reason
        FROM win w JOIN "ExclusiveJobPosting" p ON p.url = w.url
        WHERE p."archivedAt" IS NOT NULL AND w."lastSeenAt" <= p."archivedAt"
      ), u AS (
        UPDATE "CompanyJobOpening" o
        SET "closedAt" = b.at, "closeReason" = b.reason, "updatedAt" = now()
        FROM batch b WHERE o.id = b.id
        RETURNING o.id
      )
      SELECT (SELECT count(*)::int FROM win) AS seen, (SELECT count(*)::int FROM u) AS n, (SELECT max(url) FROM win) AS last
      `,
      after
    )
    windows++
    const { seen = 0, n = 0, last = null } = rows[0] ?? {}
    closed += n
    if (seen < SWEEP_WINDOW || !last) return { closed, windows, after: null }
    after = last
    if (Date.now() > opts.deadline) return { closed, windows, after }
  }
}
