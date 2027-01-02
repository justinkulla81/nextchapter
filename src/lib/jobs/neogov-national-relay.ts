import 'server-only'
import { prisma } from '@/lib/prisma'
import { linkPostingsToCompanies } from '@/lib/companies/posting-company'
import { boardRow, judge, parseJobPostingLd, THIRTY_DAYS_MS, type KeptJob } from '@/lib/jobs/gov-feed-core'
import { recordReaderRead } from '@/lib/jobs/reader-health'
import { noteAnswer } from '@/lib/jobs/reader-health-rules'
import { NEOGOV_JOB_PREFIX } from '@/lib/jobs/regional-ats-core'
import { NEOGOV_NATIONAL_ADDED_BY, NEOGOV_SITEMAP_URL } from '@/lib/jobs/neogov-feed'
import {
  NATIONAL_FILE_BATCH, NATIONAL_SKIP_DAYS, nationalCandidates, neogovJobNumber, pickFetch, sitemapComplete, sitemapJobsFromKeys, sweepOwnRows,
} from '@/lib/jobs/neogov-national-rules'
import { fileJobsReportNeogov, planJobsReportNeogov, type ReportFileResult } from '@/lib/jobs/jobsreport-neogov-relay'

// The national NEOGOV feed, read through the GitHub relay (scripts/neogov-relay/run.mjs) since 2026-12-31, because
// governmentjobs.com does not answer this app's servers. Once a day, after that day's metro and agency boards, the runner reads the
// sitemap (one request) and posts its job keys here:
//   plan   confirms the day's seventh of our rows still listed, reopens those closed only for age, closes rows no longer listed
//          (only from a whole sitemap), and answers which job pages to fetch: the day's seventh of the listed jobs whose titles pass
//          the screen, not held under any source, not owned by a metro or agency relay board (FeedSkip 'relay_listed') and not turned
//          down in the last 30 days, newest first, at most NATIONAL_MAX_FETCH;
//   file   the JSON-LD of those job pages, NATIONAL_FILE_BATCH at a time: each through the feeds' screen (gov-feed-core judge, as
//          the Vercel cron used), kept jobs filed as `neogov_feed` rows, the rest noted in FeedSkip.
// The jobs report's NEOGOV reader rides on the same sitemap and job pages (jobsreport-neogov-relay.ts, since 2027-01-02): the plan
// also sweeps the report's rows and answers `reportFetch`, the extra pages only the report needs (white-collar titles at every
// level, which the board's seniority screen or its "held elsewhere" rule leaves out); every posted page is offered to the report,
// and only the pages the runner marks as the board's (`board`) go through the board's screen.
// One owner per job url: a job a metro place search or a Louisville agency page lists is the metro's or the agency board's (they
// record what they list in FeedSkip, refreshed each week), a job already on the board is whoever filed it, and closing only ever
// touches this feed's own rows.
//
// Database reads per run: this feed's own rows (id, url, archivedAt, closeReason; ~6-12k narrow rows), the held urls and FeedSkip
// urls among the day's ~1,500 candidates (url in …), and the urls under the agency pages (`/careers/`, tens of rows). Writes: about
// 1,000 confirmations, the reopened rows, the closed rows, the new rows and the FeedSkip notes.

const SRC = { addedBy: NEOGOV_NATIONAL_ADDED_BY, sourceName: 'NEOGOV' }
const AGENCY_PREFIX = 'https://www.governmentjobs.com/careers/'
const DAY_MS = 86_400_000
const range = (p: string) => ({ gte: p, lt: p + '\uffff' })

export interface NationalPlan {
  complete: boolean
  listed: number
  candidates: number
  confirmed: number
  revived: number
  archived: number
  fetch: string[]
  /** Extra job pages the jobs report needs (none of them in `fetch`); the runner fetches them after the board's. */
  reportFetch: string[]
  /** The jobs report's sweep of this sitemap (jobsreport_posting), or why it did not run. */
  report?: { seen: number; missed: number; closed: number; note?: string }
  note?: string
}

async function urlsIn<T>(urls: string[], read: (chunk: string[]) => Promise<T[]>): Promise<T[]> {
  const out: T[] = []
  for (let i = 0; i < urls.length; i += 1000) out.push(...await read(urls.slice(i, i + 1000)))
  return out
}

/** From the sitemap's keys: the day's sweep of our own rows, and the job pages the runner should fetch. */
export async function planNationalRelay(input: { keys: unknown; closed: boolean; day: number; failure?: { url: string; status: number } | null }, now = new Date()): Promise<NationalPlan> {
  const jobs = sitemapJobsFromKeys(input.keys)
  const empty: NationalPlan = { complete: false, listed: jobs.length, candidates: 0, confirmed: 0, revived: 0, archived: 0, fetch: [], reportFetch: [] }
  if (input.failure) noteAnswer(input.failure.url, input.failure.status)
  else noteAnswer(NEOGOV_SITEMAP_URL, 200)
  const complete = sitemapComplete(jobs, input.closed)
  await recordReaderRead({ url: NEOGOV_SITEMAP_URL, employer: 'NEOGOV (national sitemap)', ok: complete, failure: complete ? null : input.failure ? `HTTP ${input.failure.status || 'no answer'}` : 'short' })
  if (!complete) return { ...empty, note: input.failure ? `sitemap not read (${input.failure.status || 'no answer'}): nothing changed` : 'sitemap short or cut off: nothing changed' }

  const listed = new Set(jobs.map((j) => j.url))
  const own = await prisma.exclusiveJobPosting.findMany({
    where: { url: range(NEOGOV_JOB_PREFIX), addedBy: SRC.addedBy, OR: [{ archivedAt: null }, { closeReason: 'expired', archivedAt: { gt: new Date(now.getTime() - 60 * DAY_MS) } }] },
    select: { id: true, url: true, archivedAt: true, closeReason: true },
  })
  const sweep = sweepOwnRows(own, listed, input.day)
  const expiresAt = new Date(now.getTime() + THIRTY_DAYS_MS)
  for (let i = 0; i < sweep.confirm.length; i += 1000) {
    await prisma.exclusiveJobPosting.updateMany({ where: { id: { in: sweep.confirm.slice(i, i + 1000) } }, data: { expiresAt, lastConfirmedAt: now, lastVerifiedAt: now } })
  }
  for (let i = 0; i < sweep.revive.length; i += 1000) {
    await prisma.exclusiveJobPosting.updateMany({ where: { id: { in: sweep.revive.slice(i, i + 1000) } }, data: { archivedAt: null, closeReason: null, expiresAt, lastConfirmedAt: now, lastVerifiedAt: now } })
  }
  for (let i = 0; i < sweep.archive.length; i += 1000) {
    await prisma.exclusiveJobPosting.updateMany({ where: { id: { in: sweep.archive.slice(i, i + 1000) }, addedBy: SRC.addedBy }, data: { archivedAt: now, closeReason: 'removed' } })
  }

  const candidates = nationalCandidates(jobs, input.day)
  const urls = candidates.map((c) => c.url)
  const since = new Date(now.getTime() - NATIONAL_SKIP_DAYS * DAY_MS)
  const [held, skipped, agencyRows, agencySkips] = await Promise.all([
    urlsIn(urls, (chunk) => prisma.exclusiveJobPosting.findMany({ where: { url: { in: chunk } }, select: { url: true } })),
    urlsIn(urls, (chunk) => prisma.feedSkip.findMany({ where: { url: { in: chunk }, at: { gt: since } }, select: { url: true } })),
    prisma.exclusiveJobPosting.findMany({ where: { url: range(AGENCY_PREFIX) }, select: { url: true }, take: 20_000 }),
    prisma.feedSkip.findMany({ where: { url: range(AGENCY_PREFIX), at: { gt: since } }, select: { url: true }, take: 20_000 }),
  ])
  const agencyNumbers = new Set([...agencyRows, ...agencySkips].map((r) => neogovJobNumber(r.url)).filter((n): n is number => n !== null))
  // FeedSkip notes of governmentjobs.com older than twice the retry window are no longer read: clear them.
  await prisma.feedSkip.deleteMany({ where: { url: range('https://www.governmentjobs.com/'), at: { lt: new Date(now.getTime() - 2 * NATIONAL_SKIP_DAYS * DAY_MS) } } })
  const fetch = pickFetch(candidates, new Set(held.map((h) => h.url)), new Set(skipped.map((s) => s.url)), agencyNumbers)
  // The report's part never stops the board's: a failure there leaves the report's rows as they were.
  let reportFetch: string[] = []
  let report: NationalPlan['report']
  try {
    const r = await planJobsReportNeogov(jobs, input.day, fetch)
    reportFetch = r.fetch
    report = { seen: r.seen, missed: r.missed, closed: r.closed }
  } catch (e) {
    report = { seen: 0, missed: 0, closed: 0, note: `jobs report not updated: ${e instanceof Error ? e.message.slice(0, 200) : 'error'}` }
  }
  return {
    complete: true,
    listed: jobs.length,
    candidates: candidates.length,
    confirmed: sweep.confirm.length,
    revived: sweep.revive.length,
    archived: sweep.archive.length,
    fetch,
    reportFetch,
    report,
    ...(sweep.archiveHeld ? { note: 'more than a quarter of our open rows left the sitemap: none closed' } : {}),
  }
}

export interface NationalFileResult {
  received: number; parsed: number; created: number; skippedByScreen: number; skippedOld: number; skippedInternal: number; noPosting: number
  /** What the jobs report filed from the same pages. */
  report?: ReportFileResult | { error: string }
}

const JOB_URL = /^https:\/\/www\.governmentjobs\.com\/jobs\/\d+-\d+\/[^\s?#<>"/]*$/

/**
 * Files job pages the plan asked for ({ url: JSON-LD }), at most NATIONAL_FILE_BATCH per call: the board's (`board`, the urls of its
 * `fetch`; every page when the runner sends no list) through the feeds' screen, and every page offered to the jobs report.
 */
export async function fileNationalRelay(pages: Record<string, string>, now = new Date(), board?: string[]): Promise<NationalFileResult> {
  const valid = Object.entries(pages).filter(([url, text]) => JOB_URL.test(url) && typeof text === 'string').slice(0, NATIONAL_FILE_BATCH)
  const mine = board ? new Set(board) : null
  const entries = mine ? valid.filter(([url]) => mine.has(url)) : valid
  const res: NationalFileResult = { received: entries.length, parsed: 0, created: 0, skippedByScreen: 0, skippedOld: 0, skippedInternal: 0, noPosting: 0 }
  const kept: KeptJob[] = []
  const skips: { url: string; reason: string }[] = []
  for (const [url, text] of entries) {
    const posting = parseJobPostingLd(text)
    if (!posting || !posting.employer) { res.noPosting += 1; skips.push({ url, reason: 'no_jobposting' }); continue }
    res.parsed += 1
    const v = judge(posting, now)
    if (!v.keep) {
      if (v.reason === 'screen') res.skippedByScreen += 1
      else if (v.reason === 'old') res.skippedOld += 1
      else res.skippedInternal += 1
      skips.push({ url, reason: v.reason })
      continue
    }
    kept.push({ url, posting, level: v.level, location: v.location, closesAt: posting.closesAt ?? null })
  }
  if (kept.length > 0) {
    const expiresAt = new Date(now.getTime() + THIRTY_DAYS_MS)
    const companyIds = await linkPostingsToCompanies([...new Set(kept.map((k) => k.posting.employer))])
    const r = await prisma.exclusiveJobPosting.createMany({
      skipDuplicates: true,
      data: kept.map((k) => ({
        ...boardRow(k, SRC, now, k.closesAt ? new Date(Math.min(k.closesAt.getTime() + DAY_MS, now.getTime() + 2 * THIRTY_DAYS_MS)) : expiresAt),
        companyId: companyIds.get(k.posting.employer) ?? null,
      })),
    })
    res.created = r.count
  }
  await noteFeedSkips(SRC.addedBy, skips)
  try {
    res.report = await fileJobsReportNeogov(Object.fromEntries(valid))
  } catch (e) {
    res.report = { error: e instanceof Error ? e.message.slice(0, 200) : 'error' }
  }
  return res
}

/** FeedSkip notes ({ url, reason }), refreshed when already there. */
async function noteFeedSkips(source: string, skips: { url: string; reason: string }[]): Promise<void> {
  for (let i = 0; i < skips.length; i += 2000) {
    const part = skips.slice(i, i + 2000)
    await prisma.$executeRaw`
      INSERT INTO "FeedSkip" (url, source, reason, at)
      SELECT u, ${source}, r, now() FROM unnest(${part.map((s) => s.url)}::text[], ${part.map((s) => s.reason)}::text[]) AS t(u, r)
      ON CONFLICT (url) DO UPDATE SET source = EXCLUDED.source, reason = EXCLUDED.reason, at = EXCLUDED.at`
  }
}

/**
 * The jobs a metro or agency relay board listed in full (its own jobs, whatever it filed or turned down), so the national feed
 * leaves them to it: one owner per job url. Refreshed each week the board is read; after NATIONAL_SKIP_DAYS without a read the
 * national feed may take them up.
 */
export async function recordRelayListed(source: string, urls: string[]): Promise<void> {
  await noteFeedSkips(source, [...new Set(urls)].map((url) => ({ url, reason: 'relay_listed' })))
}
