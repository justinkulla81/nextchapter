import 'server-only'
import { prisma } from '@/lib/prisma'
import { createResend } from '@/lib/email/resend-client'
import { captureServerEvent } from '@/lib/posthog/server'
import { DROP_MIN_JOBS, FLAG_LABEL, FLAG_ORDER, flagFor, READER_KEY_SQL, readerKey, SNAPSHOT_HOUR_UTC, type FlagKind } from '@/lib/jobs/reader-health-rules'

// Job reader health (2026-12-21). Big employers fell off the board without anyone noticing (UofL Health's board dropped to one job;
// Workday hosts began answering our servers with a Cloudflare challenge). Once a day the job-health watchdog:
//   1. counts the open jobs we show per job source, inside the database (INSERT ... SELECT: no posting rows leave it);
//   2. flags a source that worked and stopped: turned away (a bot challenge or 403) twice running or failed three reads in a row,
//      with no good read for a day (reader-health-rules.ts STUCK_HOURS), or lost more than half of 10+ jobs since a week ago.
//      A reader that never read its list is not shown (owner, 2026-12-23);
//   3. emails the owner, through the watchdog's own alert email, the sources newly flagged that day.
// The Job health page lists every source flagged now. We never try to get around a block.
//
// Data: the daily count scans the open rows of ExclusiveJobPosting once (~115k index rows) and writes ~11k small rows in the
// database; about 3 MB a day leave it (the flag queries and the page). Kept 21 days.

const SITE = 'https://launchyournextchapter.com'
const ALERT_TO = 'justin@launchyournextchapter.com'
const KEEP_DAYS = 21
/** The board shows jobs confirmed open in the last this many days (as the employer coverage tracker). */
const SHOWN_DAYS = 14

const dayString = (d: Date) => d.toISOString().slice(0, 10)
const addDays = (day: string, n: number) => dayString(new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000))

/**
 * A feed's read of one board: ok, or why it failed. Fail-soft and one small upsert per board read. `failure` null on a failed read
 * means the list was cut short by the feed's time budget, which is not the reader's fault: nothing is recorded.
 */
export async function recordReaderRead(r: { url: string; employer?: string | null; ok: boolean; failure?: string | null }): Promise<void> {
  if (!r.ok && !r.failure) return
  try {
    const key = readerKey(r.url)
    if (!key) return
    const at = new Date()
    const employer = r.employer ?? undefined
    if (r.ok) {
      await prisma.readerSourceHealth.upsert({
        where: { key },
        create: { key, employer, lastReadAt: at, lastOkAt: at },
        update: { employer, lastReadAt: at, lastOkAt: at, failStreak: 0 },
      })
    } else {
      await prisma.readerSourceHealth.upsert({
        where: { key },
        create: { key, employer, lastReadAt: at, lastFailAt: at, lastFailure: r.failure, failStreak: 1 },
        update: { employer, lastReadAt: at, lastFailAt: at, lastFailure: r.failure, failStreak: { increment: 1 } },
      })
    }
  } catch (err) {
    console.error('recordReaderRead failed:', err)
  }
}

/** Today's open-job count per source, written inside the database. Returns the sources counted. */
export async function takeReaderSnapshot(day: string): Promise<number> {
  return prisma.$transaction(
    async (tx) => {
      await tx.$executeRawUnsafe(`SET LOCAL statement_timeout = 120000`)
      const n = await tx.$executeRawUnsafe(
        `INSERT INTO "ReaderSourceDay" (day, key, employer, "companyId", "openJobs")
         SELECT $1::date, k, mode() WITHIN GROUP (ORDER BY "companyName"), mode() WITHIN GROUP (ORDER BY "companyId"), count(*)::int
         FROM (SELECT ${READER_KEY_SQL} AS k, "companyName", "companyId" FROM "ExclusiveJobPosting"
               WHERE "archivedAt" IS NULL AND "lastVerifiedAt" >= $1::date - ${SHOWN_DAYS}) s
         WHERE k <> ''
         GROUP BY k
         ON CONFLICT (day, key) DO NOTHING`,
        day,
      )
      await tx.$executeRawUnsafe(`DELETE FROM "ReaderSourceDay" WHERE day < $1::date - ${KEEP_DAYS}`, day)
      return n
    },
    { timeout: 150_000 },
  )
}

export interface FlaggedReader {
  key: string
  employer: string | null
  companyId: string | null
  /** Open jobs about a week ago (null: no count then). */
  before: number | null
  now: number
  kind: FlagKind
  failure: string | null
  failStreak: number
  lastReadAt: Date | null
}

export const adminLink = (f: Pick<FlaggedReader, 'companyId'>) =>
  f.companyId ? `${SITE}/support/admin/companies/${f.companyId}` : `${SITE}/support/admin/job-health#job-readers`

/** Every source flagged as of `day`'s count, worst first. Reads only the two days' counts and the failing readers. */
export async function loadReaderFlags(day: string): Promise<FlaggedReader[]> {
  const drops = await prisma.$queryRawUnsafe<{ key: string; employer: string | null; companyId: string | null; before: number; now: number }[]>(
    `WITH past AS (
       SELECT DISTINCT ON (key) key, employer, "companyId", "openJobs" FROM "ReaderSourceDay"
       WHERE day BETWEEN $1::date - 8 AND $1::date - 6 ORDER BY key, abs((day - ($1::date - 7))), day)
     SELECT p.key, coalesce(n.employer, p.employer) AS employer, coalesce(n."companyId", p."companyId") AS "companyId",
            p."openJobs" AS before, coalesce(n."openJobs", 0) AS now
     FROM past p LEFT JOIN "ReaderSourceDay" n ON n.key = p.key AND n.day = $1::date
     WHERE p."openJobs" >= ${DROP_MIN_JOBS} AND coalesce(n."openJobs", 0) * 2 < p."openJobs"
     ORDER BY p."openJobs" DESC LIMIT 1000`,
    day,
  )
  const failing = await prisma.readerSourceHealth.findMany({
    where: { failStreak: { gte: 1 }, lastReadAt: { gte: new Date(Date.parse(`${day}T00:00:00Z`) - SHOWN_DAYS * 86_400_000) } },
    select: { key: true, employer: true, failStreak: true, lastFailure: true, lastReadAt: true, lastOkAt: true },
    take: 2000,
  })
  const failKeys = failing.map((f) => f.key)
  // Judged as of now on today's run, or the end of a past day on the Job health page's history.
  const dayEnd = new Date(Math.min(Date.now(), Date.parse(`${day}T00:00:00Z`) + 86_400_000))
  const counts = failKeys.length
    ? await prisma.readerSourceDay.findMany({
        where: { key: { in: failKeys }, day: { in: [new Date(`${day}T00:00:00Z`), new Date(`${addDays(day, -7)}T00:00:00Z`)] } },
        select: { key: true, day: true, openJobs: true, employer: true, companyId: true },
      })
    : []
  const out = new Map<string, FlaggedReader>()
  for (const d of drops) {
    out.set(d.key, { key: d.key, employer: d.employer, companyId: d.companyId, before: Number(d.before), now: Number(d.now), kind: 'drop', failure: null, failStreak: 0, lastReadAt: null })
  }
  for (const f of failing) {
    const mine = counts.filter((c) => c.key === f.key)
    const today = mine.find((c) => dayString(c.day) === day)
    const past = mine.find((c) => dayString(c.day) !== day)
    const before = out.get(f.key)?.before ?? past?.openJobs ?? null
    const now = today?.openJobs ?? 0
    const kind = flagFor(before, now, { failStreak: f.failStreak, lastFailure: f.lastFailure, lastFailedLast: true, lastOkAt: f.lastOkAt, at: dayEnd })
    if (!kind) continue
    out.set(f.key, {
      key: f.key,
      employer: f.employer ?? today?.employer ?? past?.employer ?? null,
      companyId: today?.companyId ?? past?.companyId ?? out.get(f.key)?.companyId ?? null,
      before,
      now,
      kind,
      failure: f.lastFailure,
      failStreak: f.failStreak,
      lastReadAt: f.lastReadAt,
    })
  }
  return [...out.values()].sort((a, b) => FLAG_ORDER[a.kind] - FLAG_ORDER[b.kind] || (b.before ?? b.now) - (a.before ?? a.now))
}

/** The latest day with a count, for the Job health page. */
export async function latestReaderDay(): Promise<string | null> {
  const r = await prisma.readerSourceDay.findFirst({ orderBy: { day: 'desc' }, select: { day: true } })
  return r ? dayString(r.day) : null
}

const esc = (v: string) => v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

export function describeFlag(f: FlaggedReader): string {
  const counts = `${f.before == null ? '?' : f.before.toLocaleString()} → ${f.now.toLocaleString()} jobs`
  const why = f.kind === 'drop' ? FLAG_LABEL.drop : `${FLAG_LABEL[f.kind]} (${f.failure ?? 'error'}${f.failStreak > 1 ? `, ${f.failStreak} reads in a row` : ''})`
  return `${f.employer ?? f.key} · ${f.key} · ${counts} · ${why}`
}

/**
 * Once a day, on the first watchdog tick at or after SNAPSHOT_HOUR_UTC with no count for today: count, flag, email what is newly
 * flagged. Never throws.
 */
export async function runDailyReaderCheck(now = new Date()): Promise<{ counted: number; flagged: number; newlyFlagged: number; emailed: boolean } | null> {
  if (now.getUTCHours() < SNAPSHOT_HOUR_UTC) return null
  const day = dayString(now)
  try {
    const done = await prisma.readerSourceDay.findFirst({ where: { day: new Date(`${day}T00:00:00Z`) }, select: { key: true } })
    if (done) return null
    const counted = await takeReaderSnapshot(day)
    const flags = await loadReaderFlags(day)
    const keys = flags.map((f) => f.key)
    const prior = keys.length ? await prisma.readerSourceHealth.findMany({ where: { key: { in: keys } }, select: { key: true, flagKind: true } }) : []
    const priorKind = new Map(prior.map((p) => [p.key, p.flagKind]))
    const fresh = flags.filter((f) => priorKind.get(f.key) !== f.kind)
    let emailed = false
    if (fresh.length && process.env.RESEND_API_KEY) {
      const shown = fresh.slice(0, 40)
      const rows = shown.map((f) => `<li>${esc(describeFlag(f))} · <a href="${adminLink(f)}">open</a></li>`).join('')
      const more = fresh.length > shown.length ? `<p>And ${fresh.length - shown.length} more.</p>` : ''
      const still = flags.length - fresh.length
      try {
        const { error } = await createResend(process.env.RESEND_API_KEY, 'admin').emails.send({
          from: 'NextChapter <support@launchyournextchapter.com>',
          to: ALERT_TO,
          subject: `${fresh.length} job reader${fresh.length === 1 ? ' needs' : 's need'} attention`,
          html: `<p>These employer job sources started losing jobs or failing today (open jobs a week ago → now):</p><ul>${rows}</ul>${more}${still > 0 ? `<p>${still} more were already flagged.</p>` : ''}<p>A turned-away reader is a site blocking our servers (a bot challenge or 403): we do not get around it; the fix is a different source for that employer or leaving it out.</p><p><a href="${SITE}/support/admin/job-health#job-readers">Open job health</a></p>`,
        })
        if (error) console.error('Reader health email not sent', error)
        else emailed = true
      } catch (e) {
        console.error('Reader health email failed', e)
      }
    }
    // A flag is remembered once told (or when there is no mail key), so a failed send is tried again with tomorrow's count.
    if (emailed || !process.env.RESEND_API_KEY) {
      for (const f of fresh) {
        await prisma.readerSourceHealth.upsert({
          where: { key: f.key },
          create: { key: f.key, employer: f.employer, flagKind: f.kind, flaggedAt: now },
          update: { flagKind: f.kind, flaggedAt: now },
        })
      }
    }
    await prisma.readerSourceHealth.updateMany({ where: { flagKind: { not: null }, key: { notIn: keys } }, data: { flagKind: null, flaggedAt: null } })
    const result = { counted, flagged: flags.length, newlyFlagged: fresh.length, emailed }
    captureServerEvent('cron', 'reader_health_checked', { ...result, kinds: flags.reduce<Record<string, number>>((a, f) => ({ ...a, [f.kind]: (a[f.kind] ?? 0) + 1 }), {}) })
    return result
  } catch (err) {
    console.error('runDailyReaderCheck failed:', err)
    return null
  }
}
