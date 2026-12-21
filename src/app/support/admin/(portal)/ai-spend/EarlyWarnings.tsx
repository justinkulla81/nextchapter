import { loadAiSpendWatch, sentAiSpendAlerts, watchThresholds } from '@/lib/ai-spend/watch'

const usd = (n: number) => `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const pct = (n: number) => `${Math.round(n * 100)}%`
const REASON: Record<string, string> = {
  pace: 'On pace past the line',
  system_50: 'System pool past 50% early',
  system_80: 'System pool past 80% early',
  spike: 'Spike',
  expensive_run: 'Expensive run',
  pause_risk: 'Close to a hard stop',
}

// The early-warning panel on https://launchyournextchapter.com/support/admin/ai-spend: the month's pace against the warning line,
// the thresholds the hourly ai-spend-watch job uses (src/lib/ai-spend/watch-rules.ts), and the last warnings it emailed.
// Reads: the same bounded aggregates as the job (a few hundred grouped rows) and the last 10 sent warnings.
export async function EarlyWarnings() {
  let data: [Awaited<ReturnType<typeof loadAiSpendWatch>>, Awaited<ReturnType<typeof sentAiSpendAlerts>>]
  try {
    data = await Promise.all([loadAiSpendWatch(), sentAiSpendAlerts(new Date(), 10)])
  } catch (error) {
    console.error('AI spend early warnings unreadable:', error)
    return (
      <section className="space-y-2">
        <h2 className="text-lg font-semibold">Early warnings</h2>
        <p className="text-sm text-muted-foreground">The pace could not be read just now. Reload the page in a minute; the hourly check still runs.</p>
      </section>
    )
  }
  const [w, sent] = data
  const t = watchThresholds()
  const over = w.projectedUsd > w.thresholdUsd
  return (
    <section className="space-y-3">
      <h2 className="text-lg font-semibold">Early warnings</h2>
      <p className="text-sm">
        On pace for <strong className={over ? 'text-destructive' : undefined}>{usd(w.projectedUsd)}</strong> this month against the {usd(w.thresholdUsd)} warning line: {usd(w.monthUsd)} so far, about {usd(w.dailyRateUsd)} a day, {Math.ceil(w.daysLeft)} days left.
        {' '}System pool {usd(w.systemUsd)} of {usd(w.systemCapUsd)} ({pct(w.systemCapUsd ? w.systemUsd / w.systemCapUsd : 0)}) with {pct(w.elapsedShare)} of the month gone.
      </p>
      {w.ledgerError ? <p className="text-sm text-muted-foreground">The call ledger could not be read, so spikes and pool pace are not checked; the pace uses the month so far.</p> : w.coverageDays < 2 ? <p className="text-sm text-muted-foreground">The call ledger has under two days of history, so spikes are judged once it has a full day to compare with.</p> : null}
      {w.alerts.length > 0 ? (
        <ul className="list-disc space-y-1 pl-5 text-sm">{w.alerts.map((a) => <li key={a.key}>{a.line}</li>)}</ul>
      ) : <p className="text-sm text-muted-foreground">Nothing over a line right now.</p>}
      <p className="text-sm text-muted-foreground">
        Checked hourly; you are emailed at most once a day per warning. Lines: projected month over {usd(t.paceUsd)} (AI_PACE_ALERT_USD); system pool past {t.systemMarks.map(pct).join(' or ')} of its {usd(t.systemCapUsd)} cap before the month is that far along; a feature or job over {t.spikeMultiple}x its usual day and over {usd(t.spikeMinUsd)}; one run over {usd(t.expensiveRunUsd)}; a pool within {t.pauseRiskDays} days of its hard stop.
      </p>
      <div>
        <h3 className="text-sm font-medium">Last warnings sent</h3>
        {sent.length === 0 ? <p className="text-sm text-muted-foreground">None yet.</p> : (
          <ul className="mt-1 space-y-1 text-sm">
            {sent.map((s, i) => (
              <li key={`${s.key}-${i}`}>
                <span className="text-muted-foreground">{s.at.toLocaleString('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</span>{' '}
                {REASON[s.reason] ?? s.reason}{s.feature ? `: ${s.feature}` : ''}, {usd(s.amountUsd)}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  )
}
