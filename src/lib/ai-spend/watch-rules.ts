// The rules behind the AI spend early warning (owner, 2026-12-21: "early warning detection for me that we are running up
// bill, so we can change code if needed"). Pure, so each rule is tested on its own; the reads and the email live in watch.ts,
// run hourly as the `ai-spend-watch` job.
//
//   1. Pace: this month's total model cost (every pool) projects past AI_PACE_ALERT_USD (default $1,500) at the current daily
//      rate; and the system pool (crons, batch and admin jobs, capped at $1,000) passes 50% or 80% of its cap before the
//      month is that far along.
//   2. Spike: one feature or job spends more in the last 24 hours than 3x its trailing 7-day daily average and more than $5.
//      Spikes point at a code bug: a loop, a retry storm, a prompt that grew, or a model upgrade.
//   3. Expensive single run: one cron or job run costs over $25 (src/lib/cron/run.ts records it).
//   4. Pause risk: the system pool, or an organization's pool, is within 2 days of its hard stop at the current pace.

const positiveNumber = (v: string | undefined, fallback: number): number => {
  const n = Number.parseFloat(v ?? '')
  return Number.isFinite(n) && n > 0 ? n : fallback
}

export const DEFAULT_PACE_ALERT_USD = 1_500
/** The monthly figure the projection is judged against. Set AI_PACE_ALERT_USD to change it. */
export const paceAlertUsdFromEnv = (env: Record<string, string | undefined> = process.env): number => positiveNumber(env.AI_PACE_ALERT_USD, DEFAULT_PACE_ALERT_USD)
/** Shares of the system pool's cap that warn when passed before the month is that far along. */
export const SYSTEM_MARKS = [0.5, 0.8] as const
export const SPIKE_MULTIPLE = 3
export const SPIKE_MIN_USD = 5
export const EXPENSIVE_RUN_USD = 25
export const PAUSE_RISK_DAYS = 2
export const EXPENSIVE_RUN_EVENT = 'ai_expensive_run'
export const ALERT_EVENT = 'ai_spend_alert_sent'
export const AI_SPEND_PAGE = 'https://launchyournextchapter.com/support/admin/ai-spend'

const DAY_MS = 24 * 3600_000

// ── Month progress ───────────────────────────────────────────────────────────

/** How far through the calendar month (New York time, the budgets' boundary) now is. */
export function monthProgress(now = new Date()): { month: string; daysInMonth: number; elapsedDays: number; daysLeft: number; elapsedShare: number } {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' })
      .formatToParts(now)
      .map((p) => [p.type, p.value]),
  )
  const y = Number(parts.year)
  const m = Number(parts.month)
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate()
  const elapsedDays = Number(parts.day) - 1 + (Number(parts.hour) + Number(parts.minute) / 60) / 24
  return { month: `${y}-${String(m).padStart(2, '0')}`, daysInMonth, elapsedDays, daysLeft: Math.max(0, daysInMonth - elapsedDays), elapsedShare: elapsedDays / daysInMonth }
}

// ── Per-feature figures from the ledger aggregate ────────────────────────────

/** One row of the ledger aggregate: a feature's calls and cost on one model on one day. day 0 is the last 24 hours, 1 the 24 before, up to 7. */
export interface LedgerDayRow {
  pool: string
  feature: string
  model: string
  day: number
  calls: number
  costUsd: number
}

export interface ModelShare {
  model: string
  calls: number
  costUsd: number
}

export interface FeatureStat {
  feature: string
  pool: string
  /** The last 24 hours. */
  day: { calls: number; costUsd: number; models: ModelShare[] }
  /** The last 7 days (days 0-6). */
  week: { calls: number; costUsd: number; models: ModelShare[] }
  /** The 7 days before the last 24 hours (days 1-7), per day: the baseline a spike is judged against. */
  trailing: { callsPerDay: number; usdPerDay: number; costPerCall: number | null; models: ModelShare[] }
}

const byCost = (a: ModelShare, b: ModelShare) => b.costUsd - a.costUsd

function addModel(list: ModelShare[], r: LedgerDayRow): void {
  const m = list.find((x) => x.model === r.model)
  if (m) {
    m.calls += r.calls
    m.costUsd += r.costUsd
  } else list.push({ model: r.model, calls: r.calls, costUsd: r.costUsd })
}

/**
 * Days of history the ledger holds in the window (it started 2026-12-21), counted from its oldest row, at most 8. The trailing
 * baseline is divided by the days it covers, so a feature is not called a spike against days with no ledger at all.
 */
export function coverageDays(oldestRowAt: Date | null, now = new Date()): number {
  if (!oldestRowAt) return 0
  return Math.min(8, Math.max(0, (now.getTime() - oldestRowAt.getTime()) / DAY_MS))
}

/** The trailing days (days 1-7) the ledger fully covers: coverage less the last day, at most 7. */
export const trailingDays = (coverage: number): number => Math.max(0, Math.min(7, Math.floor(coverage - 1)))

export function featureStats(rows: LedgerDayRow[], coverage: number): FeatureStat[] {
  const tDays = trailingDays(coverage)
  const map = new Map<string, FeatureStat & { trailingCalls: number; trailingUsd: number }>()
  for (const r of rows) {
    let s = map.get(r.feature)
    if (!s) {
      s = { feature: r.feature, pool: r.pool, day: { calls: 0, costUsd: 0, models: [] }, week: { calls: 0, costUsd: 0, models: [] }, trailing: { callsPerDay: 0, usdPerDay: 0, costPerCall: null, models: [] }, trailingCalls: 0, trailingUsd: 0 }
      map.set(r.feature, s)
    }
    if (r.day === 0) {
      s.day.calls += r.calls
      s.day.costUsd += r.costUsd
      addModel(s.day.models, r)
    }
    if (r.day >= 0 && r.day <= 6) {
      s.week.calls += r.calls
      s.week.costUsd += r.costUsd
      addModel(s.week.models, r)
    }
    if (r.day >= 1 && r.day <= tDays) {
      s.trailingCalls += r.calls
      s.trailingUsd += r.costUsd
      addModel(s.trailing.models, r)
    }
  }
  return [...map.values()].map(({ trailingCalls, trailingUsd, ...s }) => {
    s.day.models.sort(byCost)
    s.week.models.sort(byCost)
    s.trailing.models.sort(byCost)
    s.trailing = {
      ...s.trailing,
      callsPerDay: tDays ? trailingCalls / tDays : 0,
      usdPerDay: tDays ? trailingUsd / tDays : 0,
      costPerCall: trailingCalls ? trailingUsd / trailingCalls : null,
    }
    return s
  })
}

// ── The rules ────────────────────────────────────────────────────────────────

export type AlertReason = 'pace' | 'system_50' | 'system_80' | 'spike' | 'expensive_run' | 'pause_risk'

export interface SpendAlert {
  reason: AlertReason
  /** The feature, job or pool it is about; null for the month as a whole. */
  feature: string | null
  amountUsd: number
  /** One sentence: what crossed, and the figures. */
  line: string
  /** Dedupe key: at most one email for each key a day (the system marks once a month). */
  key: string
}

const usd = (n: number) => `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const pct = (n: number) => `${Math.round(n * 100)}%`

/** The daily rate a projection uses: the last 7 days' average over the days the ledger covers (at least one). */
export function dailyRateUsd(weekUsd: number, coverage: number): number {
  return weekUsd / Math.max(1, Math.min(7, coverage))
}

/** Rule 1a: this month's total, plus the daily rate for the days left, against the alert line. */
export function paceRule(i: { month: string; monthUsd: number; dailyRateUsd: number; daysLeft: number; thresholdUsd: number }): SpendAlert | null {
  const projected = i.monthUsd + i.dailyRateUsd * i.daysLeft
  if (projected <= i.thresholdUsd) return null
  return {
    reason: 'pace',
    feature: null,
    amountUsd: Math.round(projected * 100) / 100,
    line: `AI spend is on pace for ${usd(projected)} this month, past the ${usd(i.thresholdUsd)} warning line: ${usd(i.monthUsd)} so far, about ${usd(i.dailyRateUsd)} a day, ${Math.ceil(i.daysLeft)} days left.`,
    key: 'pace',
  }
}

/** Rule 1b: the system pool past 50% or 80% of its cap before the month is that far along. Only the highest mark passed. */
export function systemMarkRule(i: { month: string; systemUsd: number; capUsd: number; elapsedShare: number }): SpendAlert | null {
  const share = i.capUsd > 0 ? i.systemUsd / i.capUsd : 0
  const mark = [...SYSTEM_MARKS].reverse().find((m) => share >= m && i.elapsedShare < m)
  if (!mark) return null
  const reason: AlertReason = mark === 0.8 ? 'system_80' : 'system_50'
  return {
    reason,
    feature: 'system pool',
    amountUsd: Math.round(i.systemUsd * 100) / 100,
    line: `The system pool (crons, batch and admin jobs) has used ${usd(i.systemUsd)}, ${pct(share)} of its ${usd(i.capUsd)} cap, with ${pct(i.elapsedShare)} of the month gone. At the cap those jobs' AI stops for the rest of the month.`,
    key: `${reason}:${i.month}`,
  }
}

/** Rule 2: features whose last 24 hours cost more than SPIKE_MULTIPLE x their trailing daily average and more than SPIKE_MIN_USD. Needs a full trailing day. */
export function spikeRule(stats: FeatureStat[], coverage: number): SpendAlert[] {
  if (trailingDays(coverage) < 1) return []
  return stats
    .filter((s) => s.day.costUsd > SPIKE_MIN_USD && s.day.costUsd > SPIKE_MULTIPLE * s.trailing.usdPerDay)
    .sort((a, b) => b.day.costUsd - a.day.costUsd)
    .map((s) => ({
      reason: 'spike' as const,
      feature: s.feature,
      amountUsd: Math.round(s.day.costUsd * 100) / 100,
      line:
        s.trailing.usdPerDay > 0
          ? `${s.feature} spent ${usd(s.day.costUsd)} in the last 24 hours, ${(s.day.costUsd / s.trailing.usdPerDay).toFixed(1)}x its usual ${usd(s.trailing.usdPerDay)} a day.`
          : `${s.feature} spent ${usd(s.day.costUsd)} in the last 24 hours and nothing in the days before.`,
      key: `spike:${s.feature}`,
    }))
}

/** Rule 3: one run over EXPENSIVE_RUN_USD (the events src/lib/cron/run.ts records). The dearest run per job. */
export function expensiveRunRule(runs: { job: string; costUsd: number; calls: number }[]): SpendAlert[] {
  const worst = new Map<string, { job: string; costUsd: number; calls: number }>()
  for (const r of runs) if (r.costUsd > EXPENSIVE_RUN_USD && (worst.get(r.job)?.costUsd ?? 0) < r.costUsd) worst.set(r.job, r)
  return [...worst.values()]
    .sort((a, b) => b.costUsd - a.costUsd)
    .map((r) => ({
      reason: 'expensive_run' as const,
      feature: `cron:${r.job}`,
      amountUsd: Math.round(r.costUsd * 100) / 100,
      line: `One run of ${r.job} cost ${usd(r.costUsd)} (${r.calls.toLocaleString('en-US')} model calls), over the ${usd(EXPENSIVE_RUN_USD)} line for a single run.`,
      key: `expensive_run:${r.job}`,
    }))
}

/** Days until spend reaches the stop at this daily rate; 0 when already there, Infinity with no spend. */
export function daysToStop(spentUsd: number, stopUsd: number, dailyUsd: number): number {
  if (spentUsd >= stopUsd) return 0
  if (dailyUsd <= 0) return Infinity
  return (stopUsd - spentUsd) / dailyUsd
}

/**
 * Rule 4: a pool within PAUSE_RISK_DAYS of its hard stop. The rate is the higher of the last 24 hours and the 7-day average, so a
 * fast day counts at once. A pool whose stop falls after the month turns (the counter resets) is not at risk.
 */
export function pauseRiskRule(pools: { name: string; key: string; spentUsd: number; stopUsd: number; dayUsd: number; weekDailyUsd: number }[], daysLeft: number): SpendAlert[] {
  const out: SpendAlert[] = []
  for (const p of pools) {
    const rate = Math.max(p.dayUsd, p.weekDailyUsd)
    const days = daysToStop(p.spentUsd, p.stopUsd, rate)
    if (days > PAUSE_RISK_DAYS || days >= daysLeft) continue
    out.push({
      reason: 'pause_risk',
      feature: p.name,
      amountUsd: Math.round(p.spentUsd * 100) / 100,
      line:
        days === 0
          ? `${p.name} has reached its hard stop (${usd(p.stopUsd)}): its AI calls are paused until the month turns.`
          : `${p.name} is about ${days < 1 ? `${Math.max(1, Math.round(days * 24))} hours` : `${days.toFixed(1)} days`} from its hard stop: ${usd(p.spentUsd)} of ${usd(p.stopUsd)}, about ${usd(rate)} a day.`,
      key: `pause_risk:${p.key}`,
    })
  }
  return out
}

// ── Dedupe ───────────────────────────────────────────────────────────────────

/** The alerts not already sent: a key sent in the last 24 hours is held (the system marks carry the month in their key, so they go once a month). */
export function unsentAlerts(alerts: SpendAlert[], sent: { key: string; at: Date }[], now = new Date()): SpendAlert[] {
  const held = new Set(sent.filter((s) => s.key.startsWith('system_') || now.getTime() - s.at.getTime() < DAY_MS).map((s) => s.key))
  const seen = new Set<string>()
  return alerts.filter((a) => {
    if (held.has(a.key) || seen.has(a.key)) return false
    seen.add(a.key)
    return true
  })
}

// ── What changed ─────────────────────────────────────────────────────────────

const ratio = (a: number, b: number) => (b > 0 ? a / b : null)
const times = (r: number) => `${r.toFixed(1)}x`

/**
 * What changed against last week for one feature, in words that point at the code: more calls (a loop, a retry storm, a new
 * caller) or a dearer call (a prompt that grew, or a pricier model). Null when there is no week to compare with.
 */
export function whatChanged(s: FeatureStat): string | null {
  if (s.trailing.usdPerDay === 0 && s.trailing.callsPerDay === 0) return s.day.calls > 0 ? 'New: no calls in the week before.' : null
  const parts: string[] = []
  const calls = ratio(s.day.calls, s.trailing.callsPerDay)
  if (calls !== null && calls >= 1.5) parts.push(`calls up ${times(calls)} (${s.day.calls.toLocaleString('en-US')} vs ${Math.round(s.trailing.callsPerDay).toLocaleString('en-US')} a day): a loop, retries or a new caller`)
  else if (calls !== null && calls <= 0.67) parts.push(`calls down to ${times(calls)} of a usual day`)
  const perCall = s.day.calls ? s.day.costUsd / s.day.calls : null
  const cpc = perCall !== null && s.trailing.costPerCall ? perCall / s.trailing.costPerCall : null
  if (cpc !== null && cpc >= 1.3) parts.push(`cost per call up ${times(cpc)} (${usd4(perCall!)} vs ${usd4(s.trailing.costPerCall!)}): bigger prompts or a pricier model`)
  const topNow = s.day.models[0]?.model
  const topBefore = s.trailing.models[0]?.model
  const mainChanged = !!topNow && !!topBefore && topNow !== topBefore
  if (mainChanged) parts.push(`main model changed from ${topBefore} to ${topNow}`)
  const newModels = s.day.models.filter((m) => !s.trailing.models.some((t) => t.model === m.model) && !(mainChanged && m.model === topNow)).map((m) => m.model)
  if (newModels.length) parts.push(`new model: ${newModels.join(', ')}`)
  if (parts.length === 0) return 'About the same as a usual day.'
  const text = parts.join('; ')
  return text.charAt(0).toUpperCase() + text.slice(1) + '.'
}

const usd4 = (n: number) => `$${n.toLocaleString('en-US', { minimumFractionDigits: n < 1 ? 4 : 2, maximumFractionDigits: n < 1 ? 4 : 2 })}`

/** The model mix as "claude-sonnet-5 82%, claude-haiku-5-5 18%" by cost (by calls when nothing cost anything). */
export function modelMix(models: ModelShare[]): string {
  const total = models.reduce((n, m) => n + m.costUsd, 0)
  const calls = models.reduce((n, m) => n + m.calls, 0)
  return models
    .slice(0, 3)
    .map((m) => `${m.model} ${pct(total > 0 ? m.costUsd / total : calls ? m.calls / calls : 0)}`)
    .join(', ')
}

// ── The email ────────────────────────────────────────────────────────────────

export interface FeatureLine {
  feature: string
  calls: number
  costUsd: number
  perCallUsd: number | null
  mix: string
}

export const topFeatures = (stats: FeatureStat[], window: 'day' | 'week', n = 5): FeatureLine[] =>
  stats
    .filter((s) => s[window].calls > 0 || s[window].costUsd > 0)
    .sort((a, b) => b[window].costUsd - a[window].costUsd)
    .slice(0, n)
    .map((s) => ({ feature: s.feature, calls: s[window].calls, costUsd: s[window].costUsd, perCallUsd: s[window].calls ? s[window].costUsd / s[window].calls : null, mix: modelMix(s[window].models) }))

/** The plain-text email: the reasons, the top five features for each window, what changed for each, and the link. */
export function alertEmailText(i: { alerts: SpendAlert[]; stats: FeatureStat[]; monthUsd: number; projectedUsd: number; thresholdUsd: number }): { subject: string; text: string } {
  const first = i.alerts[0]
  const subject =
    first.reason === 'spike'
      ? `AI spend warning: ${first.feature} spiked to ${usd(first.amountUsd)} in a day`
      : first.reason === 'expensive_run'
        ? `AI spend warning: one ${first.feature?.replace(/^cron:/, '')} run cost ${usd(first.amountUsd)}`
        : first.reason === 'pause_risk'
          ? `AI spend warning: ${first.feature} is close to its hard stop`
          : first.reason === 'pace'
            ? `AI spend warning: on pace for ${usd(first.amountUsd)} this month`
            : `AI spend warning: system pool at ${usd(first.amountUsd)}`
  const section = (title: string, lines: FeatureLine[]) =>
    `${title}\n` +
    (lines.length
      ? lines.map((l, n) => `${n + 1}. ${l.feature}: ${usd(l.costUsd)}, ${l.calls.toLocaleString('en-US')} calls, ${l.perCallUsd === null ? 'n/a' : usd4(l.perCallUsd)} a call; ${l.mix || 'no model'}`).join('\n')
      : 'No AI calls.')
  const changed = topFeatures(i.stats, 'day')
    .map((l) => {
      const s = i.stats.find((x) => x.feature === l.feature)!
      const c = whatChanged(s)
      return c ? `- ${l.feature}: ${c}` : null
    })
    .filter(Boolean)
    .join('\n')
  const text = [
    i.alerts.length === 1 ? 'Why you are getting this:' : `Why you are getting this (${i.alerts.length} warnings):`,
    ...i.alerts.map((a) => `- ${a.line}`),
    '',
    `This month so far: ${usd(i.monthUsd)}; on pace for ${usd(i.projectedUsd)} (warning line ${usd(i.thresholdUsd)}).`,
    '',
    section('Top features and jobs, last 24 hours', topFeatures(i.stats, 'day')),
    '',
    section('Top features and jobs, last 7 days', topFeatures(i.stats, 'week')),
    '',
    'What changed against last week (last 24 hours vs a usual day in the 7 before):',
    changed || 'No calls in the last 24 hours.',
    '',
    `Details: ${AI_SPEND_PAGE}`,
  ].join('\n')
  return { subject, text }
}
