import 'server-only'
import { cache } from 'react'
import { heavy, memoTtl, sharedLoad } from '@/lib/db/heavy'
import { prisma } from '@/lib/prisma'
import { normalizeOrgName } from '@/lib/text/org-name-match'
import { cityFromAddress } from '@/lib/workforce/places'
import { cleanEmployer, readableType } from './public-tracker'
import { withoutFilingStatus } from './filing-status'

// Data for the public /layoffs pages: WARN notices as filed with state labor
// departments. Reported layoffs (layoffs.fyi, press) are not WARN notices and
// stay on the main tracker only. Facts only — nothing here ranks employers or
// says anything about individual workers.

const DAY_MS = 24 * 60 * 60 * 1000
export const TWELVE_MONTHS_MS = 365 * DAY_MS
export const TWENTY_FOUR_MONTHS_MS = 2 * 365 * DAY_MS

/**
 * The URL slug for an employer. Built from the cleaned name so one employer's
 * filings land on one page however a state wrote it: "Grunt Style" in Arizona
 * and "Grunt Style, LLC 4267 Legendary Drive … Destin FL 32541" in Florida
 * are both /layoffs/company/grunt-style.
 */
export function employerSlug(rawEmployer: string, matchedCompanyName: string | null): string {
  const name = cleanEmployer(withoutFilingStatus(rawEmployer).replace(/\s*\([^)]*\)\s*$/, '').replace(/\s+-\s+.*$/, ''), matchedCompanyName && withoutFilingStatus(matchedCompanyName))
  return mergedSlug(stripSlugSuffixes(normalizeOrgName(name).replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')).slice(0, 80))
}

/**
 * Subsidiaries Justin ruled belong on their parent's page (2026-10-26). An explicit list, never a rule:
 * which legal entities share an employer is a judgment, so a new pair is added here by hand.
 */
const MERGED_SLUGS: Record<string, string> = {
  'oracle-america': 'oracle',
  'meta-platforms': 'meta',
}

/** The page a slug's filings live on; the old spelling redirects there. */
export function mergedSlug(slug: string): string {
  return MERGED_SLUGS[slug] ?? slug
}

const SLUG_SUFFIXES = new Set(['incorporated', 'inc', 'llc', 'ltd', 'limited', 'corporation', 'corp', 'company', 'co', 'plc'])

/**
 * normalizeOrgName drops one trailing suffix; "Intel Corporation, Inc." leaves "intel-corporation".
 * Dropping them all keeps one employer on one page (the old spelling redirects).
 */
export function stripSlugSuffixes(slug: string): string {
  const parts = slug.split('-')
  while (parts.length > 1 && SLUG_SUFFIXES.has(parts[parts.length - 1])) parts.pop()
  return parts.join('-')
}

export interface PublicNotice {
  id: string
  state: string
  employer: string
  slug: string
  /** City or county, whichever the filing gives. */
  place: string | null
  /** The site's city from its address, even when the filing names a county (California, Texas, New York). */
  city: string | null
  workers: number | null
  /**
   * When the notice was filed. A state that publishes only the effective date (Pennsylvania) gets that date minus the 60 days WARN
   * requires, so the notice sorts and counts as recent; noticeDateKnown is false for those, and every place that shows the date
   * says "effective" instead of "filed".
   */
  noticeDate: Date
  noticeDateKnown: boolean
  /** When we collected it: what the alert emails use, since a state can publish a notice days after it was filed. */
  fetchedAt: Date
  effectiveDate: Date | null
  type: string | null
  /** The division of the employer the layoff is in, when the filing names one. */
  division: string | null
  sourceUrl: string | null
  board: { id: string; name: string; website: string | null; zip: string | null } | null
}

/** Every WARN filing on the public record, newest first. Cached per request. */
async function loadPublicNotices(): Promise<PublicNotice[]> {
  const rows = await prisma.warnNotice.findMany({
    where: {
      dismissedAt: null,
      source: 'WARN_FILING',
      state: { not: null },
      OR: [{ noticeDate: { not: null, lte: new Date() } }, { noticeDate: null, effectiveDate: { not: null } }],
      NOT: { sourceUrl: { contains: 'layoffs.fyi', mode: 'insensitive' } },
    },
    select: {
      id: true, state: true, employer: true, county: true, address: true, employees: true,
      noticeDate: true, fetchedAt: true, effectiveDate: true, layoffType: true, division: true, sourceUrl: true, workforceBoardId: true,
      companyMatchStatus: true, company: { select: { name: true } },
    },
  })
  const boardIds = [...new Set(rows.map((r) => r.workforceBoardId).filter((x): x is string => !!x))]
  const boards = boardIds.length
    ? await prisma.workforceBoard.findMany({ where: { id: { in: boardIds } }, select: { id: true, name: true, website: true, zip: true } })
    : []
  const boardById = new Map(boards.map((b) => [b.id, b]))
  const now = Date.now()
  const mapped = rows.map((r) => {
    const company = r.companyMatchStatus === 'MATCHED' ? r.company?.name ?? null : null
    const county = r.county?.replace(/\s+(County|Parish)$/i, '').trim() || null
    return {
      id: r.id,
      state: r.state!,
      employer: cleanEmployer(r.employer, company),
      slug: employerSlug(r.employer, company),
      // Florida writes the site address into the employer field instead.
      place: county ? `${county} County` : cityFromAddress(r.address, r.state) ?? cityFromAddress(r.employer, r.state),
      city: cityFromAddress(r.address, r.state),
      workers: r.employees,
      noticeDate: r.noticeDate ?? new Date(Math.min(r.effectiveDate!.getTime() - 60 * DAY_MS, now)),
      noticeDateKnown: r.noticeDate !== null,
      fetchedAt: r.fetchedAt,
      effectiveDate: r.effectiveDate,
      type: readableType(r.layoffType),
      division: r.division,
      sourceUrl: r.sourceUrl && /^https:\/\//.test(r.sourceUrl) ? r.sourceUrl : null,
      board: r.workforceBoardId ? boardById.get(r.workforceBoardId) ?? null : null,
    }
  })
  return mapped.sort((a, b) => b.noticeDate.getTime() - a.noticeDate.getTime() || (b.workers ?? 0) - (a.workers ?? 0))
}

// One load per instance per hour, shared by every page that needs the record; the per-request cache sits on top. Every load reads the whole
// filing table and its company names, and each server instance made its own: every five minutes that was most of the database's outbound data.
/** Bumped by forgetLayoffCaches so the next read on this instance loads again instead of waiting out the hour. */
let noticesVersion = 0
export const forgetLayoffNotices = () => { noticesVersion++ }
// Six hours in the shared cache since 2026-11-17 (egress: ~4k rows, re-read ~24 times an hour as instances refreshed it): a filing still
// shows at once, because every path that files one (warn-sync, layoff-news, the admin actions) calls publishLayoffsNow, which clears it.
const sharedNotices = memoTtl(60 * 60_000, () => `all:${noticesVersion}`, () => heavy(() => sharedLoad('public-notices-v2', 6 * 3600, loadPublicNotices)))
export const getPublicNotices = cache(() => sharedNotices())

export interface StateSummary {
  state: string
  /** Notices in the last 12 months. */
  recent: number
  recentWorkers: number
  latest: Date
  /** Every notice on file for the state. */
  earliestOnFile: Date
}

/** States with at least one notice in the last 12 months, plus their counts. */
export async function getStateSummaries(): Promise<StateSummary[]> {
  const notices = await getPublicNotices()
  const cutoff = Date.now() - TWELVE_MONTHS_MS
  const by = new Map<string, StateSummary>()
  for (const n of notices) {
    const s = by.get(n.state) ?? { state: n.state, recent: 0, recentWorkers: 0, latest: n.noticeDate, earliestOnFile: n.noticeDate }
    if (n.noticeDate.getTime() >= cutoff) {
      s.recent++
      s.recentWorkers += n.workers ?? 0
    }
    if (n.noticeDate > s.latest) s.latest = n.noticeDate
    if (n.noticeDate < s.earliestOnFile) s.earliestOnFile = n.noticeDate
    by.set(n.state, s)
  }
  return [...by.values()].filter((s) => s.recent > 0)
}

/** Whether /layoffs/<state> exists: a state page is built only for states with a notice in the last 12 months. */
export async function hasLayoffStatePage(code: string): Promise<boolean> {
  return (await getStateSummaries().catch(() => [])).some((s) => s.state === code)
}

export interface CompanySummary {
  slug: string
  name: string
  notices: PublicNotice[]
  latest: Date
  states: string[]
}

/** Every employer with at least one notice, keyed by slug. */
export async function getCompanies(): Promise<Map<string, CompanySummary>> {
  const notices = await getPublicNotices()
  const by = new Map<string, CompanySummary>()
  for (const n of notices) {
    if (!n.slug) continue
    const c = by.get(n.slug) ?? { slug: n.slug, name: n.employer, notices: [], latest: n.noticeDate, states: [] }
    c.notices.push(n)
    if (n.noticeDate > c.latest) c.latest = n.noticeDate
    if (!c.states.includes(n.state)) c.states.push(n.state)
    by.set(n.slug, c)
  }
  // The display name: the shortest spelling, which is the one without a
  // site address or legal suffix appended.
  for (const c of by.values()) c.name = c.notices.map((n) => n.employer).sort((a, b) => a.length - b.length)[0]
  return by
}

/**
 * The page a slug that matches no employer should go to: the same employer under a fuller or shorter spelling
 * ("acme" for "acme-holdings", "oracle-america" for "oracle"), or null when nothing matches. A prefix counts only
 * when exactly one slug starts with it, so a guess never lands on the wrong employer.
 */
export function resolveCompanySlug(slug: string, known: Iterable<string>): string | null {
  const keys = new Set(known)
  if (keys.has(slug)) return slug
  // A page from before the state's status word came off the name ("update-dfs-group-lp", "rescinded-hendall").
  const plain = slug.replace(/^(?:updated?|rescinded)-(?:\d{1,2}-)?(?=[a-z0-9]{2})/, '')
  if (plain !== slug) return resolveCompanySlug(plain, keys)
  const base = mergedSlug(stripSlugSuffixes(slug))
  if (keys.has(base)) return base
  const longer = [...keys].filter((k) => k.startsWith(`${base}-`))
  if (longer.length === 1) return longer[0]
  // A place appended to the name ("woodbridge-group-lansing" for "woodbridge-group"): drop trailing words,
  // keeping at least two, and accept only an exact employer slug so a guess never lands on the wrong one.
  const parts = base.split('-')
  for (let n = parts.length - 1; n >= 2; n--) {
    const shorter = mergedSlug(parts.slice(0, n).join('-'))
    if (keys.has(shorter)) return shorter
  }
  return null
}

/** Press reports that name the employer, newest first. */
export async function getNewsMentions(company: CompanySummary) {
  const keys = [...new Set([...company.notices.map((n) => normalizeOrgName(n.employer)), normalizeOrgName(company.name)])]
  const rows = await prisma.layoffNewsMention.findMany({
    where: { OR: [{ companyKey: { in: keys } }, { noticeId: { in: company.notices.map((n) => n.id) } }] },
    select: { id: true, headline: true, url: true, publisher: true, publishedAt: true, noticeId: true },
    orderBy: { publishedAt: 'desc' },
    take: 20,
  })
  const dismissed = await dismissedNoticeIds(rows.map((r) => r.noticeId))
  return rows.filter((r) => !r.noticeId || !dismissed.has(r.noticeId)).map(({ noticeId: _n, ...r }) => r)
}

/**
 * The notices among these that were dismissed. Their news is not about a layoff ("EiDLexit Moves Headquarters to Houston", taken
 * down 2026-12-10), so it is never shown as layoff coverage, even on a company page that has a real filing. At most a few dozen ids.
 */
export async function dismissedNoticeIds(ids: (string | null)[]): Promise<Set<string>> {
  const want = [...new Set(ids.filter((id): id is string => !!id))]
  if (!want.length) return new Set()
  const rows = await prisma.warnNotice.findMany({ where: { id: { in: want }, dismissedAt: { not: null } }, select: { id: true } })
  return new Set(rows.map((r) => r.id))
}

/** "Oct 1, 2026", as a calendar date. */
export const noticeDay = (d: Date) =>
  d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })


/** The employers with the most workers named in notices over the last 12 months, for the hub's links to their pages. */
export async function getLargestRecentEmployers(limit: number): Promise<{ slug: string; name: string; workers: number; notices: number }[]> {
  const cutoff = Date.now() - TWELVE_MONTHS_MS
  const out: { slug: string; name: string; workers: number; notices: number }[] = []
  for (const c of (await getCompanies()).values()) {
    const recent = c.notices.filter((n) => n.noticeDate.getTime() >= cutoff)
    if (!recent.length) continue
    out.push({ slug: c.slug, name: c.name, workers: recent.reduce((t, n) => t + (n.workers ?? 0), 0), notices: recent.length })
  }
  return out.sort((a, b) => b.workers - a.workers || b.notices - a.notices).slice(0, limit)
}
