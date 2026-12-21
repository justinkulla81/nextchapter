import { NextResponse, type NextRequest } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireWorkspace } from '@/lib/higher-ed/access'
import { exchangeCode, readState } from '@/lib/higher-ed/blackbaud/client'
import { encryptToken } from '@/lib/security/token-crypto'
import { captureServerEvent } from '@/lib/posthog/server'
import { recordInstitutionAudit } from '@/lib/higher-ed/partner-audit'

// Blackbaud sends the admin back here with a code (or error=access_denied). The state is signed and names the college
// and the staff member who started; the signed-in person must be that same staff member.
export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams
  const state = readState(q.get('state'))
  if (!state) return NextResponse.redirect(new URL('/i/login?error=blackbaud_state', request.url))
  const back = (code: string) => NextResponse.redirect(new URL(`/i/${encodeURIComponent(state.slug)}/admin/roster?bb=${code}`, request.url))
  const ctx = await requireWorkspace(state.slug, 'admin', { write: true })
  if (ctx.userId !== state.userId) return back('wrong_user')
  if (q.get('error')) {
    captureServerEvent(ctx.userId, 'he_blackbaud_connect_failed', { institutionId: ctx.institution.id, reason: q.get('error') })
    return back(q.get('error') === 'access_denied' ? 'denied' : 'failed')
  }
  const code = q.get('code')
  if (!code) return back('failed')
  try {
    const t = await exchangeCode(code)
    const data = {
      provider: 'BLACKBAUD',
      environmentId: t.environmentId,
      environmentName: t.environmentName,
      accessToken: encryptToken(t.accessToken),
      refreshToken: encryptToken(t.refreshToken),
      accessExpiresAt: t.accessExpiresAt,
      refreshExpiresAt: t.refreshExpiresAt,
      connectedBy: ctx.email ?? ctx.userId,
      connectedAt: new Date(),
      status: 'CONNECTED',
      lastError: null,
    }
    const prior = await prisma.institutionCrmConnection.findUnique({ where: { institutionId: ctx.institution.id }, select: { environmentId: true } })
    // A different Raiser's Edge database: its record ids and change dates mean nothing here, so start over.
    const reset = prior && prior.environmentId !== t.environmentId ? { rosterSyncedThrough: null, giftsSyncedThrough: null } : {}
    await prisma.institutionCrmConnection.upsert({ where: { institutionId: ctx.institution.id }, create: { ...data, institutionId: ctx.institution.id }, update: { ...data, ...reset } })
    if (prior && prior.environmentId !== t.environmentId) {
      await prisma.institutionCrmPush.deleteMany({ where: { connection: { institutionId: ctx.institution.id } } })
    }
    captureServerEvent(ctx.userId, 'he_blackbaud_connected', { institutionId: ctx.institution.id, environmentId: t.environmentId, reconnect: !!prior })
    await recordInstitutionAudit(ctx, 'crm.blackbaud_connected', { type: 'institution', id: ctx.institution.id, detail: { environment: t.environmentName ?? t.environmentId ?? '' } })
    return back('connected')
  } catch (e) {
    console.error('Blackbaud token exchange failed', e instanceof Error ? e.message : e)
    captureServerEvent(ctx.userId, 'he_blackbaud_connect_failed', { institutionId: ctx.institution.id, reason: 'token_exchange' })
    return back('failed')
  }
}
