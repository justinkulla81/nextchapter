import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { SeoPage } from '@/components/seo/SeoPage'
import { TrackedLink } from '@/components/marketing/TrackedLink'
import { RegionBoardFilters } from '@/components/regions/RegionBoardFilters'
import { RegionBoardResults } from '@/components/regions/RegionBoardResults'
import { BoardVisitBeacon } from '@/components/regions/BoardVisitBeacon'
import { partnerHosts } from '@/lib/regions/board-visits'
import { canonical } from '@/lib/seo/canonical'
import { SITE_URL } from '@/lib/seo/facts'
import { titleMeta } from '@/lib/seo/title'
import { BOARD_PAGE_SIZE, boardQuery, industryNote, isFiltered, parseBoardFilter, savedSearchLabel, savedSearchQuery } from '@/lib/regions/region-board'
import { RegionSignupForm } from '@/components/regions/RegionSignupForm'
import { RegionBoardMark } from '@/components/regions/RegionBoardMark'
import { saveRegionSignup } from '@/lib/regions/region-signup-actions'
import { boardRoleLabel } from '@/lib/regions/board-roles'
import { loadRegionBoard, payCompareMetros } from '@/lib/regions/region-board-server'
import { portalHostOn, portalOrigin } from '@/lib/portal-hosts'
import { regionBoardPath, regionBySlug } from '@/lib/regions/regions'

// A job board locked to one region's counties (src/lib/regions/regions.ts): Greater Louisville's 12 counties first. Rendered per
// request (it reads the filters) and kept by Vercel's CDN an hour per address (Vercel-CDN-Cache-Control in next.config.ts); every
// filter is answered from one shared snapshot of the region's jobs, so a crawl does not reach the database per page. The bare board
// is indexed; filtered and paged addresses are not.
export const dynamic = 'force-dynamic'

type Params = Promise<{ region: string }>
type SearchParams = Promise<Record<string, string | string[] | undefined>>

export async function generateMetadata({ params, searchParams }: { params: Params; searchParams: SearchParams }): Promise<Metadata> {
  const { region: slug } = await params
  const region = regionBySlug(slug)
  if (!region) return { title: 'Jobs not found', robots: { index: false, follow: true } }
  const filter = parseBoardFilter(region, await searchParams)
  return {
    title: titleMeta(`${region.name} Jobs: Open Roles in ${region.counties.length} Counties`),
    description: `Open jobs across ${region.name}'s ${region.counties.length} counties in ${region.states.join(' and ')}, checked open on employers' own career sites. Filter by county, industry, level, pay, remote or hybrid, internships and AI-skill roles.`,
    ...canonical(regionBoardPath(region.slug)),
    ...(isFiltered(filter) ? { robots: { index: false, follow: true } } : {}),
  }
}

export default async function RegionJobsPage({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  const { region: slug } = await params
  const region = regionBySlug(slug)
  if (!region) notFound()
  const filter = parseBoardFilter(region, await searchParams)
  const path = regionBoardPath(region.slug)
  const board = await loadRegionBoard(region, filter, BOARD_PAGE_SIZE).catch((e) => {
    console.error('region board failed:', region.slug, e instanceof Error ? e.message : e)
    return null
  })
  const fitUrl = `${portalHostOn('candidate') ? portalOrigin('candidate') : ''}/api/region-board/${region.slug}/fit`
  const signInUrl = `/auth/login?next=${encodeURIComponent(`${path}${boardQuery(filter)}`)}`
  const h1 = `${region.name} jobs`
  // The page's one registration ask (in place of the next-step box): the one sign-up, keeping the board's current filters.
  const query = savedSearchQuery(filter)
  const label = query ? savedSearchLabel(filter, region) : ''
  const signup = (
    <div className="mt-8">
      <RegionSignupForm
        region={region.slug}
        regionName={region.name}
        orgName={region.ownerSlug ? region.orgName : null}
        roles={(region.rolePicks ?? []).map((r) => ({ key: r, label: boardRoleLabel(r) }))}
        action={saveRegionSignup.bind(null, region.slug)}
        search={query ? { query, label } : undefined}
      />
    </div>
  )
  return (
    <SeoPage
      trail={[{ name: 'Jobs', path: '/jobs' }, { name: h1, path }]}
      h1={h1}
      lede={
        <p>
          {board ? `${board.regionTotal.toLocaleString('en-US')} open jobs` : 'Open jobs'} across {region.counties.length} counties in {region.states.join(' and ')}: {region.counties.map((c) => c.name.replace(' County', '')).join(', ')}. Every one is on the employer’s own career site.
        </p>
      }
      box={signup}
      jsonLd={
        board && !isFiltered(filter)
          ? [{
              '@context': 'https://schema.org', '@type': 'CollectionPage', name: h1, url: `${SITE_URL}${path}`,
              mainEntity: { '@type': 'ItemList', itemListElement: board.jobs.filter((j) => !j.external).map((j, i) => ({ '@type': 'ListItem', position: i + 1, url: `${SITE_URL}${j.href}`, name: `${j.title} at ${j.company}` })) },
            }]
          : undefined
      }
    >
      <BoardVisitBeacon region={region.slug} partners={partnerHosts(region.embedOrigins)} />
      <RegionBoardMark region={region.slug} query={query} label={label} />
      <section id="jobs" className="mt-8 space-y-5">
        {board ? (
          <>
            <RegionBoardFilters region={region.slug} basePath={path} filter={filter} facets={board.facets} counties={region.counties} industries={board.choices.industries} internships={board.choices.internships} roles={region.rolePicks} metros={payCompareMetros()} alertsPath={`${path}/alerts`} />
            <RegionBoardResults region={region.slug} jobs={board.jobs} total={board.total} filter={filter} pages={board.pages} basePath={path} counties={region.counties} fromName={board.fromName} fitUrl={fitUrl} signInUrl={signInUrl} />
            <p className="text-xs text-muted-foreground">
              {region.industriesNote} {industryNote(board.choices.unclassified)} AI-skill jobs are postings that ask for AI tools or skills. Level is the employer’s, else read from the
              title. Remote and hybrid are the jobs that say so; the rest count as on-site. Pay stated means the posting gives a figure;
              hourly pay counts as 2,080 hours a year.
              {!isFiltered(filter) && (
                <>
                  {' '}
                  <TrackedLink href="#region-signup" prefetch={false} event="region_alerts_link_clicked" properties={{ region: region.slug, embed: false }} className="underline underline-offset-2">
                    New jobs by email each week
                  </TrackedLink>
                  .
                </>
              )}
            </p>
          </>
        ) : (
          <div className="rounded-xl border border-border bg-white p-5 text-sm">
            <p className="font-semibold text-ink">The jobs could not be loaded just now.</p>
            <p className="mt-1 text-muted-foreground">Reload the page in a minute.</p>
          </div>
        )}
      </section>
    </SeoPage>
  )
}
