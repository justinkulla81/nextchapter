import { NextResponse, type NextRequest } from 'next/server'
import { recordBoardJobEvent } from '@/lib/regions/board-owner-server'

// The job page's beacon for a job posted through an organization's board (BoardJobBeacon): one view, or one Apply click, for the
// board owner's results. Any other job is ignored. Always answers 204, so a failure never shows on the page.
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const kind = request.nextUrl.searchParams.get('k') === 'apply' ? 'apply' : 'view'
  // Only our own pages send it (sendBeacon is same-origin); a request from elsewhere is dropped.
  const site = request.headers.get('sec-fetch-site')
  if (/^[A-Za-z0-9_-]{6,40}$/.test(id) && (!site || site === 'same-origin')) await recordBoardJobEvent(id, kind)
  return new NextResponse(null, { status: 204 })
}
