import { NextResponse } from 'next/server'
import { allowedNavOrigin } from '@/lib/nav/nav-origin'
import { allowByIp, HOUR_MS } from '@/lib/security/rate-limit'
import { captureServerEvent } from '@/lib/posthog/server'
import { boardPage, BOARD_PAGE_SIZE, filterRegionJobs, FIT_WORDS, parseBoardFilter, filterSummary } from '@/lib/regions/region-board'
import { finishRegionPage, loadRegionJobs, loadRegionView, withPayCompare } from '@/lib/regions/region-board-server'
import { rankForMember, signedInFitProfile } from '@/lib/regions/region-fit-server'
import { regionBySlug } from '@/lib/regions/regions'

// "Best fit for me" on a region board (/jobs/region/<slug>?sort=fit). The board page is the same for everyone and kept by the CDN, so
// the member's own order comes from here, asked by the browser with the member's login cookie: on candidate.<site> when the member
// app has its own host (the login lives there), else the site itself. Never cached. Reads the member's profile (one row) and the
// page's 25 jobs; the scoring runs over the shared snapshot in memory.
export const dynamic = 'force-dynamic'

function headers(request: Request): Record<string, string> {
  const allow = allowedNavOrigin(request.headers.get('origin'), process.env.NEXT_PUBLIC_APP_URL)
  return {
    'Cache-Control': 'private, no-store',
    Vary: 'Origin, Cookie',
    ...(allow ? { 'Access-Control-Allow-Origin': allow, 'Access-Control-Allow-Credentials': 'true', 'Access-Control-Allow-Methods': 'GET', 'Access-Control-Max-Age': '600' } : {}),
  }
}

export function OPTIONS(request: Request) {
  return new NextResponse(null, { status: 204, headers: headers(request) })
}

export async function GET(request: Request, { params }: { params: Promise<{ region: string }> }) {
  const h = headers(request)
  if (!h['Access-Control-Allow-Origin'] && request.headers.get('origin') && request.headers.get('origin') !== new URL(request.url).origin) {
    return NextResponse.json({ error: 'not_allowed' }, { status: 403, headers: h })
  }
  const region = regionBySlug((await params).region)
  if (!region) return NextResponse.json({ error: 'not_found' }, { status: 404, headers: h })
  if (!(await allowByIp('region-fit', 120, HOUR_MS))) return NextResponse.json({ error: 'busy' }, { status: 429, headers: h })
  try {
    const profile = await signedInFitProfile()
    if (!profile) return NextResponse.json({ signedIn: false }, { headers: h })
    const sp = Object.fromEntries(new URL(request.url).searchParams)
    const filter = parseBoardFilter(region, sp)
    const [snapshot, view] = await Promise.all([loadRegionJobs(region), loadRegionView(region)])
    const ranked = rankForMember(snapshot, filterRegionJobs(view, filter), profile)
    const { rows, pages } = boardPage(ranked, filter.page, BOARD_PAGE_SIZE)
    const fitOf = new Map(rows.map((r) => [r.job.id, r.fit]))
    const live = (await finishRegionPage(rows.map((r) => r.job))).map((j) => ({ ...j, fitLabel: FIT_WORDS[fitOf.get(j.id)!] ?? null }))
    const { jobs } = withPayCompare(live, region, filter.from)
    captureServerEvent(profile.id, 'region_board_fit_ranked', { region: region.slug, total: ranked.length, strong: ranked.filter((r) => r.fit === 'strong').length, page: filter.page, filters: filterSummary(filter) })
    return NextResponse.json({ signedIn: true, jobs, total: ranked.length, pages }, { headers: h })
  } catch (e) {
    console.error('region board fit failed:', region.slug, e instanceof Error ? e.message : e)
    return NextResponse.json({ error: 'failed' }, { status: 503, headers: h })
  }
}
