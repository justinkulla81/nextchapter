import { NextResponse, type NextRequest } from 'next/server'
import { regionBySlug } from '@/lib/regions/regions'
import { BOARD_VISIT_BOT } from '@/lib/regions/board-visits'
import { recordRegionJobEvent } from '@/lib/regions/board-job-clicks-server'

// The region board's job click beacon (BoardVisitBeacon and BoardApplyBeacon): one job click, or one Apply click to the employer's
// site, for the board owner's state grant report (src/lib/regions/board-job-clicks-server.ts). Same origin only; crawlers ignored.
// Always answers 204, so a failure never shows on the page.
export async function POST(request: NextRequest, { params }: { params: Promise<{ region: string }> }) {
  const done = new NextResponse(null, { status: 204, headers: { 'Cache-Control': 'no-store' } })
  const region = regionBySlug((await params).region)
  const site = request.headers.get('sec-fetch-site')
  if (!region || (site && site !== 'same-origin') || BOARD_VISIT_BOT.test(request.headers.get('user-agent') ?? '')) return done
  const q = request.nextUrl.searchParams
  const id = q.get('id') ?? ''
  if (!/^[A-Za-z0-9_-]{6,40}$/.test(id)) return done
  await recordRegionJobEvent(region.slug, id, q.get('k') === 'apply' ? 'apply' : 'click', q.get('x') === '1')
  return done
}
