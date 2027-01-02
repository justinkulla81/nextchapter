import 'server-only'
import { createHash } from 'node:crypto'
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { parseJobPostingLd, type FeedPosting, type SitemapJob } from '@/lib/jobs/gov-feed-core'
import { isRelevantTitle } from '@/lib/jobs/gov-titles'
import { CLASSIFY_NEW_US_NEOGOV_SQL } from '@/lib/jobs/jobsreport-classify-sql'
import { NATIONAL_FILE_BATCH } from '@/lib/jobs/neogov-national-rules'
import {
  REPORT_CLOSE_AFTER, REPORT_GEO as GEO, REPORT_SOURCE as SOURCE, reportFetch, reportJobFromUrl, reportPid, reportSweep,
} from '@/lib/jobs/jobsreport-neogov-rules'

// The jobs report's NEOGOV reader (jobsreport_posting, geo 'us-neogov'), on the GitHub NEOGOV relay since 2027-01-02. The weekly
// Vercel cron that did this (jobsreport-neogov) never read the sitemap: governmentjobs.com does not answer this app's servers, and
// the rows had not moved since the hand-run crawl of 2026-11-13. Now the national sitemap the relay reads each day for the board
// (neogov-national-relay.ts) feeds the report too:
//   plan   (from planNationalRelay, whole sitemaps only) marks the day's share of the report's listed rows seen, counts a miss for
//          every open row no longer listed (closed after REPORT_CLOSE_AFTER in a row; not twice the same day) and answers which
//          A row not seen for over 14 days (the backlog from before the relay) closes on its last_seen date, not today, so
//          the report does not count November and December closes in January.
//          extra job pages the report needs: the day's share of relevant titles it does not hold open, beyond those the board asked
//          for (the runner fetches each page once for both), at most REPORT_MAX_FETCH;
//   file   (from the national file phase) every job page the runner posts, the board's and the report's, is offered here: a
//          relevant title not held open is inserted (or a closed row reopened), then tagged with the white-collar rules.
// Same frame, fields and closing rule as the Vercel cron: every white-collar title at every level, entry level included. It never
// reads or writes ExclusiveJobPosting, and the board never touches jobsreport_posting.
//
// Database reads per run: posting_id and missed_runs of the report's open rows (about 10-16,000 rows, ~45 bytes each, once a day),
// and per file call the open ids among the ≤50 posted pages. Writes: ~2,500 touches, the misses and closes, and the new rows.

export interface ReportPlan {
  runId: string
  seen: number
  missed: number
  closed: number
  fetch: string[]
}

/** The report's sweep of a whole sitemap and the extra job pages it wants. Call only when the sitemap is whole. */
export async function planJobsReportNeogov(jobs: SitemapJob[], day: number, boardFetch: string[]): Promise<ReportPlan> {
  const listed = new Set(jobs.filter((j) => isRelevantTitle(j.title)).map((j) => reportPid(j.id)))
  // A second plan the same UTC day (a re-run of the workflow) uses that day's run and counts no second miss.
  const today = await prisma.$queryRaw<{ run_id: bigint }[]>`select run_id from jobsreport_run
    where geo = ${GEO} and source_name = ${SOURCE} and started_at >= date_trunc('day', now()) order by run_id desc limit 1`
  const runId = today[0]?.run_id ?? (await prisma.$queryRaw<{ run_id: bigint }[]>`insert into jobsreport_run (geo, source_name, source_type, note)
    values (${GEO}, ${SOURCE}, 'public_sector', 'neogov relay') returning run_id`)[0].run_id

  const open = await prisma.$queryRaw<{ posting_id: string; missed_runs: number | null }[]>`
    select posting_id, missed_runs from jobsreport_posting where geo = ${GEO} and source_name = ${SOURCE} and closed_at is null limit 60000`
  const sweep = reportSweep(open, listed, day, today.length === 0)
  for (let i = 0; i < sweep.seen.length; i += 2000) {
    await prisma.$executeRaw`update jobsreport_posting set last_seen = now(), missed_runs = 0, last_run_id = ${runId}::bigint
      where posting_id = any(${sweep.seen.slice(i, i + 2000)}::text[])`
  }
  for (let i = 0; i < sweep.missed.length; i += 2000) {
    await prisma.$executeRaw`update jobsreport_posting set missed_runs = coalesce(missed_runs, 0) + 1,
      closed_at = case when coalesce(missed_runs, 0) + 1 >= ${REPORT_CLOSE_AFTER}
        then (case when last_seen < now() - interval '14 days' then last_seen else now() end) else null end
      where posting_id = any(${sweep.missed.slice(i, i + 2000)}::text[]) and geo = ${GEO} and closed_at is null`
  }
  const fetch = reportFetch(jobs, day, new Set(open.map((r) => r.posting_id)), new Set(boardFetch))
  return { runId: String(runId), seen: sweep.seen.length, missed: sweep.missed.length, closed: sweep.closing.length, fetch }
}

export interface ReportFileResult { offered: number; relevant: number; held: number; inserted: number; reopened: number; noPosting: number; tagged: number }

/** Files job pages ({ url: JSON-LD }) into the report: relevant titles it does not hold open. At most NATIONAL_FILE_BATCH. */
export async function fileJobsReportNeogov(pages: Record<string, string>): Promise<ReportFileResult> {
  const entries = Object.entries(pages).slice(0, NATIONAL_FILE_BATCH)
  const res: ReportFileResult = { offered: entries.length, relevant: 0, held: 0, inserted: 0, reopened: 0, noPosting: 0, tagged: 0 }
  const wanted = entries
    .map(([url, text]) => ({ url, text, job: reportJobFromUrl(url) }))
    .filter((e): e is { url: string; text: string; job: { id: string; title: string } } => !!e.job && typeof e.text === 'string' && isRelevantTitle(e.job.title))
  res.relevant = wanted.length
  if (wanted.length === 0) return res
  const heldRows = await prisma.$queryRaw<{ posting_id: string }[]>`select posting_id from jobsreport_posting
    where posting_id = any(${wanted.map((w) => reportPid(w.job.id))}::text[]) and closed_at is null`
  const held = new Set(heldRows.map((r) => r.posting_id))
  res.held = held.size
  const batch: { id: string; url: string; p: FeedPosting }[] = []
  for (const w of wanted) {
    if (held.has(reportPid(w.job.id))) continue
    const p = parseJobPostingLd(w.text)
    if (!p || !p.employer) { res.noPosting += 1; continue }
    batch.push({ id: w.job.id, url: w.url, p })
  }
  if (batch.length === 0) return res

  const today = await prisma.$queryRaw<{ run_id: bigint }[]>`select run_id from jobsreport_run
    where geo = ${GEO} and source_name = ${SOURCE} and started_at >= date_trunc('day', now()) order by run_id desc limit 1`
  const runId = today[0]?.run_id ?? (await prisma.$queryRaw<{ run_id: bigint }[]>`insert into jobsreport_run (geo, source_name, source_type, note)
    values (${GEO}, ${SOURCE}, 'public_sector', 'neogov relay') returning run_id`)[0].run_id
  const city = (p: FeedPosting) => (p.location ? p.location.split(',')[0].trim() : null)
  const rows = await prisma.$queryRaw<{ inserted: boolean }[]>(Prisma.sql`
    insert into jobsreport_posting (posting_id, geo, source_name, source_type, employer, title, url, description, desc_hash, location_raw,
      city, state, employment_type, pay_min, pay_max, pay_period, pay_stated, posted_at, posted_precision, arrangement, last_seen, last_run_id, missed_runs)
    select t.*, 'unspecified', now(), ${runId}::bigint, 0 from unnest(
      ${batch.map((b) => reportPid(b.id))}::text[], ${batch.map(() => GEO)}::text[], ${batch.map(() => SOURCE)}::text[], ${batch.map(() => 'public_sector')}::text[],
      ${batch.map((b) => b.p.employer)}::text[], ${batch.map((b) => b.p.title)}::text[], ${batch.map((b) => b.url)}::text[],
      ${batch.map((b) => b.p.description)}::text[], ${batch.map((b) => (b.p.description ? createHash('sha1').update(b.p.description).digest('hex') : null))}::text[],
      ${batch.map((b) => b.p.location)}::text[], ${batch.map((b) => city(b.p))}::text[], ${batch.map((b) => b.p.state)}::text[],
      ${batch.map((b) => b.p.employmentType)}::text[], ${batch.map((b) => b.p.salaryMin)}::numeric[], ${batch.map((b) => b.p.salaryMax)}::numeric[],
      ${batch.map((b) => (b.p.salaryMin ? 'year' : null))}::text[], ${batch.map((b) => b.p.salaryMin != null)}::boolean[],
      ${batch.map((b) => (b.p.postedAt ? b.p.postedAt.toISOString() : null))}::timestamptz[], ${batch.map(() => 'date')}::text[]
    ) as t(posting_id, geo, source_name, source_type, employer, title, url, description, desc_hash, location_raw, city, state, employment_type,
      pay_min, pay_max, pay_period, pay_stated, posted_at, posted_precision)
    on conflict (posting_id) do update set closed_at = null, missed_runs = 0, last_seen = now(), last_run_id = excluded.last_run_id
      where jobsreport_posting.closed_at is not null
    returning (xmax = 0) as inserted`)
  res.inserted = rows.filter((r) => r.inserted).length
  res.reopened = rows.length - res.inserted
  if (res.inserted > 0) res.tagged = Number(await prisma.$executeRawUnsafe(CLASSIFY_NEW_US_NEOGOV_SQL))
  await prisma.$executeRaw`update jobsreport_run set finished_at = now(), fetched = coalesce(fetched, 0) + ${rows.length} where run_id = ${runId}::bigint`
  return res
}
