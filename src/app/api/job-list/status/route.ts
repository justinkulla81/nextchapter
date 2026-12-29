import { NextResponse, type NextRequest } from 'next/server'
import { prisma } from '@/lib/prisma'
import { createClient } from '@/lib/supabase/server'
import type { SavedJobListData } from '@/lib/jobs/saved-job-list'

export const dynamic = 'force-dynamic'

// Polled by SavedListNotice while a new job list is built behind a saved one. A route, not a Server Action: an action can make
// Next render the page again, and that render is the slow part. `known` is how many of the first jobs the member already has.
export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null)
  const since = typeof body?.since === 'string' ? Date.parse(body.since) : NaN
  if (Number.isNaN(since)) return NextResponse.json({ error: 'since is required' }, { status: 400 })
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ ready: false }, { status: 401 })
  const row = await prisma.memberJobList.findFirst({
    where: { candidate: { userId: user.id }, savedAt: { gt: new Date(since) } },
    select: { data: true },
  })
  if (!row) return NextResponse.json({ ready: false })
  const had = new Set(Array.isArray(body.ids) ? body.ids.slice(0, 1000) : [])
  const ids = (row.data as unknown as SavedJobListData).ids
  return NextResponse.json({ ready: true, added: ids.filter((id) => !had.has(id)).length })
}
