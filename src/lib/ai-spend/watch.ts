import 'server-only'
import { prisma } from '@/lib/prisma'
import { createResend } from '@/lib/email/resend-client'
import { emailDocument, escapeHtml } from '@/lib/help/email-layout'
import { captureServerEvent } from '@/lib/posthog/server'
import { featureCostService, monthKey, ORG_COST_SERVICE, orgCostPeriod, SYSTEM_COST_SERVICE, systemCapFromEnv, unitsToUsd } from './user-budget'
import { hardStopUsd } from './org-pool'
import { orgPolicy } from './user-scope'
import {
  AI_SPEND_PAGE,
  ALERT_EVENT,
  alertEmailText,
  coverageDays,
  dailyRateUsd,
  EXPENSIVE_RUN_EVENT,
  EXPENSIVE_RUN_USD,
  expensiveRunRule,
  featureStats,
  monthProgress,
  PAUSE_RISK_DAYS,
  paceAlertUsdFromEnv,
  paceRule,
  pauseRiskRule,
  SPIKE_MIN_USD,
  SPIKE_MULTIPLE,
  spikeRule,
  systemMarkRule,
  SYSTEM_MARKS,
  unsentAlerts,
  type FeatureStat,
  type LedgerDayRow,
  type SpendAlert,
} from './watch-rules'

// The hourly AI spend early warning (`ai-spend-watch`, in bundle-hourly-light): the rules are in watch-rules.ts. It emails the
// owner through the admin mail path egress-watch uses, at most once per warning a day, and fires `ai_spend_alert_sent` for each
// warning (the PostHog event; its Postgres copy is what the dedupe reads).
//
// Reads per run (EXPLAIN in the PR):
//   - the ledger aggregate: AiCallLedger rows of the last 8 days by the createdAt index (prisma/manual/2026-12-21-ai-call-ledger-created-at.sql),
//     grouped in the database by pool, feature, model and day: a few hundred rows of ~70 B out;
//   - organizations' last 7 days, grouped by orgId: at most 200 rows of ~40 B;
//   - the month's feature counters (tens of rows), the system counter (one), the active organizations' counters (at most 200), their
//     budgets (cached 5 minutes);
//   - expensive-run and sent-alert events of the last day / month by the (event, createdAt) index: tens of rows.
// Never the ledger whole: every ledger read has a createdAt bound and the month filter, and is grouped before it leaves the database.

const ADMIN_TO = process.env.HELP_FORWARD_TO || process.env.CONTACT_FORWARD_TO || 'justin@launchyournextchapter.com'
const SUPPORT = 'support@launchyournextchapter.com'
const DAY_MS = 24 * 3600_000
const ORG_LIMIT = 200

export interface AiSpendWatch {
  month: string
  monthUsd: number
  dailyRateUsd: number
  projectedUsd: number
  thresholdUsd: number
  systemUsd: number
  systemCapUsd: number
  elapsedShare: number
  daysLeft: number
  coverageDays: number
  stats: FeatureStat[]
  alerts: SpendAlert[]
  /** Set when the ledger could not be read (the table missing): the pace figures then use the counters alone. */
  ledgerError: string | null
}

type Num = number | string | { toString(): string } | null
const n = (v: Num): number => (v == null ? 0 : Number(v))

async function ledgerRows(now: Date, months: string[]): Promise<{ rows: LedgerDayRow[]; oldest: Date | null }> {
  const since = new Date(now.getTime() - 8 * DAY_MS)
  const raw = await prisma.$queryRaw<{ pool: string; feature: string; model: string; day: number; calls: number; cost: Num; oldest: Date }[]>`
    SELECT "pool", "feature", "model",
      floor(extract(epoch FROM (${now}::timestamptz - "createdAt")) / 86400)::int AS day,
      count(*)::int AS calls, sum("costUsd")::float8 AS cost, min("createdAt") AS oldest
    FROM "AiCallLedger"
    WHERE "createdAt" >= ${since} AND "createdAt" <= ${now} AND "month" = ANY(${months}) AND "status" IN ('settled', 'failed_kept')
    GROUP BY 1, 2, 3, 4
    LIMIT 5000`
  let oldest: Date | null = null
  const rows = raw.map((r) => {
    const at = new Date(r.oldest)
    if (!oldest || at < oldest) oldest = at
    return { pool: r.pool, feature: r.feature, model: r.model, day: Math.min(7, Math.max(0, Number(r.day))), calls: Number(r.calls), costUsd: n(r.cost) }
  })
  return { rows, oldest }
}

async function orgRows(now: Date, months: string[]): Promise<{ orgId: string; dayUsd: number; weekUsd: number }[]> {
  const raw = await prisma.$queryRaw<{ orgId: string; day: Num; week: Num }[]>`
    SELECT "orgId", sum("costUsd") FILTER (WHERE "createdAt" >= ${new Date(now.getTime() - DAY_MS)})::float8 AS day, sum("costUsd")::float8 AS week
    FROM "AiCallLedger"
    WHERE "createdAt" >= ${new Date(now.getTime() - 7 * DAY_MS)} AND "createdAt" <= ${now} AND "month" = ANY(${months}) AND "orgId" IS NOT NULL AND "status" IN ('settled', 'failed_kept')
    GROUP BY 1
    ORDER BY 3 DESC
    LIMIT ${ORG_LIMIT}`
  return raw.map((r) => ({ orgId: r.orgId, dayUsd: n(r.day), weekUsd: n(r.week) }))
}

/** The figures and the warnings that hold now (before the dedupe). Shared by the hourly job and the admin page's panel. */
export async function loadAiSpendWatch(now = new Date()): Promise<AiSpendWatch> {
  const month = monthKey(now)
  const months = [...new Set([month, monthKey(new Date(now.getTime() - 8 * DAY_MS))])]
  const progress = monthProgress(now)
  const thresholdUsd = paceAlertUsdFromEnv()
  const systemCapUsd = systemCapFromEnv()

  const [featureCounters, systemCounter, ledger, orgs, runs] = await Promise.all([
    prisma.apiUsageCounter.findMany({ where: { service: { startsWith: featureCostService('') }, period: month }, take: 500, select: { count: true } }),
    prisma.apiUsageCounter.findUnique({ where: { service_period: { service: SYSTEM_COST_SERVICE, period: month } }, select: { count: true } }),
    ledgerRows(now, months).catch((e: unknown) => ({ error: e instanceof Error ? e.message : String(e) })),
    orgRows(now, months).catch(() => []),
    prisma.analyticsEvent.findMany({ where: { event: EXPENSIVE_RUN_EVENT, createdAt: { gte: new Date(now.getTime() - DAY_MS) } }, orderBy: { createdAt: 'desc' }, take: 100, select: { properties: true } }),
  ])
  const monthUsd = unitsToUsd(featureCounters.reduce((s, r) => s + r.count, 0))
  const systemUsd = unitsToUsd(systemCounter?.count ?? 0)
  const ledgerError = 'error' in ledger ? ledger.error : null
  const coverage = 'error' in ledger ? 0 : coverageDays(ledger.oldest, now)
  const stats = 'error' in ledger ? [] : featureStats(ledger.rows, coverage)

  // The daily rate: the ledger's last 7 days; without a ledger, the month so far over the days gone.
  const weekUsd = stats.reduce((s, f) => s + f.week.costUsd, 0)
  const rate = coverage >= 1 ? dailyRateUsd(weekUsd, coverage) : monthUsd / Math.max(1, progress.elapsedDays)
  const projectedUsd = monthUsd + rate * progress.daysLeft

  const alerts: SpendAlert[] = []
  const pace = paceRule({ month, monthUsd, dailyRateUsd: rate, daysLeft: progress.daysLeft, thresholdUsd })
  if (pace) alerts.push(pace)
  const mark = systemMarkRule({ month, systemUsd, capUsd: systemCapUsd, elapsedShare: progress.elapsedShare })
  if (mark) alerts.push(mark)
  alerts.push(...spikeRule(stats, coverage))
  alerts.push(
    ...expensiveRunRule(
      runs.map((r) => {
        const p = (r.properties ?? {}) as { job?: unknown; costUsd?: unknown; calls?: unknown }
        return { job: String(p.job ?? 'unknown'), costUsd: Number(p.costUsd) || 0, calls: Number(p.calls) || 0 }
      }),
    ),
  )

  // Pause risk: the system pool, and each organization that spent in the last week.
  const sys = stats.filter((s) => s.pool === 'system')
  const pools = [
    {
      name: 'The system pool',
      key: 'system',
      spentUsd: systemUsd,
      stopUsd: systemCapUsd,
      dayUsd: sys.reduce((s, f) => s + f.day.costUsd, 0),
      weekDailyUsd: dailyRateUsd(sys.reduce((s, f) => s + f.week.costUsd, 0), coverage),
    },
  ]
  if (orgs.length) {
    const [counters, names, policies] = await Promise.all([
      prisma.apiUsageCounter.findMany({ where: { service: ORG_COST_SERVICE, period: { in: orgs.map((o) => orgCostPeriod(o.orgId, month)) } }, select: { period: true, count: true } }),
      prisma.institution.findMany({ where: { id: { in: orgs.map((o) => o.orgId) } }, select: { id: true, name: true } }),
      Promise.all(orgs.map((o) => orgPolicy(o.orgId).catch(() => null))),
    ])
    const spent = new Map(counters.map((c) => [c.period.slice(c.period.indexOf(':') + 1), unitsToUsd(c.count)]))
    const nameOf = new Map(names.map((x) => [x.id, x.name]))
    orgs.forEach((o, i) => {
      const policy = policies[i]
      if (!policy) return
      pools.push({ name: `${nameOf.get(o.orgId) ?? o.orgId}'s pool`, key: `org:${o.orgId}`, spentUsd: spent.get(o.orgId) ?? 0, stopUsd: hardStopUsd(policy), dayUsd: o.dayUsd, weekDailyUsd: dailyRateUsd(o.weekUsd, coverage) })
    })
  }
  alerts.push(...pauseRiskRule(pools, progress.daysLeft))

  return { month, monthUsd, dailyRateUsd: rate, projectedUsd, thresholdUsd, systemUsd, systemCapUsd, elapsedShare: progress.elapsedShare, daysLeft: progress.daysLeft, coverageDays: coverage, stats, alerts, ledgerError }
}

export interface SentAlert {
  key: string
  reason: string
  feature: string | null
  amountUsd: number
  at: Date
}

/** Warnings sent in the last 32 days (enough for the once-a-month system marks), newest first. Tens of rows. */
export async function sentAiSpendAlerts(now = new Date(), take = 300): Promise<SentAlert[]> {
  const rows = await prisma.analyticsEvent.findMany({
    where: { event: ALERT_EVENT, createdAt: { gte: new Date(now.getTime() - 32 * DAY_MS) } },
    orderBy: { createdAt: 'desc' },
    take,
    select: { properties: true, createdAt: true },
  })
  return rows.map((r) => {
    const p = (r.properties ?? {}) as { key?: unknown; reason?: unknown; feature?: unknown; amountUsd?: unknown }
    return { key: String(p.key ?? p.reason ?? ''), reason: String(p.reason ?? ''), feature: p.feature == null ? null : String(p.feature), amountUsd: Number(p.amountUsd) || 0, at: r.createdAt }
  })
}

/** The thresholds, for the admin page. */
export const watchThresholds = () => ({
  paceUsd: paceAlertUsdFromEnv(),
  systemCapUsd: systemCapFromEnv(),
  systemMarks: [...SYSTEM_MARKS],
  spikeMultiple: SPIKE_MULTIPLE,
  spikeMinUsd: SPIKE_MIN_USD,
  expensiveRunUsd: EXPENSIVE_RUN_USD,
  pauseRiskDays: PAUSE_RISK_DAYS,
})

function emailHtml(subject: string, text: string): string {
  const blocks = text.split('\n\n').map((b) => {
    const [title, ...rest] = b.split('\n')
    const body = rest.map((l) => escapeHtml(l)).join('<br>')
    return `<p style="margin:0 0 14px;font-size:14px;line-height:1.5"><strong>${escapeHtml(title)}</strong>${body ? `<br>${body}` : ''}</p>`
  })
  return emailDocument({
    preheader: subject,
    label: 'AI spend',
    footer: `From the AI call ledger and the budget counters. Every figure is the cost the API reported, priced. ${AI_SPEND_PAGE}`,
    bodyHtml: `<p style="margin:0 0 14px;font-size:20px;font-weight:700;line-height:1.3">${escapeHtml(subject.replace(/^AI spend warning: /, ''))}</p>${blocks.join('')}
      <p style="margin:0 0 14px;font-size:14px"><a href="${AI_SPEND_PAGE}" style="color:#1d4ed8">Open AI spend</a></p>`,
  })
}

export async function runAiSpendWatch(now = new Date()): Promise<{ alerts: number; sent: number; reasons: string[]; projectedUsd: number; ledgerError: string | null }> {
  const w = await loadAiSpendWatch(now)
  const projectedUsd = Math.round(w.projectedUsd * 100) / 100
  if (w.alerts.length === 0) return { alerts: 0, sent: 0, reasons: [], projectedUsd, ledgerError: w.ledgerError }
  const fresh = unsentAlerts(w.alerts, await sentAiSpendAlerts(now), now)
  if (fresh.length === 0 || !process.env.RESEND_API_KEY) return { alerts: w.alerts.length, sent: 0, reasons: [], projectedUsd, ledgerError: w.ledgerError }

  const { subject, text } = alertEmailText({ alerts: fresh, stats: w.stats, monthUsd: w.monthUsd, projectedUsd: w.projectedUsd, thresholdUsd: w.thresholdUsd })
  const { error } = await createResend(process.env.RESEND_API_KEY, 'admin').emails.send({ from: `NextChapter Support <${SUPPORT}>`, to: ADMIN_TO, subject, html: emailHtml(subject, text), text })
  if (error) {
    console.error('AI spend watch email failed:', error)
    return { alerts: w.alerts.length, sent: 0, reasons: [], projectedUsd, ledgerError: w.ledgerError }
  }
  // One event per warning: the PostHog event, and its Postgres copy is the dedupe record.
  for (const a of fresh) captureServerEvent('system', ALERT_EVENT, { reason: a.reason, feature: a.feature, amountUsd: a.amountUsd, key: a.key, month: w.month })
  return { alerts: w.alerts.length, sent: fresh.length, reasons: fresh.map((a) => a.key), projectedUsd, ledgerError: w.ledgerError }
}
