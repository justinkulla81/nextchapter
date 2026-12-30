import { withoutFilingStatus } from './filing-status'
import 'server-only'
import { memoTtl, sharedLoad } from '@/lib/db/heavy'
import { LAYOFF_TRACKER_TAG } from '@/lib/warn/layoff-cache-tags'
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { headlineLayoffYear, yearRange } from '@/lib/layoffs/year'
import { dismissedNoticeIds, employerSlug } from './layoff-pages'
import { MERGE_WINDOW_DAYS, mergeReported, reportedKind, type LooseNotice, type MergedLayoff } from './tracker-merge'
import { sameEmployer } from './news-headline'
import { normalizeIndustryBucket } from '@/lib/constants/industry-buckets'

export interface TrackerRow {
  key: string
  employer: string
  state: string
  county: string | null
  workers: number | null
  sites: number
  noticeDate: string
  effectiveDate: string | null
  type: string | null
  sourceUrl: string | null
  /** Where the row came from: a state's filing, or a layoff reported elsewhere. */
  origin: 'state' | 'reported'
  sourceLabel: string
  /** A state filing that the press or layoffs.fyi also reported — two sources agree. */
  alsoReported: boolean
  /** A reported layoff with a single source so far; a second publisher or a filing confirms it. */
  unconfirmed: boolean
  /** ISO country of the layoff: US for any state filing; for a reported layoff the country its story places it in, else null. */
  country: string | null
  /** One of the app's industry groups (Company.industry, or a state filing's industry text mapped to one); null when unknown. */
  industry: string | null
  /** /layoffs/company/<slug>, for state filings only. */
  companySlug: string | null
  /** Employee groups the press coverage names ("Engineers", "Sales"); empty when none is named, and always for a state filing. */
  roles: string[]
  /** The division of the employer the layoff is in, when the filing or the coverage names one. */
  division: string | null
  /** Where it was reported, up to three: the state record and the outlets that covered it. */
  sources: { label: string; url: string | null }[]
  /** The page a visitor lands on from the employer's name: where people say they were affected, or the company page. */
  href: string | null
}

/**
 * The fields the browser table (LayoffTable) reads. The tracker page hands every row to the table so its filters work
 * without a round trip; sending only these, not the whole TrackerRow (its duplicate sourceUrl and sourceLabel, origin,
 * alsoReported, companySlug), keeps the 400-row /layoffs page about a sixth lighter.
 */
export type TrackerTableRow = Pick<TrackerRow,
  'key' | 'employer' | 'state' | 'county' | 'workers' | 'sites' | 'noticeDate' | 'effectiveDate' | 'type' | 'unconfirmed'
  | 'country' | 'industry' | 'roles' | 'division' | 'sources' | 'href'>

export function toTableRow(r: TrackerRow): TrackerTableRow {
  return {
    key: r.key, employer: r.employer, state: r.state, county: r.county, workers: r.workers, sites: r.sites,
    noticeDate: r.noticeDate, effectiveDate: r.effectiveDate, type: r.type, unconfirmed: r.unconfirmed,
    country: r.country, industry: r.industry, roles: r.roles, division: r.division, sources: r.sources, href: r.href,
  }
}

export interface LayoffTrackerData {
  rows: TrackerRow[]
  /** This calendar year so far. */
  year: { year: number; layoffs: number; workers: number; states: number }
  last30: { notices: number; workers: number; states: number }
  total: { notices: number; states: number; since: string }
  /** States whose own filings we read, out of the 50 plus DC. */
  statesCovered: number
  updatedLabel: string
}

const TZ = 'UTC'
const day = (d: Date) => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: TZ })

/**
 * An employer name as a reader would write it.
 *
 * Some states publish the site address in the same cell as the name
 * ("Saddle Creek Corporation 771 S. County Line Road PLANT CITY, FL,
 * 33566"). When the matched company's name is the front of that string, it
 * is the name; otherwise the string is cut where a street number starts.
 */
export function cleanEmployer(employer: string, companyName: string | null): string {
  const raw = withoutFilingStatus(employer)
  if (companyName && companyName.length >= 3 && companyName.length < raw.length
    && raw.toLowerCase().startsWith(companyName.toLowerCase())) {
    return companyName.trim()
  }
  const cut = raw.search(/\s\d{2,}\s+[A-Za-z]/)
  const name = (cut > 3 ? raw.slice(0, cut) : raw)
    // "… MERRITT ISLAND, FL, 32899": the city, state and zip a state appends.
    .replace(/\s+[A-Z][A-Z .'-]+,\s*[A-Z]{2},?\s*\d{5}(?:-\d{4})?$/, '')
    .replace(/[\s,]+$/, '')
  return name.length > 80 ? `${name.slice(0, 79).trimEnd()}…` : name
}

/** A filing type worth printing: words, not a state's internal code. */
export function readableType(type: string | null): string | null {
  const t = type?.replace(/\s+/g, ' ').trim()
  // Rows confirmed before the wording changed still say "state WARN filing"; readers see "state filing".
  return t && t.length > 3 && /[a-z]/.test(t) ? t.replace(/state (?:WARN|layoff) filing/g, 'state filing') : null
}

/** "layoffs.fyi" for the tracker, the site's name for a press report; a Google News link is labelled with the publisher when one is known. */
function reportedLabel(url: string | null, publisher: string | null = null): string {
  if (!url) return publisher ?? 'Reported'
  try {
    const host = new URL(url).hostname.replace(/^www\./, '')
    if (host === 'news.google.com') return publisher ?? 'Google News'
    return host
  } catch {
    return 'Reported'
  }
}

const DAY_MS = 86_400_000
const MAX_SOURCES = 3

/**
 * A state filing's row lists the state record first, then the outlets that covered the same employer within 45 days of the
 * notice, one per outlet, up to three in all.
 */
async function addPressSources(state: (TrackerRow & { nkey?: string; noticeAt?: Date })[], shown: TrackerRow[]): Promise<void> {
  const byKey = new Map(state.map((r) => [r.key, r]))
  const rows = shown.filter((r) => r.origin === 'state' && byKey.get(r.key)?.nkey)
  if (!rows.length) return
  const keys = [...new Set(rows.map((r) => byKey.get(r.key)!.nkey!))]
  const read = await prisma.layoffNewsMention.findMany({
    where: { companyKey: { in: keys }, publishedAt: { not: null, gte: new Date(Date.now() - 400 * DAY_MS) } },
    select: { companyKey: true, publisher: true, url: true, publishedAt: true, noticeId: true },
    orderBy: { publishedAt: 'desc' },
  })
  // News filed under a dismissed notice is not about a layoff (a headquarters move), so it is not a source for a filing either.
  const dismissed = await dismissedNoticeIds(read.map((m) => m.noticeId))
  const mentions = read.filter((m) => !m.noticeId || !dismissed.has(m.noticeId))
  for (const r of rows) {
    const src = byKey.get(r.key)!
    const at = src.noticeAt!.getTime()
    const seen = new Set<string>()
    for (const m of mentions) {
      if (r.sources.length >= MAX_SOURCES) break
      if (m.companyKey !== src.nkey || !m.publishedAt || Math.abs(m.publishedAt.getTime() - at) > 45 * DAY_MS) continue
      const named = reportedLabel(m.url, m.publisher).replace(/\s+on\s+msn$/i, '')
      const label = /^(www\.)?news\.google\.com$/i.test(named) ? 'Google News' : named
      if (seen.has(label.toLowerCase())) continue
      seen.add(label.toLowerCase())
      r.sources.push({ label, url: /^https:\/\//.test(m.url) ? m.url : null })
    }
  }
}

/**
 * Where a click on the employer's name goes: the page for people who were affected (the network page, which exists for an employer
 * with enough workers named) and that page links on to the company's full layoff page. An employer with fewer workers, or a
 * reported layoff, goes straight to the company's layoff page when it has one.
 */
async function addLinks(rows: TrackerRow[]): Promise<void> {
  const [{ getCompanies }, { isNetworkCompany }, { getAnnouncements }] = await Promise.all([
    import('./layoff-pages'), import('@/lib/network/eligibility'), import('./company-announcements'),
  ])
  const [companies, announcements] = await Promise.all([getCompanies(), getAnnouncements().catch(() => new Map())])
  for (const r of rows) {
    const slug = r.companySlug ?? (r.origin === 'reported' ? employerSlug(r.employer, null) : null)
    if (!slug) continue
    const c = companies.get(slug)
    if (c) r.href = isNetworkCompany(c) ? `/network/company/${slug}` : `/layoffs/company/${slug}`
    else if (announcements.has(slug)) r.href = `/layoffs/company/${slug}`
  }
}

/**
 * Layoffs reported with no U.S. state, from the last 45 days, merged across outlets (one line per layoff, the headcount most
 * reports agree on) and with any that a state filing already covers left out, as for reported layoffs that name a state.
 */
async function looseReportedRows(): Promise<MergedLayoff[]> {
  const now = new Date()
  const since = new Date(now.getTime() - MERGE_WINDOW_DAYS * DAY_MS)
  const [notices, filings] = await Promise.all([
    prisma.warnNotice.findMany({
      where: { dismissedAt: null, state: null, source: 'MANUAL_ANNOUNCEMENT', noticeDate: { gte: since, lte: now } },
      select: { id: true, employer: true, normalizedEmployer: true, companyId: true, employees: true, noticeDate: true, effectiveDate: true, layoffType: true, sourceUrl: true, country: true, division: true, company: { select: { industry: true } } },
      take: 3000,
    }),
    prisma.warnNotice.findMany({
      where: { dismissedAt: null, source: 'WARN_FILING', state: { not: null }, noticeDate: { gte: new Date(since.getTime() - MERGE_WINDOW_DAYS * DAY_MS), lte: new Date(now.getTime() + MERGE_WINDOW_DAYS * DAY_MS) } },
      select: { normalizedEmployer: true, noticeDate: true },
    }),
  ])
  if (notices.length === 0) return []
  const mentions = await prisma.layoffNewsMention.findMany({
    where: { noticeId: { in: notices.map((n) => n.id) } },
    select: { noticeId: true, publisher: true, headline: true, url: true },
  })
  const publishers = new Map<string, string[]>()
  const headlines = new Map<string, string[]>()
  const stories = new Map<string, { publisher: string | null; url: string }[]>()
  for (const m of mentions) {
    if (!m.noticeId) continue
    stories.set(m.noticeId, [...(stories.get(m.noticeId) ?? []), { publisher: m.publisher, url: m.url }])
    if (m.publisher) publishers.set(m.noticeId, [...(publishers.get(m.noticeId) ?? []), m.publisher])
    headlines.set(m.noticeId, [...(headlines.get(m.noticeId) ?? []), m.headline])
  }

  const loose: LooseNotice[] = notices.flatMap(({ company, ...n }) => n.noticeDate ? [{ ...n, noticeDate: n.noticeDate, publishers: publishers.get(n.id) ?? [], headlines: headlines.get(n.id) ?? [], mentions: stories.get(n.id) ?? [], industry: company?.industry ?? null }] : [])
  return mergeReported(loose).filter((m) => !filings.some((f) =>
    f.noticeDate && Math.abs(f.noticeDate.getTime() - m.noticeDate.getTime()) <= MERGE_WINDOW_DAYS * DAY_MS && sameEmployer(f.normalizedEmployer, m.normalizedEmployer)))
}

/**
 * The tracker's rows before grouping (both getLayoffTracker queries): live notices with a U.S. state (`base`), and the ones kept
 * (`kept`). A reported layoff is kept only when no state filing of the same employer falls within 45 days; a filing is marked
 * also_reported when a reported layoff or a news story of the same employer does.
 *
 * The "within 45 days of the same employer" checks are one hash self-join (`near`). They were correlated EXISTS over the `base` CTE,
 * which has no index, so every notice scanned all ~4,200 others: ~16M comparisons and 4-6 s of database CPU a call, ~280 calls a day
 * (the News page rebuilds every 5 minutes), #5 by time in the 2026-11-17 statement stats. Same rows, measured on production: 110 ms.
 */
export const TRACKER_KEPT_CTES = Prisma.sql`
        base AS (
        SELECT w.*,
               (w.source = 'MANUAL_ANNOUNCEMENT' OR w."sourceUrl" ILIKE '%layoffs.fyi%') AS reported,
               -- The employer as a grouping key: lower case, without a site
               -- address in brackets ("Kaiser (1840 California Ave.)"), after
               -- a dash ("Key Energy Services - Ventura Location") or written
               -- straight after the name, as Florida does ("Grunt Style, LLC
               -- 2300 Grand Cypress Dr …"),
               -- punctuation, or a trailing "LLC"/"Inc." — so one employer's
               -- sites, and its name spelled two ways, land on one line.
               -- POSIX classes rather than backslashes: inside this template
               -- a backslash is dropped before the query is sent, which once
               -- made the pattern match nothing and listed 28 sites of one
               -- employer as 28 lines.
               regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(lower(w.employer),
                 -- A state's status word in front of the name ("UPDATE 2 - Acme", "*Updated* Acme"; src/lib/warn/filing-status.ts).
                 '^(update( [0-9]+)?[[:space:]]*[-–][[:space:]]*|[*](updated|rescinded|amended|revised)[*][[:space:]]*)', ''),
                 '[[:space:]][0-9]{2,}[[:space:]].*$', ''),
                 '[[:space:]]*[(][^)]*[)][[:space:]]*$', ''),
                 '[[:space:]]+-[[:space:]]+.*$', ''),
                 '[^a-z0-9 ]', '', 'g'),
                 '[[:space:]]+(llc|inc|incorporated|corp|corporation|co|company|ltd|lp|llp)$', '') AS gkey
        FROM "WarnNotice" w
        -- Only layoffs attributed to a U.S. state. An announcement with no state (a company's global cuts, a foreign
        -- government) is not a U.S. layoff: 128 of them, 335,448 workers, were half of this year's headline total
        -- until 2026-10-27 (src/lib/warn/layoff-counts.ts says what is left out).
        WHERE w."dismissedAt" IS NULL AND w."state" IS NOT NULL AND w."noticeDate" IS NOT NULL AND w."noticeDate" <= NOW()
      ),
      -- For each notice: is there a reported layoff, and a state filing, of the same employer within 45 days (itself included,
      -- which changes nothing below: a reported row is never a filing, and a filing never a reported row).
      near AS (
        SELECT b.id, bool_or(o.reported) AS has_reported, bool_or(NOT o.reported) AS has_filing
        FROM base b
        JOIN base o ON o."normalizedEmployer" = b."normalizedEmployer"
         AND o."noticeDate" BETWEEN b."noticeDate" - INTERVAL '45 days' AND b."noticeDate" + INTERVAL '45 days'
        GROUP BY b.id
      ),
      kept AS (
        SELECT b.*,
               -- A filing the press or layoffs.fyi also reported: two sources agree.
               (NOT b.reported AND (COALESCE(n.has_reported, false) OR EXISTS (
                 SELECT 1 FROM "LayoffNewsMention" m
                 WHERE m."companyKey" = b."normalizedEmployer"
                   AND m."publishedAt" BETWEEN b."noticeDate" - INTERVAL '45 days' AND b."noticeDate" + INTERVAL '45 days'
               ))) AS also_reported
        FROM base b
        LEFT JOIN near n ON n.id = b.id
        WHERE NOT b.reported OR NOT COALESCE(n.has_filing, false)
      )`

/**
 * The public layoff tracker's data: WARN notices as filed with state labor
 * departments, plus layoffs reported elsewhere that no filing covers.
 *
 * State filings are the spine. Reported layoffs — the layoffs.fyi tracker
 * and announcements entered by hand from the press — are added only when
 * the same employer has no state filing within 45 days either side, so a
 * layoff is never listed twice, and each such row is labelled with where it
 * came from rather than passed off as a filing. They matter because most of
 * the largest states publish no notice list a program can read.
 *
 * One line per employer per state per date: some states file a row per
 * site, and eight rows of one or two workers each say less than one row
 * saying 46 across eight sites. Dismissed rows are left out.
 *
 * Returns null rather than throwing, so the News page loses the tracker
 * instead of failing with it.
 */
/**
 * The tracker, kept six hours in the shared data cache per `limit` and five minutes on the instance (2026-11-17 egress: it ran its two
 * aggregate queries and a ~3,300-row press-mentions read on every render, ~140 times in six hours, including every organization page's
 * rapid-response numbers). publishLayoffsNow clears it whenever a layoff is filed. A failed load is not kept.
 */
export const getLayoffTracker = memoTtl(5 * 60_000, (limit: number = 40) => String(limit), (limit: number = 40): Promise<LayoffTrackerData | null> =>
  sharedLoad(`layoff-tracker-v2:${limit}`, 6 * 3600, async () => {
    const data = await loadLayoffTracker(limit)
    if (!data) throw new Error('Layoff tracker unavailable')
    return data
  }, { reviveDates: false, tags: [LAYOFF_TRACKER_TAG] }).catch(() => null))

async function loadLayoffTracker(limit = 40): Promise<LayoffTrackerData | null> {
  try {
    const rows = await prisma.$queryRaw<{
      state: string | null; employer: string; company: string | null; county: string | null
      workers: number | null; sites: number; notice_date: Date; effective_date: Date | null
      type: string | null; source_url: string | null; key: string; reported: boolean; also_reported: boolean
      company_industry: string | null; raw_industry: string | null; country: string | null; division: string | null; nkey: string
    }[]>`
      WITH ${TRACKER_KEPT_CTES}
      SELECT k.state,
             MIN(k.employer) AS employer,
             MIN(c.name) FILTER (WHERE k."companyMatchStatus" = 'MATCHED') AS company,
             MIN(c.industry) AS company_industry,
             MIN(k.industry) AS raw_industry,
             MIN(k.country) AS country,
             MIN(k.division) AS division,
             MIN(k."normalizedEmployer") AS nkey,
             CASE WHEN COUNT(DISTINCT k.county) = 1 THEN MIN(k.county) END AS county,
             SUM(k.employees)::int AS workers,
             COUNT(*)::int AS sites,
             MIN(k."noticeDate") AS notice_date,
             MIN(k."effectiveDate") AS effective_date,
             CASE WHEN COUNT(DISTINCT k."layoffType") = 1 THEN MIN(k."layoffType") END AS type,
             MIN(k."sourceUrl") AS source_url,
             MIN(k.id) AS key,
             k.reported,
             BOOL_OR(k.also_reported) AS also_reported
      FROM kept k
      LEFT JOIN "Company" c ON c.id = k."companyId"
      GROUP BY k.state, k.gkey, k."noticeDate"::date, k.reported
      ORDER BY MIN(k."noticeDate") DESC, SUM(k.employees) DESC NULLS LAST
      LIMIT ${limit}`

    // The year the totals are for: last year until February (src/lib/layoffs/year.ts).
    const totalYear = headlineLayoffYear()
    const { start: yearStart, end: yearEnd } = yearRange(totalYear)
    const [stats] = await prisma.$queryRaw<{
      n30: number; w30: number | null; s30: number; ny: number; wy: number | null; sy: number
      n: number; s: number; since: Date | null; fetched: Date | null; covered: number
    }[]>`
      WITH ${TRACKER_KEPT_CTES}
      -- Counted the way the table lists them: one per employer, state and
      -- date, however many sites the state filed it as.
      , grouped AS (
        SELECT k.state, MIN(k."noticeDate") AS "noticeDate", SUM(k.employees) AS employees, MAX(k."fetchedAt") AS "fetchedAt"
        FROM kept k
        GROUP BY k.state, k.gkey, k."noticeDate"::date, k.reported
      )
      SELECT COUNT(*) FILTER (WHERE "noticeDate" > NOW() - INTERVAL '30 days')::int AS n30,
             SUM(employees) FILTER (WHERE "noticeDate" > NOW() - INTERVAL '30 days')::int AS w30,
             COUNT(DISTINCT state) FILTER (WHERE "noticeDate" > NOW() - INTERVAL '30 days')::int AS s30,
             COUNT(*) FILTER (WHERE "noticeDate" >= ${yearStart} AND "noticeDate" < ${yearEnd})::int AS ny,
             SUM(employees) FILTER (WHERE "noticeDate" >= ${yearStart} AND "noticeDate" < ${yearEnd})::int AS wy,
             COUNT(DISTINCT state) FILTER (WHERE "noticeDate" >= ${yearStart} AND "noticeDate" < ${yearEnd})::int AS sy,
             COUNT(*)::int AS n, COUNT(DISTINCT state)::int AS s,
             MIN("noticeDate") AS since, MAX("fetchedAt") AS fetched,
             -- A state counts as covered when its own record was read
             -- successfully in the last two weeks, whether or not it had
             -- anything new.
             (SELECT COUNT(DISTINCT state)::int FROM "WarnSyncRun"
               WHERE state ~ '^[A-Z]{2}$' AND error IS NULL AND "finishedAt" IS NOT NULL
                 AND "startedAt" > NOW() - INTERVAL '14 days') AS covered
      FROM grouped`

    if (!stats || rows.length === 0) return null

    // Layoffs reported with no U.S. state (most news stories, some SEC filings). They are listed, merged across outlets, but
    // not counted in the totals: see getLayoffCounts and the note under the table.
    const loose = limit > 1 ? await looseReportedRows().catch((e) => { console.error('Reported layoffs could not be loaded', e); return [] }) : []
    const stateRows = rows.map((r) => ({
      at: r.notice_date,
      row: {
        key: r.key,
        // Several sites under one name: the bracketed address of whichever
        // row sorted first would describe only one of them.
        employer: cleanEmployer(r.sites > 1 ? r.employer.replace(/\s*\([^)]*\)\s*$/, '').replace(/\s+-\s+.*$/, '') : r.employer, r.company),
        state: r.state ?? 'US', // never null since 2026-10-27 (the query keeps only rows with a state); kept for the type
        county: r.county?.replace(/\s+County$/i, '') ?? null,
        workers: r.workers,
        sites: r.sites,
        noticeDate: day(r.notice_date),
        effectiveDate: r.effective_date ? day(r.effective_date) : null,
        // On a layoffs.fyi row this field holds the company's funding stage
        // ("Post-IPO"), which is not a kind of layoff.
        type: r.reported && /layoffs\.fyi/i.test(r.source_url ?? '') ? null : readableType(r.type),
        sourceUrl: r.source_url && /^https:\/\//.test(r.source_url) ? r.source_url : null,
        origin: r.reported ? 'reported' as const : 'state' as const,
        sourceLabel: r.reported ? reportedLabel(r.source_url) : 'State record',
        alsoReported: !!r.also_reported,
        unconfirmed: false,
        country: r.state ? 'US' : r.country,
        industry: r.company_industry ?? normalizeIndustryBucket(r.raw_industry ?? ''),
        companySlug: r.reported ? null : employerSlug(r.employer, r.company) || null,
        roles: [],
        division: r.division,
        sources: [{ label: 'State record', url: r.source_url && /^https:\/\//.test(r.source_url) ? r.source_url : null }],
        href: null,
        nkey: r.nkey,
        noticeAt: r.notice_date,
      } satisfies TrackerRow & { nkey: string; noticeAt: Date },
    }))
    const looseRows = loose.map((m) => ({
      at: m.noticeDate,
      row: {
        key: m.key,
        employer: m.employer,
        state: '',
        county: null,
        workers: m.employees,
        sites: 1,
        noticeDate: day(m.noticeDate),
        effectiveDate: m.effectiveDate ? day(m.effectiveDate) : null,
        type: reportedKind(m.layoffType),
        // A Google News link still opens the story; it is kept when no direct link exists (mergeReported prefers a direct one).
        sourceUrl: m.sourceUrl && /^https:\/\//.test(m.sourceUrl) ? m.sourceUrl : null,
        origin: 'reported' as const,
        sourceLabel: reportedLabel(m.sourceUrl, m.publisher),
        alsoReported: m.sources >= 2,
        unconfirmed: m.sources < 2,
        country: m.country,
        industry: m.industry,
        companySlug: null,
        roles: m.roles,
        division: m.division,
        sources: m.links.length ? m.links : [{ label: reportedLabel(m.sourceUrl, m.publisher), url: m.sourceUrl && /^https:\/\//.test(m.sourceUrl) ? m.sourceUrl : null }],
        href: null,
      } satisfies TrackerRow,
    }))
    const merged: TrackerRow[] = [...stateRows, ...looseRows].sort((a, b) => b.at.getTime() - a.at.getTime()).slice(0, limit).map((x) => {
      const { nkey: _k, noticeAt: _a, ...row } = x.row as TrackerRow & { nkey?: string; noticeAt?: Date }
      return row
    })
    await addPressSources(stateRows.map((x) => x.row), merged).catch((e) => console.error('Press sources for the tracker could not be loaded', e))
    await addLinks(merged).catch((e) => console.error('Tracker links could not be built', e))

    return {
      rows: merged,
      year: { year: totalYear, layoffs: stats.ny, workers: stats.wy ?? 0, states: stats.sy },
      last30: { notices: stats.n30, workers: stats.w30 ?? 0, states: stats.s30 },
      total: { notices: stats.n, states: stats.s, since: stats.since ? stats.since.toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: TZ }) : '' },
      statesCovered: stats.covered,
      updatedLabel: stats.fetched ? day(stats.fetched) : '',
    }
  } catch (e) {
    console.error('Layoff tracker could not be loaded', e)
    return null
  }
}
