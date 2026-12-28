import { NextResponse, type NextRequest } from 'next/server'
import { regionBySlug } from '@/lib/regions/regions'
import { BOARD_VISIT_BOT } from '@/lib/regions/board-visits'
import { recordRegionJobEvent } from '@/lib/regions/board-job-clicks-server'
import { knownClicker, recordKnownRegionApply } from '@/lib/regions/apply-confirm-server'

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
  const apply = q.get('k') === 'apply' || q.get('x') === '1'
  await recordRegionJobEvent(region.slug, id, q.get('k') === 'apply' ? 'apply' : 'click', q.get('x') === '1')
  // A signed-in member's (or an alert subscriber's) Apply click, so their next weekly email can ask "Did you apply?"
  // (src/lib/regions/apply-confirm.ts). Anonymous clicks are only counted above.
  if (apply) {
    const who = await knownClicker(q.get('s'), request.headers.get('user-agent') ?? '')
    if (who) await recordKnownRegionApply(region.slug, id, who)
  }
  return done
}
