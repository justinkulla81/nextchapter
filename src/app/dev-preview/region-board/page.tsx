// Preview of the region board's filters with sample data and no database: fictional employers and jobs, filtered, counted and
// compared in memory by the same code as the live board. Open http://localhost:3000/dev-preview/region-board and click around
// (every choice is a URL). ?sort=fit shows the "Best fit for me" result as a signed-in member sees it.

import { RegionBoardFilters } from '@/components/regions/RegionBoardFilters'
import { RegionBoardList } from '@/components/regions/RegionBoardList'
import { BOARD_PAGE_SIZE, boardChoices, boardFacets, boardPage, filterRegionJobs, FIT_WORDS, parseBoardFilter, sortByFit, type BoardFit, type RegionJob } from '@/lib/regions/region-board'
import { payCompareMetros, withPayCompare, type RegionBoardJob } from '@/lib/regions/region-board-server'
import { regionBySlug } from '@/lib/regions/regions'
import { rolesOfTitle } from '@/lib/regions/board-roles'

export const dynamic = 'force-dynamic'

const NOW = +new Date('2026-12-21T15:00:00Z')
const EMPLOYERS = ['Riverbend Health', 'Ohio Valley Logistics', 'Falls City Bank', 'Bluegrass Bourbon Co', 'Derby Manufacturing', 'Cardinal Software', 'Main Street Insurance', 'Kentucky Kitchens', 'Southern Indiana Schools', 'Portland Builders']
const TITLES = ['Registered Nurse', 'Warehouse Supervisor', 'Senior Financial Analyst', 'Maintenance Technician', 'Manufacturing Engineer (Hybrid)', 'Claims Specialist', 'Line Cook', 'Teacher', 'Distribution Center Manager', 'Staff Accountant', 'Marketing Intern', 'Quality Control Lab Analyst']
const INDUSTRIES = ['healthcare', 'logistics', 'finance-insurance', 'food-beverage', 'automotive', 'technology', 'finance-insurance', null, 'education', 'construction-real-estate']
const COUNTIES = ['21111', '21111', '18019', '21185', '21111', '18043', '21029', '21111', '21093', '18019']
const LEVELS = ['mid', 'senior', 'senior', 'mid', 'mid', 'entry', 'entry', 'mid', 'exec', 'entry', 'entry', 'entry'] as const
const PAY = [[72000, 88000], [58000, 66000], [95000, 115000], [21, 28], [110000, 140000], [44000, 50000], [16, 19], null, [130000, 160000], [60000, 68000], null, [62000, 74000]] as const

const JOBS: RegionBoardJob[] = Array.from({ length: 96 }, (_, i) => {
  const t = i % TITLES.length
  const e = i % EMPLOYERS.length
  const p = PAY[t]
  const hourly = p && p[0] < 100
  const low = p ? (hourly ? p[0] * 2080 : p[0]) : null
  const top = p ? (hourly ? p[1] * 2080 : p[1]) : null
  return {
    id: `p${i}`,
    title: TITLES[t],
    ...(rolesOfTitle(TITLES[t]).length ? { roles: rolesOfTitle(TITLES[t]) } : {}),
    company: EMPLOYERS[e],
    city: COUNTIES[e] === '18019' ? 'Jeffersonville' : COUNTIES[e] === '18043' ? 'New Albany' : 'Louisville',
    state: COUNTIES[e].startsWith('18') ? 'IN' : 'KY',
    county: COUNTIES[e],
    industry: INDUSTRIES[e],
    intern: t === 10,
    ai: t === 4 || t === 11 || i % 9 === 0,
    at: new Date(NOW - i * 0.9 * 86_400_000).toISOString(),
    pay: p ? (hourly ? `$${p[0]}–$${p[1]}/hr` : `$${p[0] / 1000}k–$${p[1] / 1000}k`) : null,
    payLow: low,
    payTop: top,
    level: LEVELS[t],
    work: (t === 4 ? 'hybrid' : t === 11 || t === 9 ? (i % 2 ? 'remote' : 'hybrid') : 'onsite') as RegionJob['work'],
    reloc: e === 0 || e === 5,
    member: e < 4,
    pinned: i === 4 || i === 17,
    href: `/jobs/p${i}`,
    external: false,
  }
}).sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned))

const FITS: BoardFit[] = ['strong', 'good', 'stretch', 'below_level', 'good', 'strong', 'stretch', 'overqualified']

export default async function RegionBoardPreview({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const region = regionBySlug('louisville-ky')!
  const filter = parseBoardFilter(region, await searchParams)
  const base = '/dev-preview/region-board'
  const kept = filterRegionJobs(JOBS as RegionJob[], filter, NOW) as RegionBoardJob[]
  const ordered = filter.sort === 'fit' ? sortByFit(kept, (j) => FITS[Number(j.id.slice(1)) % FITS.length]).map((r) => ({ ...r.job, fitLabel: FIT_WORDS[r.fit] ?? null })) : kept
  const { rows, pages } = boardPage(ordered, filter.page, BOARD_PAGE_SIZE)
  const { jobs, fromName } = withPayCompare(rows, region, filter.from)
  const facets = boardFacets(JOBS as RegionJob[], filter, NOW)
  const choices = boardChoices(JOBS as RegionJob[], region, filter)
  return (
    <main className="theme-redesign mx-auto max-w-4xl px-4 py-8 text-ink">
      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Preview · sample jobs</p>
      <h1 className="mt-1 text-3xl font-bold text-navy">Greater Louisville jobs</h1>
      <p className="mt-2 text-sm text-muted-foreground">{JOBS.filter((j) => !j.intern).length} open jobs across 12 counties in KY and IN.</p>
      <section className="mt-8 space-y-5">
        <div data-shot className="-mx-4 bg-off-white p-4"><RegionBoardFilters region={region.slug} basePath={base} filter={filter} facets={facets} counties={region.counties} industries={choices.industries} internships={choices.internships} roles={region.rolePicks} metros={payCompareMetros()} alertsPath={`/jobs/region/${region.slug}/alerts`} /></div>
        <RegionBoardList
          region={region.slug}
          jobs={jobs}
          total={kept.length}
          filter={filter}
          pages={pages}
          basePath={base}
          countyName={(f) => region.counties.find((c) => c.fips === f)?.name ?? ''}
          fromName={fromName}
          order={filter.sort === 'fit' ? 'best fit for you first' : 'newest first'}
        />
      </section>
    </main>
  )
}
