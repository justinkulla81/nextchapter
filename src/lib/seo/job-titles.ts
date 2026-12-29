import 'server-only'
import { unstable_cache } from 'next/cache'
import { createHash } from 'node:crypto'
import { heavy, memoTtl, sharedLoad } from '@/lib/db/heavy'
import { readBoardFigure } from '@/lib/jobs/stored-board-figures'
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { withStatementTimeout } from '@/lib/db/statement-timeout'
import { PUBLIC_JOB_LIST_SELECT, withDescriptionStubs } from '@/lib/jobs/public-job-page-server'
import { getConfirmedGhostIds } from '@/lib/jobs/job-dismiss-server'
import { isPublicJob } from '@/lib/jobs/public-job-page'
import { stateName, stateSlug } from '@/lib/seo/states'
import { STATE_NAMES } from '@/lib/workforce/places'
import { TITLE_MIN_JOBS, TITLE_MIN_PAY, displayTitle, titleSlug, GENERIC_TITLES } from '@/lib/seo/job-title-rules'
import { modalFunction } from '@/lib/pay/ai-premium'
import { computeTitlePlaces, parsePlace, PLACE_MIN_SHOWN, type PlaceIndexRow, type TitlePlace } from '@/lib/seo/job-title-places'

// Data for the salary pages (/salaries/<title>) and the job-title pages (/jobs/title/<title>), and the job-type pages
// (/jobs/type/<type>). Everything comes from the open public job listings: the same rows the job board shows, counted
// with the cheap half of the allowlist (src/lib/seo/topic-data.ts explains why) and listed only after the full rule.
// Pay is what the listing states, annualized (hourly x 2,080 hours); listings without pay are left out of the numbers.
//
// One scan feeds every page: it reads the open listings once (id, cleaned title, state, employer, date, pay, type), and the
// title index, each title's page and each job type's page are worked out from that in memory. The scan is kept for six hours
// on an instance and shared by every request that arrives meanwhile. A scan per page, as this first did, took minutes under
// crawl load and hit the database's statement timeout.

export const PUBLIC = Prisma.sql`status = 'approved' AND "archivedAt" IS NULL AND "closeReason" IS NULL AND disclosure = 'OPEN' AND distribution = 'OPEN'
  AND "institutionScopeId" IS NULL AND "orgScopeId" IS NULL AND "lastVerifiedAt" > now() - interval '7 days'
  AND source IN ('ats_feed', 'admin', 'employer', 'recruiter')
  AND ("employmentType" IS NULL OR "employmentType" NOT IN ('internship', 'co_op', 'coop'))
  AND title !~* '\\m(intern|interns|internships?|student trainee)\\M'
  AND ("locationCountry" = 'US' OR ("locationCountry" IS NULL AND "locationState" IS NOT NULL))`

// A title with the "- Team", ", Team" and "(Remote)" tails cut off, lower-cased. Seniority words stay: a senior engineer
// and an engineer are different salary pages.
export const BASE = Prisma.sql`lower(btrim(regexp_replace(regexp_replace(regexp_replace(title, '[[:space:]]+[-–—|][[:space:]]+.*$', ''), '[[:space:]]*[,(:/].*$', ''), '[[:space:]]+', ' ', 'g')))`

// Annualized midpoint of the stated pay, or null when the listing does not state a usable annual figure.
// The pay columns are 32-bit ints and a junk listing can state 10,000,000 an hour, so the arithmetic is done in bigint: a
// plain int x 2,080 overflows and failed the whole scan ("integer out of range").
export const PAY = Prisma.sql`CASE
  WHEN "salaryMin" IS NULL THEN NULL
  WHEN "payPeriod" = 'year' AND "salaryMin" BETWEEN 25000 AND 1500000 AND COALESCE("salaryMax", "salaryMin")::bigint BETWEEN "salaryMin"::bigint AND "salaryMin"::bigint * 3 THEN ("salaryMin"::bigint + COALESCE("salaryMax", "salaryMin")::bigint) / 2.0
  WHEN "payPeriod" = 'hour' AND "salaryMin"::bigint * 2080 BETWEEN 25000 AND 400000 AND COALESCE("salaryMax", "salaryMin")::bigint BETWEEN "salaryMin"::bigint AND "salaryMin"::bigint * 3 THEN ("salaryMin"::bigint + COALESCE("salaryMax", "salaryMin")::bigint) / 2.0 * 2080
  ELSE NULL END`

export interface TitleStat {
  slug: string
  base: string
  name: string
  jobs: number
  payCount: number
  p25: number | null
  median: number | null
  p75: number | null
  /** The function (crawler code) most of this title's listings are tagged with, when there is a clear majority: where its AI-skill premium comes from (src/lib/pay/ai-premium.ts). */
  fn?: string | null
}

export interface TitleJob { id: string; title: string; company: string; location: string | null; postedAt: string; pay: string | null }
export interface TitleDetail {
  stat: TitleStat
  jobs: TitleJob[]
  states: { code: string; name: string; slug: string; jobs: number; median: number | null; payCount: number }[]
  employers: { name: string; jobs: number }[]
  related: TitleStat[]
}

export interface JobType { slug: string; name: string; noun: string }
export const JOB_TYPES: JobType[] = [
  { slug: 'remote', name: 'Remote', noun: 'remote' },
  { slug: 'hybrid', name: 'Hybrid', noun: 'hybrid' },
  { slug: 'contract', name: 'Contract', noun: 'contract' },
  { slug: 'part-time', name: 'Part-time', noun: 'part-time' },
  { slug: 'fractional', name: 'Fractional', noun: 'fractional' },
  { slug: 'interim', name: 'Interim', noun: 'interim' },
]
export const jobTypeBySlug = (slug: string) => JOB_TYPES.find((t) => t.slug === slug)

export interface JobTypeDetail { type: JobType; total: number; jobs: TitleJob[]; titles: TitleStat[]; states: { code: string; name: string; slug: string; jobs: number }[]; medianPay: number | null; payCount: number }

export const round = (n: number | null) => (n == null ? null : Math.round(n / 500) * 500)

/** Linear-interpolated percentile of a sorted list, the same as SQL percentile_cont. */
export function percentile(sorted: number[], q: number): number | null {
  if (sorted.length === 0) return null
  const pos = (sorted.length - 1) * q
  const lo = Math.floor(pos)
  const hi = Math.ceil(pos)
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo)
}

interface ScanRow { id: string; b: string; state: string | null; city: string | null; company: string; posted: Date; pay: number | null; fn: string | null; remote: boolean }

export interface TypeSummary { total: number; payCount: number; median: number | null; states: { st: string; n: number }[]; ids: string[]; bases: string[] }

interface Dataset {
  stats: TitleStat[]
  rowsByBase: Map<string, ScanRow[]>
  types: Map<string, TypeSummary>
}

/** One pass over the open board (25-50 s). Run by the cron /api/cron/board-figures (buildTitleFigures), not by a page. */
async function scan(timeoutMs?: number): Promise<Dataset> {
  // Titles with enough listings are picked in the same query, so only their rows come back.
  const rowsQuery = prisma.$queryRaw<{ id: string; b: string; state: string | null; city: string | null; company: string; posted: Date; pay: number | null; fn: string | null; remote: boolean }[]>`
    WITH t AS (
      SELECT id, ${BASE} AS b, "locationState" AS state, "locationCity" AS city, "companyName" AS company, COALESCE("postedAt", "createdAt") AS posted, ${PAY} AS pay, "targetFunction" AS fn, ("workArrangement" = 'remote') IS TRUE AS remote
      FROM "ExclusiveJobPosting" WHERE ${PUBLIC}
    ), c AS (SELECT b FROM t WHERE length(b) BETWEEN 6 AND 60 AND b !~ '[0-9]' GROUP BY b HAVING count(*) >= ${TITLE_MIN_JOBS})
    SELECT t.id, t.b, t.state, t.city, t.company, t.posted, t.pay::float8 AS pay, t.fn, t.remote FROM t JOIN c ON c.b = t.b`
  // Job types (remote, hybrid, contract, part-time, fractional, interim) are summed over all listings, not only those under a title page.
  const typesQuery = prisma.$queryRaw<{ ty: string; total: number; pay_n: number; med: number | null; states: { st: string; n: number }[] | null; ids: string[] | null; bases: string[] | null }[]>`
    WITH t AS (
      SELECT id, ${BASE} AS b, "locationState" AS st, COALESCE("postedAt", "createdAt") AS posted, ${PAY} AS pay,
        array_remove(ARRAY[
          CASE WHEN "workArrangement" = 'remote' THEN 'remote' END, CASE WHEN "workArrangement" = 'hybrid' THEN 'hybrid' END,
          CASE WHEN "employmentType" = 'contract' THEN 'contract' END, CASE WHEN "employmentType" = 'part_time' THEN 'part-time' END,
          CASE WHEN "employmentType" = 'fractional' OR title ~* '\\mfractional\\M' THEN 'fractional' END,
          CASE WHEN "employmentType" = 'interim' OR title ~* '\\minterim\\M' THEN 'interim' END], NULL) AS types
      FROM "ExclusiveJobPosting" WHERE ${PUBLIC} AND ("workArrangement" IN ('remote', 'hybrid') OR "employmentType" IN ('contract', 'part_time', 'interim', 'fractional') OR title ~* '\\m(fractional|interim)\\M')
    ), u AS (SELECT unnest(types) AS ty, id, b, st, posted, pay FROM t)
    SELECT ty, count(*)::int AS total, count(pay)::int AS pay_n, percentile_cont(0.5) WITHIN GROUP (ORDER BY pay)::float8 AS med,
      (SELECT json_agg(x) FROM (SELECT st, count(*)::int AS n FROM u u2 WHERE u2.ty = u.ty AND u2.st IS NOT NULL GROUP BY st ORDER BY n DESC LIMIT 12) x) AS states,
      (SELECT json_agg(y.id) FROM (SELECT id FROM u u3 WHERE u3.ty = u.ty ORDER BY posted DESC LIMIT 80) y) AS ids,
      (SELECT json_agg(z.b) FROM (SELECT b FROM u u4 WHERE u4.ty = u.ty GROUP BY b ORDER BY count(*) DESC LIMIT 60) z) AS bases
    FROM u GROUP BY ty`
  // The cron passes a longer limit than the database's 120 s default: the rows scan outgrew it on 2026-11-18 (all three board-figures
  // runs that day failed this step on a statement timeout, keeping the 11-17 figures).
  const [rows, typeRows] = timeoutMs
    ? await Promise.all([withStatementTimeout(rowsQuery, timeoutMs), withStatementTimeout(typesQuery, timeoutMs)])
    : await Promise.all([rowsQuery, typesQuery])
  const rowsByBase = new Map<string, ScanRow[]>()
  for (const r of rows) {
    const row: ScanRow = { id: r.id, b: r.b, state: r.state, city: r.city, company: r.company, posted: new Date(r.posted), pay: r.pay == null ? null : Number(r.pay), fn: r.fn, remote: r.remote === true }
    ;(rowsByBase.get(r.b) ?? rowsByBase.set(r.b, []).get(r.b)!).push(row)
  }
  const stats: TitleStat[] = []
  const seen = new Set<string>()
  for (const [base, list] of rowsByBase) {
    if (GENERIC_TITLES.has(base)) continue
    const slug = titleSlug(base)
    if (!slug || seen.has(slug)) continue
    seen.add(slug)
    const pay = list.flatMap((r) => (r.pay == null ? [] : [r.pay])).sort((a, b) => a - b)
    stats.push({ slug, base, name: displayTitle(base), jobs: list.length, payCount: pay.length, p25: round(percentile(pay, 0.25)), median: round(percentile(pay, 0.5)), p75: round(percentile(pay, 0.75)), fn: modalFunction(list.map((r) => r.fn)) })
  }
  stats.sort((a, b) => b.jobs - a.jobs)
  const types = new Map(typeRows.map((r) => [r.ty, { total: r.total, payCount: r.pay_n, median: r.med == null ? null : Number(r.med), states: r.states ?? [], ids: r.ids ?? [], bases: r.bases ?? [] }]))
  return { stats, rowsByBase, types }
}

/** The board-figures cron's limit for the title scan (800 s run; the other steps took ~480 s on 2026-11-18). */
const TITLE_SCAN_TIMEOUT_MS = 240_000

const sharedScan = memoTtl(6 * 3600_000, () => 'scan', () => heavy(scan))

/** What one title's page needs from its listings, worked out once so the page does not need the rows. */
export interface TitleParts {
  /** The 60 newest listing ids. */
  jobIds: string[]
  states: { code: string; jobs: number; median: number | null; payCount: number }[]
  employers: { name: string; jobs: number }[]
}

function titleParts(rows: ScanRow[]): TitleParts {
  const byState = new Map<string, { jobs: number; pay: number[] }>()
  const byEmployer = new Map<string, number>()
  for (const r of rows) {
    byEmployer.set(r.company, (byEmployer.get(r.company) ?? 0) + 1)
    if (!r.state) continue
    const e = byState.get(r.state) ?? { jobs: 0, pay: [] }
    e.jobs++
    if (r.pay != null) e.pay.push(r.pay)
    byState.set(r.state, e)
  }
  return {
    jobIds: [...rows].sort((a, b) => b.posted.getTime() - a.posted.getTime()).slice(0, 60).map((r) => r.id),
    // A listing can carry a code that is not a state or DC (a territory, a typo); those have no state page.
    states: [...byState].filter(([code]) => code in STATE_NAMES).sort((a, b) => b[1].jobs - a[1].jobs).slice(0, 12).map(([code, e]) => ({ code, jobs: e.jobs, median: e.pay.length >= 8 ? round(median(e.pay)) : null, payCount: e.pay.length })),
    employers: [...byEmployer].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([name, jobs]) => ({ name, jobs })),
  }
}

/** Every figure the title and job-type pages read, from one scan: the title list, the job-type summaries, and each title's parts. */
export async function buildTitleFigures(): Promise<{ stats: TitleStat[]; types: [string, TypeSummary][]; parts: Map<string, TitleParts>; places: TitlePlace[] }> {
  const data = await scan(TITLE_SCAN_TIMEOUT_MS)
  const parts = new Map<string, TitleParts>()
  for (const t of data.stats) parts.set(t.slug, titleParts(data.rowsByBase.get(t.base) ?? []))
  const places = computeTitlePlaces(
    data.stats.map((t) => ({
      slug: t.slug,
      name: t.name,
      rows: (data.rowsByBase.get(t.base) ?? []).map((r) => ({ id: r.id, state: r.state, city: r.city, company: r.company, posted: r.posted.getTime(), pay: r.pay, remote: r.remote })),
    })),
  )
  return { stats: data.stats, types: [...data.types], parts, places }
}

// The scan runs in the cron /api/cron/board-figures, which stores its results (BoardFigure); these read the stored rows. The
// live scan only runs when no row exists yet, never on a normal request (it took 25-50 s and, run by many cold instances at
// once, starved the database's connection pool).
// Held on the instance ten minutes too: Vercel bills data cache reads per 8 KB from 2027-01-29, and every page render read the whole list.
const cachedStats = memoTtl(10 * 60_000, () => 'all', unstable_cache(
  async () => (await readBoardFigure<TitleStat[]>('job-title-stats')) ?? (await sharedScan()).stats,
  ['job-title-stats-v5'],
  { revalidate: 600 },
))
const cachedTypes = unstable_cache(
  async () => (await readBoardFigure<[string, TypeSummary][]>('job-type-summaries')) ?? [...(await sharedScan()).types],
  ['job-type-summaries-v4'],
  { revalidate: 600 },
)

/** Every title with enough open listings for a page, most listings first. */
export async function getTitleIndex(): Promise<TitleStat[]> {
  return cachedStats()
}

export const hasSalaryPage = (t: TitleStat) => t.payCount >= TITLE_MIN_PAY && t.median != null && t.p25 != null && t.p75 != null

const k = (n: number) => `$${Math.round(n / 1000)}k`
function payText(min: number | null, max: number | null, period: string | null): string | null {
  if (!min || !max || period !== 'year' || max < min || min < 20_000 || max > 2_000_000) return null
  return min === max ? k(min) : `${k(min)}–${k(max)}`
}

/**
 * How long one list of newest listings is kept: on the instance ten minutes, in the shared data cache three hours (2026-12-19, Supabase
 * egress). Every title, title-and-place, role, entry-level and job-type page, and every closed job's page (the same title's open jobs),
 * read its 20 rows again on each render: ~33,000 reads a day of ~750 B rows, ~0.5 GB a day, most of them the same lists re-rendered
 * after a deploy emptied the page cache (the data cache outlives a deploy) or in another CDN region. The key is the id list itself,
 * which the board-figures step rewrites every few hours, so a new list is read fresh. A job that closes can stay listed up to three
 * hours; its own page decides on the live row.
 */
const NEWEST_INSTANCE_MS = 10 * 60_000
const NEWEST_SHARED_SEC = 3 * 3600

const newestJobsShared = memoTtl(
  NEWEST_INSTANCE_MS,
  (ids: string[], limit: number) => `${limit}:${createHash('sha1').update(ids.join(',')).digest('base64url')}`,
  (ids: string[], limit: number) =>
    sharedLoad(`newest-jobs:${limit}:${createHash('sha1').update(ids.join(',')).digest('base64url')}`, NEWEST_SHARED_SEC, () => readNewestJobs(ids, limit), { reviveDates: false })
)

/** The newest listings, re-checked against the full public-page rule so every one listed has a page. Cached (newestJobsShared). */
export async function newestJobs(ids: string[], limit: number): Promise<TitleJob[]> {
  if (ids.length === 0) return []
  return newestJobsShared(ids, limit)
}

async function readNewestJobs(ids: string[], limit: number): Promise<TitleJob[]> {
  // The stored lists hold up to 60 ids, newest first, and nearly all are still public when a page is built (the first 20 gave 20 on
  // every title checked, 2026-11-17), but the page shows 15 or 20. Read the first limit + 5 and the rest only when too few pass: a third
  // of the rows (#13 by database time in the 2026-11-17 statement stats: 60 rows a call, 83,453 calls).
  const read = (part: string[]) =>
    part.length
      ? prisma.exclusiveJobPosting.findMany({ where: { id: { in: part } }, select: PUBLIC_JOB_LIST_SELECT }).then(withDescriptionStubs)
      : Promise.resolve([])
  const first = ids.slice(0, limit + 5)
  const [firstRows, ghosts] = await Promise.all([read(first), getConfirmedGhostIds()])
  const now = Date.now()
  const pass = (rows: Awaited<ReturnType<typeof read>>, part: string[]) => {
    const byId = new Map(rows.map((w) => [w.id, w]))
    return part.flatMap((id) => {
      const w = byId.get(id)
      return w && isPublicJob(w, now, ghosts.has(w.id)) ? [w] : []
    })
  }
  let kept = pass(firstRows, first)
  if (kept.length < limit && ids.length > first.length) {
    const rest = ids.slice(first.length)
    kept = [...kept, ...pass(await read(rest), rest)]
  }
  return kept
    .slice(0, limit)
    .map((r) => ({ id: r.id, title: r.title, company: r.companyName, location: r.location, postedAt: (r.postedAt ?? r.createdAt).toISOString(), pay: payText(r.salaryMin, r.salaryMax, r.payPeriod) }))
}

export function median(xs: number[]): number | null {
  return percentile([...xs].sort((a, b) => a - b), 0.5)
}

/** One title's page data, or null when the title has no page. */
export async function getTitleDetail(slug: string): Promise<TitleDetail | null> {
  if (!/^[a-z0-9-]{3,80}$/.test(slug)) return null
  const stats = await getTitleIndex()
  const stat = stats.find((t) => t.slug === slug)
  if (!stat) return null
  // No stored row means the title fell below the minimum in the cron's latest run (the list above is cached ten minutes, longer than the rows
  // are replaced), so it has no page. It used to run the whole-board scan here, 25-50 s on every cold instance: about 740 scans in 13 days.
  const parts = await readBoardFigure<TitleParts>(`job-title:${slug}`)
  if (!parts) return null
  const last = stat.base.split(' ').slice(-1)[0]
  return {
    stat,
    jobs: await newestJobs(parts.jobIds, 15),
    states: parts.states.map((e) => ({ code: e.code, name: stateName(e.code), slug: stateSlug(e.code), jobs: e.jobs, median: e.median, payCount: e.payCount })),
    employers: parts.employers,
    related: stats.filter((t) => t.slug !== slug && t.base.split(' ').slice(-1)[0] === last).slice(0, 8),
  }
}

/** One job type's page data, or null for an unknown type. */
export async function getJobTypeDetail(slug: string): Promise<JobTypeDetail | null> {
  const type = jobTypeBySlug(slug)
  if (!type) return null
  const [typeList, stats] = await Promise.all([cachedTypes(), getTitleIndex()])
  const sum = new Map(typeList).get(slug)
  const byBase = new Map(stats.map((t) => [t.base, t]))
  return {
    type,
    total: sum?.total ?? 0,
    jobs: await newestJobs(sum?.ids ?? [], 20),
    titles: (sum?.bases ?? []).flatMap((b) => (byBase.has(b) ? [byBase.get(b)!] : [])).slice(0, 12),
    states: (sum?.states ?? []).map((r) => ({ code: r.st, name: stateName(r.st), slug: stateSlug(r.st), jobs: r.n })),
    medianPay: sum && sum.payCount >= TITLE_MIN_PAY ? round(sum.median) : null,
    payCount: sum?.payCount ?? 0,
  }
}


const cachedPlaceIndex = unstable_cache(async () => (await readBoardFigure<PlaceIndexRow[]>('job-title-places-index')) ?? [], ['job-title-places-index-v1'], { revalidate: 600 })

/** Every (title, place) pair that has a page: the sitemap and the title pages' city links read this. Empty until the cron has run. */
export async function getTitlePlaceIndex(): Promise<PlaceIndexRow[]> {
  return cachedPlaceIndex()
}

/**
 * The same pairs as "title:place" keys, held on the instance for ten minutes. A job page links to its title's page for its city or state
 * when there is one, and it looked up both keys in BoardFigure on every render: ~357,000 lookups a day, almost all for pairs with no page
 * (#14 by database time in the 2026-11-17 statement stats). It now asks this set first and reads only a pair that exists. The index and
 * the pages are written by the same board-figures step (refreshTitleFigures), so the two agree.
 */
export const titlePlaceKeys = memoTtl(10 * 60_000, () => 'all', async (): Promise<Set<string>> =>
  new Set((await getTitlePlaceIndex()).map(([title, key]) => `${title}:${key}`)))

export interface TitlePlaceDetail {
  stat: TitleStat
  place: TitlePlace
  jobs: TitleJob[]
}

/** One title's page for one place, or null when the pair has no page (below the bar, or the listings are gone). */
export async function getTitlePlaceDetail(slug: string, placeSlug: string): Promise<TitlePlaceDetail | null> {
  if (!/^[a-z0-9-]{3,80}$/.test(slug) || !parsePlace(placeSlug)) return null
  const [stats, place] = await Promise.all([getTitleIndex(), readBoardFigure<TitlePlace>(`job-title-place:${slug}:${placeSlug}`)])
  const stat = stats.find((t) => t.slug === slug)
  if (!stat || !place) return null
  const jobs = await newestJobs(place.jobIds, 15)
  // The figures are up to six hours old; a page whose listings were mostly taken down since is thin, so it falls back to the title page.
  return jobs.length >= PLACE_MIN_SHOWN ? { stat, place, jobs } : null
}
