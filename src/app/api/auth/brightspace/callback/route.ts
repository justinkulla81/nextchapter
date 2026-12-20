import { NextResponse, type NextRequest } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireWorkspace } from '@/lib/higher-ed/access'
import { BrightspaceError, BrightspaceSession, exchangeCode, stateSlug, verifyState } from '@/lib/higher-ed/brightspace/client'
import { decryptToken, encryptToken } from '@/lib/security/token-crypto'
import { captureServerEvent } from '@/lib/posthog/server'
import { recordInstitutionAudit } from '@/lib/higher-ed/partner-audit'

// Brightspace sends the admin back here with a code (or an error) after Admin > Roster > "Sign in to Brightspace"
// (startBrightspaceConnect). The state is signed with the college's client secret and names the staff member who
// started; the signed-in person must be that same staff member. Reads the site's version, organization and one page of
// enrollments to check the Brightspace user can see them before saving.
export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams
  const raw = q.get('state')
  const slug = stateSlug(raw)
  if (!raw || !slug) return NextResponse.redirect(new URL('/i/login?error=brightspace_state', request.url))
  const back = (code: string) => NextResponse.redirect(new URL(`/i/${encodeURIComponent(slug)}/admin/roster?brightspace=${code}`, request.url))
  const ctx = await requireWorkspace(slug, 'admin', { write: true })
  const conn = await prisma.institutionBrightspaceConnection.findUnique({ where: { institutionId: ctx.institution.id }, select: { id: true, host: true, clientId: true, clientSecret: true, refreshToken: true } })
  if (!conn) return back('failed')
  const app = { clientId: conn.clientId, clientSecret: decryptToken(conn.clientSecret) }
  const state = verifyState(raw, app.clientSecret)
  if (!state || state.slug !== slug) return back('expired')
  if (ctx.userId !== state.userId) return back('wrong_user')
  const error = q.get('error')
  if (error) {
    captureServerEvent(ctx.userId, 'he_brightspace_connect_failed', { institutionId: ctx.institution.id, reason: error })
    return back(error === 'access_denied' ? 'denied' : error === 'invalid_scope' ? 'scope' : 'failed')
  }
  const code = q.get('code')
  if (!code) return back('failed')
  let t
  try {
    t = await exchangeCode(app, code)
  } catch (e) {
    console.error('Brightspace token exchange failed', e instanceof Error ? e.message : e)
    captureServerEvent(ctx.userId, 'he_brightspace_connect_failed', { institutionId: ctx.institution.id, reason: 'token_exchange' })
    return back('failed')
  }
  // Save the refresh token first: it is single use, and the next sync trades it.
  await prisma.institutionBrightspaceConnection.update({ where: { id: conn.id }, data: { refreshToken: encryptToken(t.refreshToken) } })
  try {
    const session = new BrightspaceSession(conn.host, t.accessToken)
    const { version, orgId } = await session.site()
    await session.enrollments(version, orgId, null).next()
  } catch (e) {
    captureServerEvent(ctx.userId, 'he_brightspace_connect_failed', { institutionId: ctx.institution.id, reason: 'not_admin' })
    await prisma.institutionBrightspaceConnection.update({ where: { id: conn.id }, data: { lastError: e instanceof BrightspaceError ? e.message.slice(0, 300) : 'Brightspace didn’t let the user read enrollments.' } })
    return back('not_admin')
  }
  await prisma.institutionBrightspaceConnection.update({ where: { id: conn.id }, data: { connectedBy: ctx.email ?? ctx.userId, connectedAt: new Date(), status: 'CONNECTED', lastError: null } })
  captureServerEvent(ctx.userId, 'he_brightspace_connected', { institutionId: ctx.institution.id, host: conn.host, reconnect: !!conn.refreshToken })
  await recordInstitutionAudit(ctx, conn.refreshToken ? 'crm.brightspace_reconnected' : 'crm.brightspace_connected', { type: 'institution', id: ctx.institution.id, detail: { host: conn.host } })
  return back('connected')
}
