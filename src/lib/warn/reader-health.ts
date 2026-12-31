import 'server-only'
import { prisma } from '@/lib/prisma'
import { createResend } from '@/lib/email/resend-client'
import { captureServerEvent } from '@/lib/posthog/server'
import { brokenStates, type BrokenState, type StateRead } from './reader-health-rules'

const ALERT_TO = 'justin@launchyournextchapter.com'

/**
 * State layoff readers that stopped. A state that fails does not fail the warn-sync job, so Ohio (its file moved), South Carolina (its
 * file was renamed) and Missouri went unread for weeks with every job showing healthy. Called once a day by the job watchdog; emails the
 * owner on Mondays, one line per state, only while something is broken. Two grouped reads, ~50 rows each. Never throws.
 */
export async function runStateReaderCheck(now = new Date()): Promise<BrokenState[]> {
  try {
    const rows = await prisma.$queryRaw<{ state: string; lastOkAt: Date | null; lastError: string | null; lastNewAt: Date | null; filed: number }[]>`
      SELECT r.state, r."lastOkAt", r."lastError", n."lastNewAt", coalesce(n.filed, 0)::int AS filed
      FROM (SELECT state, max("startedAt") FILTER (WHERE error IS NULL AND "finishedAt" IS NOT NULL) AS "lastOkAt",
                   left((array_agg(error ORDER BY "startedAt" DESC))[1], 160) AS "lastError"
            FROM "WarnSyncRun" WHERE "startedAt" > now() - interval '90 days' AND length(state) = 2 GROUP BY state) r
      LEFT JOIN (SELECT state, max("fetchedAt") AS "lastNewAt", count(*) AS filed
                 FROM "WarnNotice" WHERE source = 'WARN_FILING' AND "noticeDate" > now() - interval '365 days' GROUP BY state) n ON n.state = r.state`
    const reads: StateRead[] = rows.map((r) => ({ state: r.state, lastOkAt: r.lastOkAt, lastError: r.lastError, lastNewAt: r.lastNewAt, filedInYear: r.filed }))
    const broken = brokenStates(reads, now)
    if (!broken.length) return broken
    captureServerEvent('cron', 'state_layoff_readers_checked', { broken: broken.map((b) => b.state) })
    if (now.getUTCDay() !== 1 || !process.env.RESEND_API_KEY) return broken
    const { error } = await createResend(process.env.RESEND_API_KEY, 'admin').emails.send({
      from: 'NextChapter <support@launchyournextchapter.com>',
      to: ALERT_TO,
      subject: `Layoff filings have stopped arriving from ${broken.length === 1 ? broken[0].state : `${broken.length} states`}`,
      text: `The layoffs pages are missing new filings from:\n\n${broken.map((b) => `- ${b.state}: ${b.why}`).join('\n')}\n\nWhat to do: ask Claude to fix the state readers named here. This email repeats each Monday until they work.`,
    })
    if (error) console.error('State reader email not sent', error)
    return broken
  } catch (e) {
    console.error('runStateReaderCheck failed:', e)
    return []
  }
}
