import Link from 'next/link'
import { StatTile } from '@/components/higher-ed/StatTile'
import { TOP_EMPLOYERS, monthLabel, type HiringHistory } from '@/lib/regions/hiring-history'
import type { RegionConfig } from '@/lib/regions/regions'
import { HiringTrendsView } from './HiringTrendsView'

const n = (v: number | null | undefined) => (v == null ? '—' : v.toLocaleString('en-US'))

/** Talent Hub › Hiring trends, without its data loading (the dev preview renders it with sample rows). */
export function HiringTrendsPanel({ institutionId, region, history, updatedAt, boardHref }: {
  institutionId: string
  region: RegionConfig
  history: HiringHistory | null
  updatedAt: string | null
  boardHref: string
}) {
  if (!history || !history.months.length || !history.region) {
    return (
      <div className="rounded-lg border border-dashed border-border p-6 text-sm">
        <p className="font-medium">The first month is being saved.</p>
        <p className="mt-1 text-muted-foreground">
          {region.name}’s hiring history is saved once a day from the region board’s jobs. It starts with the month of the first run; there is
          no earlier record to rebuild, so nothing before it is shown. Check back tomorrow.
        </p>
      </div>
    )
  }
  const { months } = history
  const last = months.length - 1
  const latest = monthLabel(months[last])
  const r = history.region
  const counted = r.open[last] ?? 0
  const notPlaced = history.notPlaced?.open[last] ?? 0
  const all = history.allOccupations?.open[last] ?? null
  const hiring = history.employers.filter((e) => e.latestOpen > 0).length
  return (
    <div className="space-y-6">
      <p className="max-w-3xl text-sm text-muted-foreground">
        Open white-collar jobs across {region.name}’s {region.counties.length} counties, every level, from employers’ own career sites (the{' '}
        <Link href={boardHref} className="text-[color:var(--accent-text,var(--primary))] hover:underline">region board</Link>). Saved each
        month: a past month as it stood on its last day, {latest} as of{' '}
        {updatedAt ? new Date(updatedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }) : 'today'}.{' '}
        {months.length === 1
          ? `History starts in ${latest}, the first month saved; there is no earlier record to rebuild, so trend lines begin next month.`
          : `History starts in ${monthLabel(months[0])}, the first month saved.`}
      </p>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label={`Open white-collar jobs, ${latest}`} value={n(counted)} />
        <StatTile label={`Posted in ${latest}`} value={n(r.fresh[last])} note="Including jobs filled or closed since" />
        <StatTile label="Median stated pay" value={r.latestPay ? `$${Math.round(r.latestPay / 1000)}k` : '—'} note="Of the open jobs that state pay, as a yearly figure" />
        <StatTile label="Employers hiring" value={hiring >= TOP_EMPLOYERS ? `${TOP_EMPLOYERS}+` : n(hiring)} note="With open white-collar jobs" />
      </div>
      <HiringTrendsView
        institutionId={institutionId}
        region={region.slug}
        regionName={region.name}
        history={history}
        countyNames={Object.fromEntries(region.counties.map((c) => [c.fips, `${c.name.replace(' County', '')}, ${c.state}`]))}
      />
      <p className="max-w-3xl text-xs text-muted-foreground">
        White-collar is management, business and financial, and professional occupations (Census major groups 1 and 2; SOC 11 to 29), the
        frame of our jobs reports. {n(notPlaced)} open jobs are not placed in an occupation yet and are left out until they are.
        {all != null ? ` Secondary frame, all occupations: ${n(all)} open jobs.` : ''} Internships are not counted. Pay is the middle of each
        stated range, hourly pay times 2,080.
      </p>
    </div>
  )
}
