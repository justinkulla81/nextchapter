import { describe, expect, it } from 'vitest'
import {
  alertEmailText,
  coverageDays,
  dailyRateUsd,
  daysToStop,
  expensiveRunRule,
  featureStats,
  monthProgress,
  paceAlertUsdFromEnv,
  paceRule,
  pauseRiskRule,
  spikeRule,
  systemMarkRule,
  unsentAlerts,
  whatChanged,
  type LedgerDayRow,
} from '@/lib/ai-spend/watch-rules'
import { addRunCost, currentAiRun, withAiRun } from '@/lib/ai-spend/run-cost'

const row = (feature: string, day: number, calls: number, costUsd: number, model = 'claude-sonnet-5', pool = 'system'): LedgerDayRow => ({ pool, feature, model, day, calls, costUsd })
/** A week of steady days (days 1-7) for a feature: calls and dollars a day. */
const steadyWeek = (feature: string, calls: number, usd: number, model?: string) => [1, 2, 3, 4, 5, 6, 7].map((d) => row(feature, d, calls, usd, model))

describe('month progress', () => {
  it('counts the month in New York time', () => {
    const p = monthProgress(new Date('2026-12-16T05:00:00Z')) // midnight Dec 16 in New York
    expect(p.month).toBe('2026-12')
    expect(p.daysInMonth).toBe(31)
    expect(p.elapsedDays).toBeCloseTo(15, 5)
    expect(p.daysLeft).toBeCloseTo(16, 5)
  })
  it('is still the last month just before midnight in New York', () => {
    expect(monthProgress(new Date('2027-01-01T04:30:00Z')).month).toBe('2026-12')
  })
})

describe('rule 1: pace', () => {
  it('reads the threshold from the environment, $1,500 by default', () => {
    expect(paceAlertUsdFromEnv({})).toBe(1500)
    expect(paceAlertUsdFromEnv({ AI_PACE_ALERT_USD: '2000' })).toBe(2000)
    expect(paceAlertUsdFromEnv({ AI_PACE_ALERT_USD: 'nope' })).toBe(1500)
  })
  it('warns when the month so far plus the daily rate for the days left passes the line', () => {
    expect(paceRule({ month: '2026-12', monthUsd: 500, dailyRateUsd: 40, daysLeft: 20, thresholdUsd: 1500 })).toBeNull() // 1,300
    const a = paceRule({ month: '2026-12', monthUsd: 500, dailyRateUsd: 60, daysLeft: 20, thresholdUsd: 1500 }) // 1,700
    expect(a?.reason).toBe('pace')
    expect(a?.amountUsd).toBe(1700)
    expect(a?.line).toContain('$1,700.00')
  })
  it('divides the week by the days the ledger covers', () => {
    expect(dailyRateUsd(70, 7)).toBe(10)
    expect(dailyRateUsd(70, 3.5)).toBe(20)
    expect(dailyRateUsd(5, 0.2)).toBe(5) // under a day counts as a day
  })
})

describe('rule 1: system pool marks', () => {
  it('warns at 50% of the cap before half the month is gone', () => {
    expect(systemMarkRule({ month: '2026-12', systemUsd: 520, capUsd: 1000, elapsedShare: 0.4 })?.reason).toBe('system_50')
    expect(systemMarkRule({ month: '2026-12', systemUsd: 520, capUsd: 1000, elapsedShare: 0.6 })).toBeNull()
  })
  it('names the highest mark passed early, and keys it by month', () => {
    const a = systemMarkRule({ month: '2026-12', systemUsd: 850, capUsd: 1000, elapsedShare: 0.7 })
    expect(a?.reason).toBe('system_80')
    expect(a?.key).toBe('system_80:2026-12')
    expect(systemMarkRule({ month: '2026-12', systemUsd: 850, capUsd: 1000, elapsedShare: 0.9 })).toBeNull()
    expect(systemMarkRule({ month: '2026-12', systemUsd: 850, capUsd: 1000, elapsedShare: 0.45 })?.reason).toBe('system_80')
  })
})

describe('rule 2: spike', () => {
  it('flags a feature over 3x its usual day and over $5', () => {
    const stats = featureStats([...steadyWeek('cron:layoff-news', 100, 2), row('cron:layoff-news', 0, 400, 8)], 8)
    const [a] = spikeRule(stats, 8)
    expect(a.feature).toBe('cron:layoff-news')
    expect(a.amountUsd).toBe(8)
    expect(a.line).toContain('4.0x')
  })
  it('ignores a 3x day under $5, and a dear day that is usual', () => {
    expect(spikeRule(featureStats([...steadyWeek('cheap', 10, 1), row('cheap', 0, 40, 4)], 8), 8)).toEqual([])
    expect(spikeRule(featureStats([...steadyWeek('busy', 1000, 20), row('busy', 0, 1100, 25)], 8), 8)).toEqual([])
  })
  it('flags a new feature over $5, but only once the ledger has a full day to compare with', () => {
    const rows = [row('new-thing', 0, 50, 9)]
    expect(spikeRule(featureStats(rows, 3), 3)).toHaveLength(1)
    expect(spikeRule(featureStats(rows, 1.5), 1.5)).toEqual([])
  })
  it('judges against the days the ledger covers, not seven empty ones', () => {
    // Two trailing days at $3: the usual day is $3, not $6 / 7.
    const stats = featureStats([row('f', 1, 10, 3), row('f', 2, 10, 3), row('f', 0, 10, 8)], 3.2)
    expect(stats[0].trailing.usdPerDay).toBeCloseTo(3)
    expect(spikeRule(stats, 3.2)).toEqual([]) // 8 < 9
  })
  it('counts the coverage from the oldest ledger row', () => {
    const now = new Date('2026-12-21T12:00:00Z')
    expect(coverageDays(null, now)).toBe(0)
    expect(coverageDays(new Date('2026-12-19T12:00:00Z'), now)).toBe(2)
    expect(coverageDays(new Date('2026-11-01T00:00:00Z'), now)).toBe(8)
  })
})

describe('rule 3: expensive run', () => {
  it('flags a run over $25, the dearest per job', () => {
    const alerts = expensiveRunRule([
      { job: 'news-discovery', costUsd: 30, calls: 900 },
      { job: 'news-discovery', costUsd: 41.5, calls: 1200 },
      { job: 'content-drafts', costUsd: 24.99, calls: 30 },
    ])
    expect(alerts).toHaveLength(1)
    expect(alerts[0].amountUsd).toBe(41.5)
    expect(alerts[0].key).toBe('expensive_run:news-discovery')
  })
})

describe('rule 4: pause risk', () => {
  it('measures days to the stop', () => {
    expect(daysToStop(900, 1000, 50)).toBe(2)
    expect(daysToStop(1000, 1000, 50)).toBe(0)
    expect(daysToStop(100, 1000, 0)).toBe(Infinity)
  })
  it('warns within 2 days of a hard stop, using the faster of the last day and the week', () => {
    const pool = { name: 'The system pool', key: 'system', spentUsd: 900, stopUsd: 1000, dayUsd: 60, weekDailyUsd: 20 }
    expect(pauseRiskRule([pool], 10)).toHaveLength(1) // 100 / 60 = 1.7 days
    expect(pauseRiskRule([{ ...pool, dayUsd: 30 }], 10)).toEqual([]) // 3.3 days
  })
  it('does not warn when the month turns before the stop is reached', () => {
    const pool = { name: 'Acme pool', key: 'org:a', spentUsd: 400, stopUsd: 450, dayUsd: 30, weekDailyUsd: 30 }
    expect(pauseRiskRule([pool], 1)).toEqual([])
    expect(pauseRiskRule([pool], 5)[0].key).toBe('pause_risk:org:a')
  })
  it('says so when a pool is already paused', () => {
    expect(pauseRiskRule([{ name: 'Acme pool', key: 'org:a', spentUsd: 460, stopUsd: 450, dayUsd: 0, weekDailyUsd: 0 }], 5)[0].line).toContain('paused')
  })
})

describe('dedupe', () => {
  const now = new Date('2026-12-21T12:00:00Z')
  const alert = (key: string) => ({ reason: 'spike' as const, feature: key, amountUsd: 10, line: key, key })
  it('holds a warning sent in the last 24 hours and lets it go again after', () => {
    const sent = [{ key: 'spike:a', at: new Date('2026-12-21T01:00:00Z') }, { key: 'spike:b', at: new Date('2026-12-20T11:00:00Z') }]
    expect(unsentAlerts([alert('spike:a'), alert('spike:b'), alert('spike:c')], sent, now).map((a) => a.key)).toEqual(['spike:b', 'spike:c'])
  })
  it('holds a system mark for the rest of the month', () => {
    const sent = [{ key: 'system_50:2026-12', at: new Date('2026-12-05T00:00:00Z') }]
    expect(unsentAlerts([alert('system_50:2026-12'), alert('system_50:2027-01')], sent, now).map((a) => a.key)).toEqual(['system_50:2027-01'])
  })
  it('sends each key once per run', () => {
    expect(unsentAlerts([alert('pace'), alert('pace')], [], now)).toHaveLength(1)
  })
})

describe('what changed', () => {
  it('points at more calls', () => {
    const [s] = featureStats([...steadyWeek('f', 100, 1), row('f', 0, 500, 5)], 8)
    expect(whatChanged(s)).toMatch(/Calls up 5\.0x.*a loop, retries or a new caller/)
  })
  it('points at a dearer call and a model change', () => {
    const [s] = featureStats([...steadyWeek('f', 100, 1, 'claude-haiku-5-5'), row('f', 0, 100, 6, 'claude-opus-5-5')], 8)
    const c = whatChanged(s)!
    expect(c).toMatch(/Cost per call up 6\.0x.*bigger prompts or a pricier model/)
    expect(c).toContain('main model changed from claude-haiku-5-5 to claude-opus-5-5')
  })
  it('calls a feature with no week before new', () => {
    const [s] = featureStats([row('f', 0, 5, 1)], 8)
    expect(whatChanged(s)).toBe('New: no calls in the week before.')
  })
})

describe('the email', () => {
  it('gives the reason, the top features for both windows with calls, cost per call and model mix, what changed, and the link', () => {
    const stats = featureStats(
      [...steadyWeek('cron:news-discovery', 200, 2), row('cron:news-discovery', 0, 900, 9), row('cron:news-discovery', 0, 100, 3, 'claude-opus-5-5'), ...steadyWeek('job_fit', 50, 1, 'claude-haiku-5-5'), row('job_fit', 0, 50, 1, 'claude-haiku-5-5')],
      8,
    )
    const alerts = spikeRule(stats, 8)
    const { subject, text } = alertEmailText({ alerts, stats, monthUsd: 640, projectedUsd: 1100, thresholdUsd: 1500 })
    expect(subject).toBe('AI spend warning: cron:news-discovery spiked to $12.00 in a day')
    expect(text).toContain('Why you are getting this:')
    expect(text).toContain('Top features and jobs, last 24 hours\n1. cron:news-discovery: $12.00, 1,000 calls, $0.0120 a call; claude-sonnet-5 75%, claude-opus-5-5 25%')
    expect(text).toContain('Top features and jobs, last 7 days')
    expect(text).toMatch(/- cron:news-discovery: Calls up 5\.0x/)
    expect(text).toContain('https://launchyournextchapter.com/support/admin/ai-spend')
  })
})

describe('run cost', () => {
  it('adds every settled call inside a run to that run only', async () => {
    addRunCost(5) // outside a run: ignored
    const run = await withAiRun('news-discovery', async (r) => {
      addRunCost(10)
      await Promise.resolve()
      await Promise.all([Promise.resolve().then(() => addRunCost(2.5)), withAiRun('other', async () => addRunCost(100))])
      expect(currentAiRun()?.job).toBe('news-discovery')
      return r
    })
    expect(run.costUsd).toBe(12.5)
    expect(run.calls).toBe(2)
    expect(currentAiRun()).toBeUndefined()
  })
})
