'use client'

import { useState } from 'react'
import { usePostHog } from '@/lib/posthog/client'
import { cn } from '@/lib/utils'
import { monthLabel, type HiringHistory, type HiringSeries } from '@/lib/regions/hiring-history'
import { CountyChoropleth } from './CountyChoropleth'
import { HiringTrendChart } from './HiringTrendChart'

// Talent Hub › Hiring trends: the region's saved monthly history. The region line first, then the top employers or role families
// (one choice, two buttons), then the county map. Every chart has its table, so no figure is only a color or a line.

type View = 'employers' | 'families'
const VIEWS: { key: View; label: string }[] = [
  { key: 'employers', label: 'Top employers' },
  { key: 'families', label: 'Role families' },
]

const n = (v: number | null | undefined) => (v == null ? '—' : v.toLocaleString('en-US'))
const pay = (v: number | null | undefined) => (v ? `$${Math.round(v / 1000)}k` : '—')

function Table({ caption, rows, months }: { caption: string; rows: HiringSeries[]; months: string[] }) {
  const last = months.length - 1
  return (
    <table className="w-full text-left text-sm">
      <caption className="sr-only">{caption}</caption>
      <thead className="text-xs text-muted-foreground">
        <tr>
          <th className="py-1.5 pr-3 font-medium">Name</th>
          <th className="py-1.5 pr-3 text-right font-medium">Open</th>
          <th className="py-1.5 pr-3 text-right font-medium">New in {monthLabel(months[last])}</th>
          <th className="py-1.5 text-right font-medium">Median stated pay</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-border tabular-nums">
        {rows.map((r) => (
          <tr key={r.key}>
            <td className="py-1.5 pr-3">{r.label}</td>
            <td className="py-1.5 pr-3 text-right">{n(r.open[last])}</td>
            <td className="py-1.5 pr-3 text-right">{n(r.fresh[last])}</td>
            <td className="py-1.5 text-right">{pay(r.latestPay)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

export function HiringTrendsView({ institutionId, region, regionName, history, countyNames }: {
  institutionId: string
  region: string
  regionName: string
  history: HiringHistory
  countyNames: Record<string, string>
}) {
  const posthog = usePostHog()
  const [view, setView] = useState<View>('employers')
  const { months } = history
  const choose = (v: View) => {
    setView(v)
    posthog?.capture('region_hiring_view_changed', { institutionId, region, view: v, months: months.length })
  }
  const list = view === 'employers' ? history.employers : history.families
  const top = list.slice(0, 5)
  const last = months.length - 1
  return (
    <div className="space-y-8">
      {months.length === 1 && (
        <p className="rounded-lg border border-dashed border-border p-4 text-sm text-muted-foreground">
          Trend lines start when the second month is saved. Until then the tables below show {monthLabel(months[0])}.
        </p>
      )}
      {history.region && months.length > 1 && (
        <HiringTrendChart
          title={`Open and new white-collar jobs, ${regionName}`}
          months={months}
          series={[
            { key: 'open', label: 'Open jobs', values: history.region.open },
            { key: 'new', label: 'Posted that month', values: history.region.fresh },
          ]}
        />
      )}

      <section className="space-y-4" aria-labelledby="hiring-who">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="hiring-who" className="text-base font-semibold">Who is hiring</h2>
          <div role="group" aria-label="Show" className="inline-flex rounded-md border border-border p-0.5">
            {VIEWS.map((v) => (
              <button
                key={v.key}
                type="button"
                aria-pressed={view === v.key}
                onClick={() => choose(v.key)}
                className={cn('rounded px-3 py-1.5 text-sm font-medium', view === v.key ? 'bg-primary text-primary-foreground' : 'text-foreground hover:bg-muted')}
              >
                {v.label}
              </button>
            ))}
          </div>
        </div>
        {top.length ? (
          <>
            {months.length > 1 && <HiringTrendChart title={`Open white-collar jobs, the top ${top.length} ${view === 'employers' ? 'employers' : 'role families'}`} months={months} series={top.map((s) => ({ key: s.key, label: s.label, values: s.open }))} />}
            <Table caption={view === 'employers' ? 'Top employers' : 'Role families'} rows={list.slice(0, 15)} months={months} />
          </>
        ) : (
          <p className="text-sm text-muted-foreground">No white-collar jobs were placed in an occupation this month.</p>
        )}
      </section>

      <section className="grid gap-6 lg:grid-cols-2" aria-label="By county">
        <CountyChoropleth
          region={region}
          values={Object.entries(countyNames).map(([fips, name]) => {
            const s = history.counties.find((c) => c.key === fips)
            return { fips, name, open: s?.open[last] ?? 0, fresh: s?.fresh[last] ?? 0, pay: s?.latestPay ?? null }
          })}
        />
        <Table
          caption="Counties"
          months={months}
          rows={Object.entries(countyNames)
            .map(([fips, name]) => history.counties.find((c) => c.key === fips) ?? { key: fips, label: name, open: months.map(() => 0), fresh: months.map(() => 0), latestOpen: 0, latestPay: null })
            .sort((a, b) => b.latestOpen - a.latestOpen)}
        />
      </section>
    </div>
  )
}
