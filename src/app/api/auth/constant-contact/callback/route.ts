import { NextResponse, type NextRequest } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireWorkspace } from '@/lib/higher-ed/access'
import { ConstantContactSession, exchangeCode, stateSlug, verifyState } from '@/lib/higher-ed/constant-contact/client'
import { decryptToken, encryptToken } from '@/lib/security/token-crypto'
import { captureServerEvent } from '@/lib/posthog/server'
import { recordInstitutionAudit } from '@/lib/higher-ed/partner-audit'

// Constant Contact sends the user back here with a code (or error=access_denied) after Admin > Roster > "Sign in to
// Constant Contact" (startConstantContactConnect). The state is signed with the college's app secret and names the
// staff member who started; the signed-in person must be that same staff member. Lists the contact lists once to
// check the sign-in can read contacts before saving; the list itself is picked next, on the panel.
export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams
  const raw = q.get('state')
  const slug = stateSlug(raw)
  if (!raw || !slug) return NextResponse.redirect(new URL('/i/login?error=constant_contact_state', request.url))
  const back = (code: string) => NextResponse.redirect(new URL(`/i/${encodeURIComponent(slug)}/admin/roster?cc=${code}`, request.url))
  const ctx = await requireWorkspace(slug, 'admin', { write: true })
  const conn = await prisma.institutionConstantContactConnection.findUnique({ where: { institutionId: ctx.institution.id }, select: { id: true, clientId: true, clientSecret: true, refreshToken: true } })
  if (!conn) return back('failed')
  const app = { clientId: conn.clientId, clientSecret: decryptToken(conn.clientSecret) }
  const state = verifyState(raw, app.clientSecret)
  if (!state || state.slug !== slug) return back('expired')
  if (ctx.userId !== state.userId) return back('wrong_user')
  const error = q.get('error')
  if (error) {
    captureServerEvent(ctx.userId, 'he_constant_contact_connect_failed', { institutionId: ctx.institution.id, reason: error })
    return back(error === 'access_denied' ? 'denied' : 'failed')
  }
  const code = q.get('code')
  if (!code) return back('failed')
  let t
  try {
    t = await exchangeCode(app, code)
  } catch (e) {
    console.error('Constant Contact token exchange failed', e instanceof Error ? e.message : e)
    captureServerEvent(ctx.userId, 'he_constant_contact_connect_failed', { institutionId: ctx.institution.id, reason: 'token_exchange' })
    return back('failed')
  }
  try {
    await new ConstantContactSession(t.accessToken).lists()
  } catch (e) {
    captureServerEvent(ctx.userId, 'he_constant_contact_connect_failed', { institutionId: ctx.institution.id, reason: 'no_contacts' })
    await prisma.institutionConstantContactConnection.update({ where: { id: conn.id }, data: { lastError: e instanceof Error ? e.message.slice(0, 300) : 'Constant Contact didn’t let the user read contacts.' } })
    return back('no_contacts')
  }
  await prisma.institutionConstantContactConnection.update({
    where: { id: conn.id },
    data: { refreshToken: encryptToken(t.refreshToken), connectedBy: ctx.email ?? ctx.userId, connectedAt: new Date(), status: 'CONNECTED', lastError: null },
  })
  captureServerEvent(ctx.userId, 'he_constant_contact_connected', { institutionId: ctx.institution.id, reconnect: !!conn.refreshToken })
  await recordInstitutionAudit(ctx, conn.refreshToken ? 'crm.constant_contact_reconnected' : 'crm.constant_contact_connected', { type: 'institution', id: ctx.institution.id })
  return back('connected')
}
