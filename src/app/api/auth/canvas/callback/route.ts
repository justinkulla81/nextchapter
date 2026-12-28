import { NextResponse, type NextRequest } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireWorkspace } from '@/lib/higher-ed/access'
import { exchangeCode, stateSlug, verifyState, students, CanvasError } from '@/lib/higher-ed/canvas/client'
import { decryptToken, encryptToken } from '@/lib/security/token-crypto'
import { captureServerEvent } from '@/lib/posthog/server'
import { recordInstitutionAudit } from '@/lib/higher-ed/partner-audit'

// Canvas sends the admin back here with a code (or error=access_denied / invalid_scope) after Admin > Roster >
// "Sign in to Canvas" (startCanvasConnect). The state is signed with the college's developer key secret and names the
// staff member who started; the signed-in person must be that same staff member. Reads one page of students to check
// the Canvas user can list the account's users before saving.
export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams
  const raw = q.get('state')
  const slug = stateSlug(raw)
  if (!raw || !slug) return NextResponse.redirect(new URL('/i/login?error=canvas_state', request.url))
  const back = (code: string) => NextResponse.redirect(new URL(`/i/${encodeURIComponent(slug)}/admin/roster?canvas=${code}`, request.url))
  const ctx = await requireWorkspace(slug, 'admin', { write: true })
  const conn = await prisma.institutionCanvasConnection.findUnique({ where: { institutionId: ctx.institution.id }, select: { id: true, host: true, clientId: true, clientSecret: true, refreshToken: true } })
  if (!conn) return back('failed')
  const app = { host: conn.host, clientId: conn.clientId, clientSecret: decryptToken(conn.clientSecret) }
  const state = verifyState(raw, app.clientSecret)
  if (!state || state.slug !== slug) return back('expired')
  if (ctx.userId !== state.userId) return back('wrong_user')
  const error = q.get('error')
  if (error) {
    captureServerEvent(ctx.userId, 'he_canvas_connect_failed', { institutionId: ctx.institution.id, reason: error })
    return back(error === 'access_denied' ? 'denied' : error === 'invalid_scope' ? 'scope' : 'failed')
  }
  const code = q.get('code')
  if (!code) return back('failed')
  let t
  try {
    t = await exchangeCode(app, code)
  } catch (e) {
    console.error('Canvas token exchange failed', e instanceof Error ? e.message : e)
    captureServerEvent(ctx.userId, 'he_canvas_connect_failed', { institutionId: ctx.institution.id, reason: 'token_exchange' })
    return back('failed')
  }
  try {
    await students(conn.host, t.accessToken, 1).next()
  } catch (e) {
    captureServerEvent(ctx.userId, 'he_canvas_connect_failed', { institutionId: ctx.institution.id, reason: 'not_admin' })
    await prisma.institutionCanvasConnection.update({ where: { id: conn.id }, data: { lastError: e instanceof CanvasError ? e.message.slice(0, 300) : 'Canvas didn’t let the user list students.' } })
    return back('not_admin')
  }
  await prisma.institutionCanvasConnection.update({
    where: { id: conn.id },
    data: { refreshToken: encryptToken(t.refreshToken), canvasUser: t.userName, connectedBy: ctx.email ?? ctx.userId, connectedAt: new Date(), status: 'CONNECTED', lastError: null },
  })
  captureServerEvent(ctx.userId, 'he_canvas_connected', { institutionId: ctx.institution.id, host: conn.host, reconnect: !!conn.refreshToken })
  await recordInstitutionAudit(ctx, conn.refreshToken ? 'crm.canvas_reconnected' : 'crm.canvas_connected', { type: 'institution', id: ctx.institution.id, detail: { host: conn.host } })
  return back('connected')
}
