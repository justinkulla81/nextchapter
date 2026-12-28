import 'server-only'
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { getTitleDetail, type TitleJob } from '@/lib/seo/job-titles'
import { baseTitle, titleSlug } from '@/lib/seo/job-title-rules'
import { memoTtl, retryOnPoolTimeout, sharedLoad } from '@/lib/db/heavy'
import { withStatementTimeout } from '@/lib/db/statement-timeout'
import { getConfirmedGhostIds } from '@/lib/jobs/job-dismiss-server'
import { EMPLOYER_ATS_SQL_PATTERN } from '@/lib/jobs/employer-ats'
import {
  OFFERED_SOURCE_CATEGORIES,
  PUBLIC_JOB_GHOST_AGE_DAYS,
  PUBLIC_JOB_MIN_DESCRIPTION,
  PUBLIC_JOB_MIN_INDEX_DESCRIPTION,
  PUBLIC_JOB_SITEMAP_SHARDS,
  PUBLIC_JOB_VERIFIED_DAYS,
  cleanCompanyText,
  isPublicJob,
  isViewableJob,
  type PublicJobRow,
} from '@/lib/jobs/public-job-page'

// Database side of the public job pages (rules: public-job-page.ts).

export const PUBLIC_JOB_SELECT = {
  id: true,
  title: true,
  companyName: true,
  location: true,
  description: true,
  url: true,
  status: true,
  archivedAt: true,
  closeReason: true,
  expiresAt: true,
  lastVerifiedAt: true,
  createdAt: true,
  postedAt: true,
  disclosure: true,
  distribution: true,
  institutionScopeId: true,
  orgScopeId: true,
  source: true,
  employmentType: true,
  locationCountry: true,
  locationState: true,
  locationCity: true,
  workArrangement: true,
  reopenCount: true,
  repostCount: true,
  directListing: true,
  sourceCategory: true,
  salaryMin: true,
  salaryMax: true,
  salaryCurrency: true,
  payPeriod: true,
  postingSignals: true,
  noExperiencePhrase: true,
  trainingPhrase: true,
  externalJobId: true,
  requisitionId: true,
  company: { select: { website: true } },
} satisfies Prisma.ExclusiveJobPostingSelect

/** PUBLIC_JOB_SELECT without the posting text: a list that never shows it should not pull it (about 2 KB a row). */
const { description: _description, ...listSelect } = PUBLIC_JOB_SELECT
export const PUBLIC_JOB_LIST_SELECT = listSelect

/**
 * Marks each row with whether its posting text is long enough for isPublicJob (PUBLIC_JOB_MIN_DESCRIPTION characters), checked in the
 * database so no text is sent: the ids of the rows that pass, ~25 bytes each. It used to send each row's first 200 characters, ~37k calls
 * and ~2.2M rows a day (2026-11-17 egress alert). octet_length() first, so a long text is not read from TOAST storage just to count it
 * (same test as PUBLIC_JOB_ROW_RULES_SQL). `description` is null on these rows: no list shows the posting text.
 */
export async function withDescriptionStubs<T extends { id: string }>(rows: T[]): Promise<(T & { description: null; hasMinDescription: boolean })[]> {
  if (!rows.length) return []
  const long = await prisma.$queryRaw<{ id: string }[]>(
    Prisma.sql`SELECT id FROM "ExclusiveJobPosting" WHERE id IN (${Prisma.join(rows.map((r) => r.id))})
      AND (octet_length(description) >= ${PUBLIC_JOB_MIN_DESCRIPTION * 4}::int OR length(description) >= ${PUBLIC_JOB_MIN_DESCRIPTION}::int)`
  )
  const ok = new Set(long.map((x) => x.id))
  return rows.map((r) => ({ ...r, description: null, hasMinDescription: ok.has(r.id) }))
}

/**
 * The job, or null when it has no public page (closed, private, not verified…). The row is read without its posting text first, and the
 * text (~4.4 KB on average) only when everything else says the page shows the job: about one job-page render in eight is a closed or
 * private job, and each read the whole text only to drop it (~55k a day, 2026-11-17). The text comes from the shared data cache
 * (jobPostingText), so a re-render after a deploy reads only the narrow row.
 */
export async function getPublicJob(id: string, opts: { sharedRow?: boolean } = {}): Promise<PublicJobRow | null> {
  if (!/^[a-z0-9]{10,40}$/i.test(id)) return null
  const readRow = () => retryOnPoolTimeout(() => prisma.exclusiveJobPosting.findUnique({ where: { id }, select: PUBLIC_JOB_LIST_SELECT }))
  const [row, ghosts] = await Promise.all([
    opts.sharedRow ? sharedLoad(`job-row:${id}`, JOB_ROW_SHARED_SEC, readRow) : readRow(),
    retryOnPoolTimeout(() => getConfirmedGhostIds()),
  ])
  const now = Date.now()
  // Every rule but the text's length; that one is checked on the text itself below.
  if (!row || !isViewableJob({ ...row, description: null, hasMinDescription: true }, now, ghosts.has(row.id))) return null
  const job = { ...row, description: await jobPostingText(id) }
  if (!isViewableJob(job, now, ghosts.has(job.id))) return null
  return { ...job, companyName: cleanCompanyText(job.companyName) }
}

/**
 * How long a job's posting text is kept in the shared data cache. The data cache outlives a deploy; the page cache (ISR) does not, so
 * after every production deploy crawlers re-rendered job pages and each render read the text again: ~128k reads in 7 hours, ~2.2 GB
 * a day, the top statement in the 2026-11-19 egress alert (11.6 GB a day). Seven days since 2026-12-19 (was three, the page's CDN
 * lifetime): the text read was still the top request-path statement, ~227,000 reads a day of ~4 KB (~0.9 GB a day), almost all of
 * them jobs whose three-day copy had run out while the job stayed open (~6,500 new jobs a day). A posting whose text is edited shows
 * the old text up to seven days. Whether the job is still public, its title, pay and place are decided on the live row above, never on
 * this copy, so a closed job leaves when it did before (when the page's CDN copy runs out or the next deploy).
 */
const JOB_TEXT_SHARED_SEC = 7 * 86400

/**
 * The job page's row (sharedRow, 2026-12-20): kept a day in the shared data cache, so the renders after each deploy, when the CDN copy
 * is gone, do not each read it again (~242k reads a day of ~1 KB, Nov 12-Dec 20, and growing with the board). A job that closes, is
 * retitled or repriced shows the change within a day; the CDN copy of the page already kept a closed job up to three days.
 * Applying and saving (apply-save, resume-match) read the live row.
 */
const JOB_ROW_SHARED_SEC = 86400

/** Where a job sits (industry, function, occupation, level, skills, employer): kept a week, since import sets it and it rarely moves. */
const JOB_TAGS_SHARED_SEC = 7 * 86400

export function getJobPageTags(id: string) {
  return sharedLoad(`job-tags:${id}`, JOB_TAGS_SHARED_SEC, () =>
    retryOnPoolTimeout(() =>
      prisma.exclusiveJobPosting.findUnique({
        where: { id },
        select: { industry: true, targetFunction: true, socCode: true, level: true, skills: true, company: { select: { id: true, canonicalNameNormalized: true, sizeBand: true } } },
      })
    ),
    { reviveDates: false }
  )
}

function jobPostingText(id: string): Promise<string | null> {
  return sharedLoad(
    `job-text:${id}`,
    JOB_TEXT_SHARED_SEC,
    () => retryOnPoolTimeout(() => prisma.exclusiveJobPosting.findUnique({ where: { id }, select: { description: true } })).then((r) => r?.description ?? null),
    { reviveDates: false }
  )
}

/**
 * "Title at Company" for each id that still has a public page (the same rule as getPublicJob), in one read without the posting text.
 * The lead lifecycle cron (every 5 minutes) called getPublicJob once per saved job, each with the full description (~5 KB), only to
 * print this label: ~16,000 full-text reads a day for 57 jobs (2026-11-17).
 */
export async function publicJobLabels(ids: string[]): Promise<Map<string, string>> {
  const valid = [...new Set(ids)].filter((id) => /^[a-z0-9]{10,40}$/i.test(id))
  const out = new Map<string, string>()
  if (valid.length === 0) return out
  const [rows, ghosts] = await Promise.all([
    retryOnPoolTimeout(() => prisma.exclusiveJobPosting.findMany({ where: { id: { in: valid } }, select: PUBLIC_JOB_LIST_SELECT })).then(withDescriptionStubs),
    retryOnPoolTimeout(() => getConfirmedGhostIds()),
  ])
  const now = Date.now()
  for (const job of rows) {
    if (!job.title || !isViewableJob(job, now, ghosts.has(job.id))) continue
    const company = cleanCompanyText(job.companyName)
    out.set(job.id, company ? `${job.title} at ${company}` : job.title)
  }
  return out
}

// The allowlist's fixed rules — IDENTICAL to the WHERE of the partial index
// "ExclusiveJobPosting_public_page_shard_idx" (prisma/manual/2026-10-22-public-job-pages.sql),
// or the planner won't use it.
export const PUBLIC_JOB_STATIC_SQL = Prisma.sql`
  status = 'approved'
  AND "archivedAt" IS NULL
  AND "closeReason" IS NULL
  AND disclosure = 'OPEN'
  AND distribution = 'OPEN'
  AND "institutionScopeId" IS NULL
  AND "orgScopeId" IS NULL
  AND source IN ('ats_feed', 'admin', 'employer', 'recruiter')
  AND length(description) >= 200
  AND ("employmentType" IS NULL OR "employmentType" NOT IN ('internship', 'co_op', 'coop'))
  AND title !~* '\\m(intern|interns|internships?|student trainee)\\M'
  AND ("locationCountry" = 'US' OR ("locationCountry" IS NULL AND "locationState" IS NOT NULL))
  AND COALESCE("reopenCount", 0) < 2
  AND COALESCE("repostCount", 0) < 2`

/**
 * The same fixed rules for a read that checks rows one by one after an index has picked them (the "similar jobs" reads), with the
 * description test made cheap. length() counts characters, so it fetched and decompressed every candidate's full description from
 * TOAST storage: ~200 descriptions per occupation read, the largest single source of disk reads in the 2026-11-16 weekly database report.
 * octet_length() reads the stored size without that, and a description of 800+ bytes has at least 200 characters (UTF-8 is at most 4
 * bytes a character), so length() now runs only on short descriptions, which are stored inline. Same rows as PUBLIC_JOB_STATIC_SQL
 * (src/test/public-job-row-rules.test.ts keeps the two in step); not for a WHERE that should use the partial index.
 */
export const PUBLIC_JOB_ROW_RULES_SQL = Prisma.sql`
  status = 'approved'
  AND "archivedAt" IS NULL
  AND "closeReason" IS NULL
  AND disclosure = 'OPEN'
  AND distribution = 'OPEN'
  AND "institutionScopeId" IS NULL
  AND "orgScopeId" IS NULL
  AND source IN ('ats_feed', 'admin', 'employer', 'recruiter')
  AND (octet_length(description) >= 800 OR length(description) >= 200)
  AND ("employmentType" IS NULL OR "employmentType" NOT IN ('internship', 'co_op', 'coop'))
  AND title !~* '\\m(intern|interns|internships?|student trainee)\\M'
  AND ("locationCountry" = 'US' OR ("locationCountry" IS NULL AND "locationState" IS NOT NULL))
  AND COALESCE("reopenCount", 0) < 2
  AND COALESCE("repostCount", 0) < 2`

/** The time-dependent rules without the confirmed-ghost check, for a read that drops confirmed ghosts itself (publicJobsInShard). */
export const PUBLIC_JOB_LIVE_DATES_SQL = Prisma.sql`
  "lastVerifiedAt" > now() - make_interval(days => ${PUBLIC_JOB_VERIFIED_DAYS}::int)
  AND ("expiresAt" IS NULL OR "expiresAt" > now())
  AND ("createdAt" > now() - make_interval(days => ${PUBLIC_JOB_GHOST_AGE_DAYS}::int)
       OR ("directListing" AND COALESCE("reopenCount", 0) = 0 AND COALESCE("repostCount", 0) = 0))`

// The time-dependent rules, applied on top of the index.
export const PUBLIC_JOB_LIVE_SQL = Prisma.sql`
  ${PUBLIC_JOB_LIVE_DATES_SQL}
  AND NOT EXISTS (
    SELECT 1 FROM "JobPostingFlag" f WHERE f."postingId" = "ExclusiveJobPosting".id AND f."adminDecision" = 'confirmed_ghost'
  )`

/**
 * The jobs we ask search engines to take (the sitemap and the pushes to Google and Bing), a smaller set than every public job:
 * the ones that state pay (Google for Jobs shows pay) or are entry-level or need no experience. Every other public job keeps
 * its page and is still found through links; it is just not offered. On 2026-10-26 that was about 45,000 of 176,000 live jobs.
 */
export const PUBLIC_JOB_OFFERED_SQL = Prisma.sql`(
  ("salaryMin" IS NOT NULL AND "payPeriod" IN ('year', 'hour'))
  OR level = 'ENTRY_IC'
  OR 'no_experience_ok' = ANY("postingSignals")
)`

/**
 * The jobs offered to search engines (sitemap, Google Indexing API, IndexNow) must be on the employer's own career system: flagged
 * direct by the crawler, an 'employer' source, or linked on an employer applicant tracking system (employer-ats.ts, owner decision
 * 2026-11-13). Jobs linked through an aggregator such as Jooble keep their page for members but are noindex (isIndexableJob) and are
 * reported to Google and Bing as removed (owner decision, 2026-11-04). Same rule as isDirectJob in public-job-page.ts.
 */
export const PUBLIC_JOB_SEARCH_SQL = Prisma.sql`(
  "directListing" IS TRUE OR "sourceCategory" = 'employer'
  OR "sourceCategory" IN (${Prisma.raw(OFFERED_SOURCE_CATEGORIES.map((c) => `'${c}'`).join(', '))})
  OR ("sourceCategory" IS DISTINCT FROM 'aggregator' AND url ~* ${Prisma.raw(`'${EMPLOYER_ATS_SQL_PATTERN}'`)})
)`

/**
 * The fixed rules for a job in the sitemap: PUBLIC_JOB_STATIC_SQL, PUBLIC_JOB_SEARCH_SQL and the posting's own text of
 * PUBLIC_JOB_MIN_INDEX_DESCRIPTION bytes. That many bytes is always over the 200 characters PUBLIC_JOB_STATIC_SQL asks for (UTF-8 is at
 * most 4 bytes a character), so that test, which unpacks every description, is left out: same jobs.
 *
 * IDENTICAL to the WHERE of "ExclusiveJobPosting_sitemap_shard_idx" (prisma/manual/2026-12-28-job-sitemap-shard-idx.sql), with no passed
 * values, or Postgres won't use it and a file reads for minutes. src/test/job-sitemap-index.test.ts fails when they drift: rebuild the
 * index before deploying a changed rule (a new applicant tracking host, say).
 */
export const PUBLIC_JOB_SITEMAP_SQL = Prisma.sql`
  ${Prisma.raw(PUBLIC_JOB_STATIC_SQL.sql.replace(/\n\s*AND length\(description\) >= 200/, '').trim())}
  AND ${PUBLIC_JOB_SEARCH_SQL}
  AND octet_length(description) >= ${Prisma.raw(String(PUBLIC_JOB_MIN_INDEX_DESCRIPTION))}`

/**
 * Feed jobs in shard `shard` (0–15): the public allowlist, listed on the employer's own career system (directListing),
 * never hourly pay. For the aggregator feeds (src/lib/syndication/job-feed-server.ts).
 */
export async function feedJobIdsInShard(shard: number): Promise<{ id: string }[]> {
  if (!Number.isInteger(shard) || shard < 0 || shard >= PUBLIC_JOB_SITEMAP_SHARDS) return []
  return prisma.$queryRaw<{ id: string }[]>`
    SELECT id FROM "ExclusiveJobPosting"
    WHERE ${PUBLIC_JOB_STATIC_SQL}
      AND (hashtext(id) & 15) = ${shard}::int
      AND ${PUBLIC_JOB_LIVE_SQL}
      AND "directListing"
      AND ("payPeriod" IS NULL OR "payPeriod" <> 'hour')
    ORDER BY id`
}

/**
 * One job sitemap file: every public job in shard `shard` (0–15) whose page is indexable (the posting's own text, 1,500+ bytes), with
 * its last verification. Not narrowed to PUBLIC_JOB_OFFERED_SQL: Google for Jobs lists any complete posting, pay stated or not, and
 * Indeed-style coverage means offering all of them. The Indexing API push (200 a day) stays on the offered set.
 */
export async function publicJobsInShard(shard: number): Promise<{ id: string; lastVerifiedAt: Date }[]> {
  if (!Number.isInteger(shard) || shard < 0 || shard >= PUBLIC_JOB_SITEMAP_SHARDS) return []
  // The confirmed ghosts are read once and dropped here, not checked per row in SQL: the NOT EXISTS probed the flag table's index once for
  // each of a file's ~16,000 jobs, ~32,000 of the ~56,000 buffers a file took (#22 by database time in the 2026-11-17 statement stats).
  // Answered from ExclusiveJobPosting_sitemap_shard_idx alone, in id order: opening each job's row for its id and date took 8.5 s and
  // ~120 MB of disk a file, ~93 times a day (#3 by database time in the 2026-12-28 report).
  // Read directly, not through getConfirmedGhostIds, so a failed read fails the file (never cached; the last good file stays served)
  // instead of letting a ghost in. Same URLs as before.
  const [rows, ghosts] = await Promise.all([
    prisma.$queryRaw<{ id: string; lastVerifiedAt: Date }[]>`
      SELECT id, "lastVerifiedAt" FROM "ExclusiveJobPosting"
      WHERE ${PUBLIC_JOB_SITEMAP_SQL}
        AND (hashtext(id) & 15) = ${shard}::int
        AND ${PUBLIC_JOB_LIVE_DATES_SQL}
      ORDER BY id
      LIMIT 50000`,
    prisma.jobPostingFlag.findMany({ where: { adminDecision: 'confirmed_ghost' }, select: { postingId: true }, distinct: ['postingId'] }),
  ])
  const ghost = new Set(ghosts.map((g) => g.postingId))
  return ghost.size ? rows.filter((r) => !ghost.has(r.id)) : rows
}

/**
 * Every public job (the page allowlist) in shard `shard` (0–15) with its dates — the syndication crons' (src/lib/syndication)
 * view of it. `offered` says whether it is also one we ask search engines to take; a job that is public but not offered must
 * never be reported to a search engine as gone.
 */
export async function publicJobIdsInShard(shard: number): Promise<{ id: string; createdAt: Date; postedAt: Date | null; offered: boolean; value: number }[]> {
  if (!Number.isInteger(shard) || shard < 0 || shard >= PUBLIC_JOB_SITEMAP_SHARDS) return []
  // value: stated pay and an employer-system listing, the part of googleJobPriority that comes from the row (src/lib/syndication/syndication.ts).
  // Confirmed ghosts are dropped after the read, as publicJobsInShard does: the per-row NOT EXISTS probed the flag index for each of a
  // shard's ~15,000 jobs (#32 by database time in the 2026-11-17 statement stats). Read directly, so a failed read fails the run instead
  // of reporting a ghost as live. Same ids as before.
  const [rows, ghosts] = await Promise.all([
    prisma.$queryRaw<{ id: string; createdAt: Date; postedAt: Date | null; offered: boolean; value: number }[]>`
      SELECT id, "createdAt", "postedAt", ${PUBLIC_JOB_OFFERED_SQL} AS offered,
        (CASE WHEN "salaryMin" IS NOT NULL AND "payPeriod" = 'year' THEN 3 WHEN "salaryMin" IS NOT NULL AND "payPeriod" = 'hour' THEN 1 ELSE 0 END
          + CASE WHEN "directListing" THEN 2 ELSE 0 END)::int AS value FROM "ExclusiveJobPosting"
      WHERE ${PUBLIC_JOB_SITEMAP_SQL}
        AND (hashtext(id) & 15) = ${shard}::int
        AND ${PUBLIC_JOB_LIVE_DATES_SQL}
      ORDER BY id`,
    prisma.jobPostingFlag.findMany({ where: { adminDecision: 'confirmed_ghost' }, select: { postingId: true }, distinct: ['postingId'] }),
  ])
  const ghost = new Set(ghosts.map((g) => g.postingId))
  return ghost.size ? rows.filter((r) => !ghost.has(r.id)) : rows
}

/**
 * Full rows for ids from publicJobIdsInShard, re-checked against the allowlist (a job can
 * close between the two reads). The confirmed-ghost rule was already applied in SQL.
 */
export async function publicJobRowsByIds(ids: string[]): Promise<PublicJobRow[]> {
  if (ids.length === 0) return []
  const rows = await prisma.exclusiveJobPosting.findMany({ where: { id: { in: ids } }, select: PUBLIC_JOB_SELECT })
  const now = Date.now()
  return rows.filter((r) => isPublicJob(r, now))
}

export interface SimilarJob {
  id: string
  title: string
  locationCity: string | null
  locationState: string | null
}

/**
 * Other open roles at the same employer, for the "More roles at this employer" links on a public job page. Same rules as the
 * sitemap (an indexable, live, employer-system listing), so a link never points at a page that is kept out of search.
 * Filtered on companyId (indexed), so it reads only that employer's rows. A failed read returns an empty list.
 */
export async function similarJobsAtCompany(companyId: string | null | undefined, excludeId: string, limit = 6): Promise<SimilarJob[]> {
  if (!companyId) return []
  try {
    // The page's own job is dropped here, after the read, so one read serves every job page of the employer.
    const rows = (await employerRoles(companyId)).filter((r) => r.id !== excludeId)
    return pickSimilarJobs(rows, limit)
  } catch {
    return []
  }
}

/**
 * How long the "similar jobs" reads are kept: on the instance an hour, in the shared data cache 12 hours (owner decision 2026-11-15,
 * Supabase egress). At an hour they were re-read all day for ~1,000 occupations and every employer a crawl touched: ~1.6 GB a day.
 * A job that closes can stay in these links up to 12 hours; the job page itself is already cached up to 3 days.
 */
const SIMILAR_INSTANCE_MS = 60 * 60_000
const SIMILAR_SHARED_SEC = 12 * 3600

// How many rows one cached read keeps: the most any caller asks for (6 links, three candidates each) plus the page's own job.
const SIMILAR_CACHED_ROWS = 25

/**
 * An employer's newest public roles, read once and shared. Every job page of the employer used to run this query again, and a crawl
 * makes hundreds of thousands of such page views a day (351k reads between 2026-11-06 and 11-07), which was a large share of the
 * database's disk reads and outbound data (Supabase Disk IO and egress warnings). Kept on the instance for ten minutes and in the
 * shared data cache for an hour; a failed or slow read throws, so it is never stored.
 */
const employerRoles = memoTtl(SIMILAR_INSTANCE_MS, (companyId: string) => companyId, (companyId: string) =>
  sharedLoad(`similar-at-company:${companyId}`, SIMILAR_SHARED_SEC, () => loadEmployerRoles(companyId), { reviveDates: false }))

async function loadEmployerRoles(companyId: string): Promise<SimilarJob[]> {
  // One pass over the employer's newest 150 open rows, read by the (companyId, lastVerifiedAt) partial index; the public rules are
  // worked out on those rows as they are read, and the read stops once 25 pass. It used to pick the 150 ids first and then look each
  // one up again by id, with the character count of every description (PUBLIC_JOB_ROW_RULES_SQL): ~330 buffers a call, 79,000 calls a
  // day (2026-11-17). Single pass: ~45. Never the public rules on all of a large employer's rows (~10,000; 2-7 s a view, 2026-11-05).
  return withStatementTimeout(
    prisma.$queryRaw<SimilarJob[]>`
      SELECT id, title, "locationCity", "locationState" FROM (
        SELECT id, title, "locationCity", "locationState", "lastVerifiedAt",
          (${PUBLIC_JOB_ROW_RULES_SQL}
            AND ${PUBLIC_JOB_SEARCH_SQL}
            AND octet_length(description) >= ${PUBLIC_JOB_MIN_INDEX_DESCRIPTION}
            AND ${PUBLIC_JOB_LIVE_SQL}) AS public
        FROM "ExclusiveJobPosting"
        WHERE "companyId" = ${companyId}
          AND status = 'approved' AND "archivedAt" IS NULL AND "closeReason" IS NULL
        ORDER BY "lastVerifiedAt" DESC
        LIMIT 150
      ) recent
      WHERE public
      ORDER BY "lastVerifiedAt" DESC
      LIMIT ${SIMILAR_CACHED_ROWS}`,
    3_000
  )
}

/** One link per distinct title and place, so a company that posts the same role in ten offices does not fill the block. */
export function pickSimilarJobs(rows: SimilarJob[], limit: number): SimilarJob[] {
  const seen = new Set<string>()
  const out: SimilarJob[] = []
  for (const r of rows) {
    const key = `${r.title.trim().toLowerCase()}|${r.locationCity ?? ''}|${r.locationState ?? ''}`
    if (seen.has(key)) continue
    seen.add(key)
    out.push(r)
    if (out.length >= limit) break
  }
  return out
}

export interface LikeJob { id: string; title: string; companyName: string; locationCity: string | null; locationState: string | null }

interface LikeKey { socCode: string | null; targetFunction: string | null; level: string | null }
type LikeRow = LikeJob & { companyId: string | null; direct: boolean }
// The most rows one read keeps: the occupation's newest 200 (or the function's 300) that pass the public rules.
const SIMILAR_LIKE_CACHED_ROWS = 300

/**
 * The candidates behind similarJobsLike, read once per occupation (or per function and level) and shared. Job pages ran this query on every
 * view: 80,000 reads in the 7.5 hours to 2026-11-07 22:48 UTC, the largest reader of the database's disk (Supabase Disk IO warning). The
 * key holds only the occupation: the page's state, its own job and its own employer are applied after the read (similarJobsLike), because
 * a key per state and employer is a key a crawl never repeats. Kept on the instance for ten minutes and in the shared data cache for an
 * hour; a failed or slow read throws, so it is never stored.
 */
/**
 * The cache key of a job's "similar jobs" read: the occupation code alone when the job has one, because that read uses nothing else.
 * Function and level were in the key too, so one occupation filled a cache entry per function and level its jobs carried: 460 codes,
 * yet 29,000 reads a day (2026-11-17).
 */
export function likeKey(job: { socCode?: string | null; targetFunction?: string | null; level?: string | null }): LikeKey {
  return job.socCode
    ? { socCode: job.socCode, targetFunction: null, level: null }
    : { socCode: null, targetFunction: job.targetFunction ?? null, level: job.level ?? null }
}

const likeRoles = memoTtl(SIMILAR_INSTANCE_MS, (k: LikeKey) => JSON.stringify(k), (k: LikeKey) =>
  sharedLoad(`similar-like-v2:${JSON.stringify(k)}`, SIMILAR_SHARED_SEC, () => loadLikeRoles(k), { reviveDates: false }))

async function loadLikeRoles(job: LikeKey): Promise<LikeRow[]> {
  // With an occupation code: one pass over the occupation's newest 200 open rows, read by the (socCode, lastVerifiedAt) partial index,
  // the public rules worked out on those rows as they are read (the same shape as loadEmployerRoles). It used to look each of the 200 up
  // again by id and count every description's characters: ~1,800 buffers and ~1 s a call cold, 29,000 calls a day (2026-11-17). Single
  // pass: ~210 buffers, 73 ms cold.
  if (job.socCode) {
    return withStatementTimeout(
      prisma.$queryRaw<LikeRow[]>`
        SELECT id, title, "companyName", "locationCity", "locationState", "companyId", direct FROM (
          SELECT id, title, "companyName", "locationCity", "locationState", "companyId", "lastVerifiedAt",
            ("directListing" OR "sourceCategory" = 'employer') AS direct,
            (${PUBLIC_JOB_ROW_RULES_SQL} AND ${PUBLIC_JOB_LIVE_SQL}) AS public
          FROM "ExclusiveJobPosting"
          WHERE "socCode" = ${job.socCode}
            AND status = 'approved' AND "archivedAt" IS NULL AND "closeReason" IS NULL
          ORDER BY "lastVerifiedAt" DESC NULLS LAST
          LIMIT 200
        ) recent
        WHERE public
        ORDER BY "lastVerifiedAt" DESC
        LIMIT ${SIMILAR_LIKE_CACHED_ROWS}`,
      3_000,
    )
  }
  // About 28% of live jobs carry no occupation code (the feed did not send one). Those match on function and level instead, read from the
  // board's narrow copy (BoardLightRow, ~0.5 s; the wide table has no index on function and took over 8 s), newest first, then the public
  // rules on those ids in the wide table.
  return withStatementTimeout(
    prisma.$queryRaw<LikeRow[]>`
      WITH recent AS MATERIALIZED (
        SELECT id FROM "BoardLightRow"
        WHERE "targetFunction" = ${job.targetFunction}
          ${job.level ? Prisma.sql`AND level = ${job.level}` : Prisma.empty}
          AND status = 'approved' AND "archivedAt" IS NULL
        ORDER BY "postedAt" DESC NULLS LAST
        LIMIT 300
      )
      SELECT id, title, "companyName", "locationCity", "locationState", "companyId",
             ("directListing" OR "sourceCategory" = 'employer') AS direct FROM "ExclusiveJobPosting"
      WHERE id IN (SELECT id FROM recent)
        AND ${PUBLIC_JOB_ROW_RULES_SQL}
        AND ${PUBLIC_JOB_LIVE_SQL}
      ORDER BY "lastVerifiedAt" DESC
      LIMIT ${SIMILAR_LIKE_CACHED_ROWS}`,
    3_000,
  )
}

/**
 * Open jobs like one: the same occupation (SOC code, which is indexed), in the same state first, employers on their own career system
 * first, newest first, at most two per employer. Reads only the occupation's newest rows by cheap columns, then applies the full public
 * rules to those (the same shape as similarJobsAtCompany, because the occupation's rows number in the thousands). `excludeCompanyId` leaves
 * out the employer a page already lists on its own. A failed or slow read (3 seconds) gives none.
 */
export async function similarJobsLike(job: { id: string; socCode: string | null | undefined; targetFunction?: string | null; level?: string | null; locationState: string | null | undefined; excludeCompanyId?: string | null }, limit = 6): Promise<LikeJob[]> {
  const byCode = !!job.socCode
  if (!byCode && !job.targetFunction) return []
  try {
    const read = await likeRoles(likeKey(job))
    // The page's own job and employer are dropped here, after the read, so one read serves every job page with the same occupation.
    const state = job.locationState ?? null
    const sameState = (r: LikeRow) => (r.locationState ?? null) === state
    // Same order as the query had: this state first, then employer-system listings, then newest (the read is already newest first and direct-flagged, and sort is stable).
    const rows = read
      .filter((r) => r.id !== job.id && !(job.excludeCompanyId && r.companyId === job.excludeCompanyId))
      .sort((a, b) => Number(sameState(b)) - Number(sameState(a)) || Number(b.direct) - Number(a.direct))
    const perCompany = new Map<string, number>()
    const seen = new Set<string>()
    const out: LikeJob[] = []
    for (const r of rows) {
      const company = cleanCompanyText(r.companyName)
      const key = `${company}|${r.title.trim().toLowerCase()}|${r.locationCity ?? ''}`
      if (seen.has(key) || (perCompany.get(company) ?? 0) >= 2) continue
      seen.add(key)
      perCompany.set(company, (perCompany.get(company) ?? 0) + 1)
      out.push({ id: r.id, title: r.title, companyName: company, locationCity: r.locationCity, locationState: r.locationState })
      if (out.length >= limit) break
    }
    return out
  } catch {
    return []
  }
}

/**
 * What a job page with no live listing can say: what the job was, the same title open elsewhere, and the employer's other open roles. Null
 * only when no such id exists. A failed read of the job itself throws (the page then errors and is not cached) and a failed read of the
 * extras leaves them empty: both used to come back as null, so the page answered 404 and the data cache kept that for days. Search Console
 * listed 94,992 such 404s on 2026-11-10; every one of 200 sampled ids exists in the database (131 closed, 69 still live).
 */
export async function getClosedJobContext(id: string): Promise<{ title: string; companyName: string; place: string | null; similar: SimilarJob[]; sameTitle: TitleJob[] } | null> {
  if (!/^[a-z0-9]{10,40}$/i.test(id)) return null
  const row = await retryOnPoolTimeout(() => prisma.exclusiveJobPosting.findUnique({ where: { id }, select: { title: true, companyName: true, disclosure: true, companyId: true, locationCity: true, locationState: true, location: true, socCode: true, targetFunction: true, level: true } }))
  if (!row) return null
  const confidential = row.disclosure !== 'OPEN'
  const [similar, detail] = await Promise.all([
    confidential ? Promise.resolve([] as SimilarJob[]) : similarJobsAtCompany(row.companyId, id).catch(() => [] as SimilarJob[]),
    // The title's own page figures (stored, cheap): the newest open jobs with this title anywhere. Titles too rare for a page give none.
    getTitleDetail(titleSlug(baseTitle(row.title))).catch(() => null),
  ])
  const sameTitle = await sameTitleOrLikeIt((detail?.jobs ?? []).filter((j) => j.id !== id).slice(0, 8), { id, socCode: row.socCode, targetFunction: row.targetFunction, level: row.level, locationState: row.locationState }).catch(() => [] as TitleJob[])
  return {
    title: row.title,
    companyName: confidential ? '' : cleanCompanyText(row.companyName),
    place: row.locationCity && row.locationState ? `${row.locationCity}, ${row.locationState}` : row.location || row.locationState,
    similar,
    sameTitle,
  }
}

/** The same title's open jobs when its page has any; otherwise (a rare title) open jobs in the same occupation (similarJobsLike). */
async function sameTitleOrLikeIt(sameTitle: TitleJob[], job: { id: string; socCode: string | null; targetFunction: string | null; level: string | null; locationState: string | null }): Promise<TitleJob[]> {
  if (sameTitle.length > 0) return sameTitle
  const like = await similarJobsLike(job)
  return like.map((j) => ({ id: j.id, title: j.title, company: j.companyName, location: j.locationCity && j.locationState ? `${j.locationCity}, ${j.locationState}` : j.locationState, postedAt: '', pay: null }))
}
