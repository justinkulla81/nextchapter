import { NextResponse, type NextRequest } from 'next/server'
import { regionBySlug } from '@/lib/regions/regions'
import { BOARD_VISIT_BOT, acceptBoardVisitSource, partnerHosts } from '@/lib/regions/board-visits'
import { recordBoardVisit } from '@/lib/regions/board-visits-server'

// The region board's visit beacon (BoardVisitBeacon): one visit for the region, day and source, for the board owner's Monthly
// activity. Only our own pages send it (same origin: the main-site board, the embed and the board on the organization's address all
// call their own host). No read; one upsert. Always answers 204, so a failure never shows on the page.
export async function POST(request: NextRequest, { params }: { params: Promise<{ region: string }> }) {
  const done = new NextResponse(null, { status: 204, headers: { 'Cache-Control': 'no-store' } })
  const region = regionBySlug((await params).region)
  const site = request.headers.get('sec-fetch-site')
  if (!region || (site && site !== 'same-origin') || BOARD_VISIT_BOT.test(request.headers.get('user-agent') ?? '')) return done
  const body = (await request.json().catch(() => null)) as { source?: unknown } | null
  const source = acceptBoardVisitSource(body?.source, partnerHosts(region.embedOrigins))
  if (source) await recordBoardVisit(region.slug, source)
  return done
}
