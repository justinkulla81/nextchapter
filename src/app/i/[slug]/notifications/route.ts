import { NextResponse, type NextRequest } from 'next/server'
import { getInstitutionAccess } from '@/lib/higher-ed/access'
import { orgBasePath } from '@/lib/higher-ed/workspaces'
import { listOrgFeed, orgFeedSince, parseCursor } from '@/lib/notifications/org-notifications'

// The bell's and the "What's happening" feed's poll (src/components/org-feed/useOrgFeed.ts). Staff who can open Talent Hub only.
//   GET ?after=<ISO>  items created after the cursor, at most 20 (one indexed read; usually none)
//   GET               the latest 10 and the unread count (when the bell first loads)
// Never cached: each answer is one organization's own items.
export const dynamic = 'force-dynamic'

const noStore = { 'Cache-Control': 'private, no-store' }

export async function GET(request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const access = await getInstitutionAccess(slug)
  if (!access || access === 'signed-out') return NextResponse.json({ error: 'Sign in to see your organization’s updates.' }, { status: 401, headers: noStore })
  if (!access.workspaces.includes('hub')) return NextResponse.json({ error: 'Your login cannot open Talent Hub.' }, { status: 403, headers: noStore })
  const base = orgBasePath(slug, access.institution.orgType)
  const now = new Date()
  const after = parseCursor(request.nextUrl.searchParams.get('after'), now)
  if (after) {
    const r = await orgFeedSince(access.institution.id, base, after)
    return NextResponse.json({ ...r, now: now.toISOString() }, { headers: noStore })
  }
  const r = await listOrgFeed(access.institution.id, base, { take: 10 })
  return NextResponse.json({ ...r, now: now.toISOString() }, { headers: noStore })
}
