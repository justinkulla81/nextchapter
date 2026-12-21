import { HiringTrendsPanel } from '@/components/regions/HiringTrendsPanel'
import { RegionCoverageLine } from '@/components/regions/RegionCoverageLine'
import { coverageHowWeCount, coverageLine } from '@/lib/regions/region-coverage'
import { buildHiringRows, readHistory, type HiringJob, type StoredHiringRow } from '@/lib/regions/hiring-history'
import { regionBySlug, type RegionConfig } from '@/lib/regions/regions'

// Talent Hub › Hiring trends with SAMPLE rows (made up, for layout only). ?months=1 shows the real starting state: one saved month.
const EMPLOYERS = ['Humana', 'Norton Healthcare', 'UofL Health', 'GE Appliances', 'Brown-Forman', 'Ford Motor Company', 'Kindred', 'PharMerica', 'Republic Bank', 'Baptist Health']
const SOCS = ['11-1021.00', '13-2011.00', '15-1252.00', '17-2112.00', '29-1141.00', '13-1111.00', '23-2011.00', '25-1011.00', null, '43-4051.00']

function sampleRows(region: RegionConfig, count: number): StoredHiringRow[] {
  const rows: StoredHiringRow[] = []
  for (let m = 0; m < count; m++) {
    const month = new Date(Date.UTC(2026, 11 + m, 1)).toISOString().slice(0, 10)
    const jobs: HiringJob[] = []
    let seed = 7 + m * 13
    const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280)
    for (let i = 0; i < 2600 + m * 120; i++) {
      const c = region.counties[Math.floor(rnd() ** 2.2 * region.counties.length)]
      jobs.push({ company: EMPLOYERS[Math.floor(rnd() ** 1.6 * EMPLOYERS.length)], county: c.fips, soc: SOCS[Math.floor(rnd() * SOCS.length)], pay: rnd() < 0.4 ? 50_000 + Math.round(rnd() * 90_000) : null })
    }
    const built = buildHiringRows(jobs, jobs.slice(0, 900 + m * 40), (f) => region.counties.find((c) => c.fips === f)?.name ?? f)
    rows.push(...built.map((r) => ({ ...r, month })))
  }
  return rows
}

/** Sample coverage (made up): the line the Hiring trends page leads with. */
const SAMPLE_COVERAGE = { jobs: 2812, employers: 1403, named: ['Norton Healthcare', 'Humana', 'Jefferson County Public Schools'], more: 1400 }

export default async function Page({ searchParams }: { searchParams: Promise<{ months?: string }> }) {
  const region = regionBySlug('louisville-ky')!
  const count = Math.max(1, Math.min(12, Number((await searchParams).months) || 7))
  const rows = sampleRows(region, count)
  return (
    <main className="mx-auto max-w-5xl space-y-4 p-6">
      <p className="rounded bg-amber-50 px-3 py-2 text-xs text-amber-900">Dev preview: sample figures, made up for layout.</p>
      <h1 className="text-2xl font-semibold tracking-tight">Hiring trends</h1>
      <RegionCoverageLine line={coverageLine(SAMPLE_COVERAGE)!} how={coverageHowWeCount(region.name)} regionSlug={region.slug} placement="org_portal" />
      <HiringTrendsPanel institutionId="preview" region={region} history={readHistory(rows)} updatedAt={new Date().toISOString()} boardHref="/jobs/region/louisville-ky" />
    </main>
  )
}
