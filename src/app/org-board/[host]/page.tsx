import type { Metadata } from 'next'
import { headers } from 'next/headers'
import { notFound } from 'next/navigation'
import { OrgBoardFrame } from '@/components/regions/OrgBoardFrame'
import { bareHost, showCredit } from '@/lib/regions/board-domain'
import { orgForBoardHost } from '@/lib/regions/board-domain-server'
import { BOARD_PAGE_SIZE, parseBoardFilter } from '@/lib/regions/region-board'
import { loadRegionBoard } from '@/lib/regions/region-board-server'
import { regionBoardPath } from '@/lib/regions/regions'
import { SITE_URL } from '@/lib/seo/facts'

// An organization's region board on its own web address (jobs.liveinlou.com), in its branding. The proxy rewrites "/" on a board host
// here (src/proxy.ts, src/lib/regions/board-domain.ts); the page answers only when the request really came in on that host and the
// address is verified, so /org-board/<host> on our own site is a 404. Same jobs, filters and shared snapshot as the main-site board,
// and the CDN keeps each address an hour (the proxy sets Vercel-CDN-Cache-Control). Canonical is the main-site board, so search
// engines see one board, not a copy: nothing is added to or removed from our sitemaps.
export const dynamic = 'force-dynamic'

type Params = Promise<{ host: string }>
type SearchParams = Promise<Record<string, string | string[] | undefined>>

async function resolve(params: Params) {
  const { host } = await params
  const h = bareHost(decodeURIComponent(host))
  const reqHost = bareHost((await headers()).get('host'))
  if (!h || h !== reqHost) return null
  const org = await orgForBoardHost(h).catch(() => null)
  return org?.region ? { org, region: org.region } : null
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const r = await resolve(params)
  if (!r) return { title: 'Jobs not found' }
  return {
    title: `${r.region.name} Jobs | ${r.org.name}`,
    description: `Open jobs across ${r.region.name}'s ${r.region.counties.length} counties, checked open on employers' own career sites.`,
    alternates: { canonical: `${SITE_URL}${regionBoardPath(r.region.slug)}` },
  }
}

export default async function OrgBoardPage({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  const r = await resolve(params)
  if (!r) notFound()
  const { org, region } = r
  const filter = parseBoardFilter(region, await searchParams)
  const board = await loadRegionBoard(region, filter, BOARD_PAGE_SIZE).catch((e) => {
    console.error('org board failed:', org.domain.host, e instanceof Error ? e.message : e)
    return null
  })
  return <OrgBoardFrame org={{ id: org.id, name: org.name, logoUrl: org.logoUrl, accentColor: org.accentColor, host: org.domain.host }} region={region} filter={filter} board={board} credit={showCredit(org.plan)} />
}
