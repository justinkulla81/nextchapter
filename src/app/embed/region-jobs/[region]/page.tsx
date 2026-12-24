import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { TrackedLink } from '@/components/marketing/TrackedLink'
import { RegionBoardFilters } from '@/components/regions/RegionBoardFilters'
import { RegionBoardList } from '@/components/regions/RegionBoardList'
import { BoardVisitBeacon } from '@/components/regions/BoardVisitBeacon'
import { partnerHosts } from '@/lib/regions/board-visits'
import { EMBED_PAGE_SIZE, parseBoardFilter } from '@/lib/regions/region-board'
import { loadRegionBoard, payCompareMetros } from '@/lib/regions/region-board-server'
import { regionBoardPath, regionBySlug, regionEmbedPath } from '@/lib/regions/regions'

// The region board for a partner's own site (Live in Lou first): the same jobs and filters, no site navigation and no sign-up box.
// Only the region's own sites may frame it (frame-ancestors from RegionConfig.embedOrigins, set in next.config.ts). Every job
// opens in a new tab on our site. Not for search engines; the CDN keeps each address an hour, like the board.
export const dynamic = 'force-dynamic'
export const metadata: Metadata = { robots: { index: false, follow: true } }

type Params = Promise<{ region: string }>
type SearchParams = Promise<Record<string, string | string[] | undefined>>

export default async function RegionJobsEmbed({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  const { region: slug } = await params
  const region = regionBySlug(slug)
  if (!region) notFound()
  const filter = parseBoardFilter(region, await searchParams)
  const board = await loadRegionBoard(region, filter, EMBED_PAGE_SIZE).catch(() => null)
  const countyName = (fips: string) => region.counties.find((c) => c.fips === fips)?.name ?? ''
  return (
    <main className="theme-redesign min-h-screen bg-white p-4 text-ink">
      <BoardVisitBeacon region={region.slug} partners={partnerHosts(region.embedOrigins)} />
      <h1 className="text-lg font-bold text-navy">{region.name} jobs</h1>
      <div className="mt-3 space-y-4">
        {board ? (
          <>
            <RegionBoardFilters region={region.slug} basePath={regionEmbedPath(region.slug)} filter={filter} facets={board.facets} counties={region.counties} industries={board.choices.industries} internships={board.choices.internships} roles={region.rolePicks} metros={payCompareMetros()} alertsPath={`https://launchyournextchapter.com${regionBoardPath(region.slug)}/alerts`} embed />
            <RegionBoardList region={region.slug} jobs={board.jobs} total={board.total} filter={filter} pages={board.pages} basePath={regionEmbedPath(region.slug)} countyName={countyName} fromName={board.fromName} embed />
          </>
        ) : (
          <p className="text-sm">The jobs could not be loaded just now. Reload in a minute.</p>
        )}
        <p className="text-xs text-muted-foreground">
          Jobs from employers’ own career sites, by{' '}
          <TrackedLink href={`https://launchyournextchapter.com${regionBoardPath(region.slug)}`} event="region_board_embed_credit_clicked" properties={{ region: region.slug }} className="underline underline-offset-2">
            NextChapter
          </TrackedLink>
          .{' '}
          <TrackedLink href={`https://launchyournextchapter.com${regionBoardPath(region.slug)}/alerts`} event="region_alerts_link_clicked" properties={{ region: region.slug, embed: true }} className="underline underline-offset-2">
            New jobs by email each week
          </TrackedLink>
        </p>
      </div>
    </main>
  )
}
