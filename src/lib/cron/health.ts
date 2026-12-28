import type { CronSchedule } from './schedule'

export type JobHealth = 'healthy' | 'failed' | 'timed_out' | 'overdue' | 'waiting'

export interface RunSummary {
  status: string // RUNNING | OK | FAILED | TIMED_OUT
  startedAt: Date
  error?: string | null
}

/**
 * The longest route (and every bundle) may run 800 s, so a run still RUNNING after this was cut off. At 6 minutes the watchdog
 * marked live long jobs TIMED_OUT and retried them while they were still running (board-light-rows, 2026-11-06: deadlock).
 */
export const STUCK_AFTER_MS = 15 * 60_000

export function isStuck(run: RunSummary, now: Date): boolean {
  return run.status === 'RUNNING' && now.getTime() - run.startedAt.getTime() > STUCK_AFTER_MS
}

/**
 * Where one job stands, judged from its most recent run.
 *
 * `ledgerSince` is when the ledger first saw any run: a job with no runs at
 * all is only "overdue" once the ledger has existed longer than the job's
 * allowed gap — right after deploy it is "waiting", not broken.
 */
export function assessJob(
  s: Pick<CronSchedule, 'maxGapMinutes'>,
  latest: RunSummary | null,
  ledgerSince: Date | null,
  now: Date,
): { health: JobHealth; detail: string } {
  const gapMs = s.maxGapMinutes * 60_000
  if (!latest) {
    if (ledgerSince && now.getTime() - ledgerSince.getTime() > gapMs) {
      return { health: 'overdue', detail: 'No run has been recorded since tracking began.' }
    }
    return { health: 'waiting', detail: 'No run recorded yet.' }
  }
  if (latest.status === 'TIMED_OUT' || isStuck(latest, now)) {
    return { health: 'timed_out', detail: 'The last run was cut off at the time limit before it finished.' }
  }
  if (latest.status === 'FAILED') {
    return { health: 'failed', detail: latest.error ? `The last run failed: ${latest.error}` : 'The last run failed.' }
  }
  if (now.getTime() - latest.startedAt.getTime() > gapMs) {
    return { health: 'overdue', detail: 'The job has not started when it should have.' }
  }
  return { health: 'healthy', detail: 'The last run completed.' }
}

export const UNHEALTHY: ReadonlySet<JobHealth> = new Set(['failed', 'timed_out', 'overdue'])

/** Jobs that run at least hourly: one bad run is followed by another within the hour. */
export const FREQUENT_JOB_MAX_GAP_MINUTES = 180

/**
 * A frequent job's single failed or cut-off run is not worth an email when the run before it was fine — the next run
 * is minutes away and replaces it. Two bad runs in a row (or a first-ever run that fails) still count as broken.
 */
export function forgiveOneOff(
  s: Pick<CronSchedule, 'maxGapMinutes'>,
  assessed: { health: JobHealth; detail: string },
  previousStatus: string | null | undefined,
): { health: JobHealth; detail: string } {
  if (s.maxGapMinutes > FREQUENT_JOB_MAX_GAP_MINUTES) return assessed
  if (assessed.health !== 'failed' && assessed.health !== 'timed_out') return assessed
  if (previousStatus !== 'OK') return assessed
  return { health: 'healthy', detail: `One run did not finish (${assessed.health.replace('_', ' ')}); the run before it was fine and the next will retry.` }
}

/** A job that stays broken is mentioned again after this long, not every run. */
export const REALERT_MS = 24 * 3_600_000

/**
 * Whether a broken job goes in this email. A new kind of trouble always does. The same trouble is repeated after a day, and for a failed or
 * cut-off run only when the job has run again since: a weekly job's one bad run was emailed every day until the next week's
 * (upgrade-offer, Dec 22-28 2026), with nothing new to say.
 */
export function shouldAlert(
  s: { health: JobHealth; lastStartedAt: Date | null },
  prior: { reason: string; alertedAt: Date } | undefined,
  now: Date,
): boolean {
  if (!prior || prior.reason !== s.health) return true
  if (now.getTime() - prior.alertedAt.getTime() <= REALERT_MS) return false
  return s.health === 'overdue' || !s.lastStartedAt || s.lastStartedAt > prior.alertedAt
}
