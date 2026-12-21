import { NextResponse, type NextRequest } from 'next/server'
import { requireWorkspace } from '@/lib/higher-ed/access'
import { institutionEntitlements } from '@/lib/plans/entitlements'
import { authorizeUrl, blackbaudConfigured, makeState } from '@/lib/higher-ed/blackbaud/client'
import { captureServerEvent } from '@/lib/posthog/server'

// Admin > Roster > "Connect Raiser's Edge": sends a college admin to Blackbaud to approve NextChapter for their
// Raiser's Edge NXT environment. The callback (../callback) stores the tokens.
export async function GET(request: NextRequest) {
  const slug = request.nextUrl.searchParams.get('slug') ?? ''
  const back = (code: string) => NextResponse.redirect(new URL(`/i/${encodeURIComponent(slug)}/admin/roster?bb=${code}`, request.url))
  if (!/^[a-z0-9-]{1,80}$/.test(slug)) return NextResponse.json({ error: 'Unknown organization.' }, { status: 400 })
  const ctx = await requireWorkspace(slug, 'admin', { write: true })
  if (ctx.units?.length) return back('whole_institution')
  if (ctx.institution.isDemo) return back('demo')
  if (!institutionEntitlements({ plan: ctx.institution.plan }).crmExchange) return back('plan')
  if (!blackbaudConfigured()) return back('not_configured')
  captureServerEvent(ctx.userId, 'he_blackbaud_connect_started', { institutionId: ctx.institution.id })
  return NextResponse.redirect(authorizeUrl(makeState(slug, ctx.userId)))
}
