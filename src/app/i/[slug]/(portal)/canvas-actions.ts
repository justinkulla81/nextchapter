'use server'

import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { prisma } from '@/lib/prisma'
import { captureServerEvent } from '@/lib/posthog/server'
import { requireWorkspace } from '@/lib/higher-ed/access'
import { recordInstitutionAudit } from '@/lib/higher-ed/partner-audit'
import { institutionEntitlements } from '@/lib/plans/entitlements'
import { decryptToken, encryptToken } from '@/lib/security/token-crypto'
import { authorizeUrl, makeState, refreshAccess, revoke } from '@/lib/higher-ed/canvas/client'
import { checkCanvasHost, isClientId, isClientSecret } from '@/lib/higher-ed/canvas/map'
import { syncCanvas } from '@/lib/higher-ed/canvas/sync'

// Admin > Roster > Canvas. Whole-institution settings. The sign-in itself finishes at /api/auth/canvas/callback.

async function adminCtx(slug: string, opts: { paid?: boolean } = { paid: true }) {
  const ctx = await requireWorkspace(slug, 'admin', { write: true })
  if (ctx.units?.length) return { error: 'Ask your institution admin: the Canvas connection covers the whole institution.' } as const
  if (ctx.institution.isDemo) return { error: 'Demo colleges can’t connect a real Canvas.' } as const
  if (opts.paid && !institutionEntitlements({ plan: ctx.institution.plan }).crmExchange) return { error: 'The CRM exchange is on the paid plan.' } as const
  return { ctx } as const
}

export type CanvasFormState = { error?: string } | undefined

/** Saves the developer key and sends the admin to Canvas to sign in. A blank key keeps the saved one. */
export async function startCanvasConnect(slug: string, _prev: CanvasFormState, formData: FormData): Promise<CanvasFormState> {
  const a = await adminCtx(slug)
  if ('error' in a) return { error: a.error }
  const { ctx } = a
  const field = (k: string) => String(formData.get(k) ?? '').trim()
  const h = checkCanvasHost(field('host'))
  if ('error' in h) return { error: h.error }
  const clientId = field('clientId')
  if (!isClientId(clientId)) return { error: 'The Client ID is the number under Details on the developer key, like 10000000000123.' }
  const existing = await prisma.institutionCanvasConnection.findUnique({ where: { institutionId: ctx.institution.id }, select: { id: true, host: true, clientId: true, clientSecret: true, status: true } })
  const secret = field('clientSecret') || (existing ? decryptToken(existing.clientSecret) : '')
  if (!secret) return { error: 'Paste the developer key’s Key (press Show Key on the key in Canvas).' }
  if (!isClientSecret(secret)) return { error: 'That isn’t a developer key’s Key. In Canvas, press Show Key on the key and copy it again.' }
  const sameApp = !!existing && existing.host === h.host && existing.clientId === clientId && decryptToken(existing.clientSecret) === secret
  const data = { host: h.host, clientId, clientSecret: encryptToken(secret), connectedBy: ctx.email ?? ctx.userId }
  // A different Canvas or key: the saved sign-in belongs to the old one, so it waits for the new sign-in.
  const reset = sameApp ? {} : { refreshToken: null, canvasUser: null, status: 'PENDING', lastError: null }
  if (existing) await prisma.institutionCanvasConnection.update({ where: { id: existing.id }, data: { ...data, ...reset } })
  else await prisma.institutionCanvasConnection.create({ data: { ...data, institutionId: ctx.institution.id, status: 'PENDING' } })
  captureServerEvent(ctx.userId, 'he_canvas_connect_started', { institutionId: ctx.institution.id, host: h.host, reconnect: !!existing })
  redirect(authorizeUrl({ host: h.host, clientId, clientSecret: secret }, makeState(slug, ctx.userId, secret)))
}

export async function syncCanvasNow(slug: string): Promise<{ error?: string; message?: string }> {
  const a = await adminCtx(slug)
  if ('error' in a) return { error: a.error }
  const { ctx } = a
  const r = await syncCanvas(ctx.institution.id, { createdBy: ctx.email ?? ctx.userId })
  captureServerEvent(ctx.userId, 'he_canvas_synced', { institutionId: ctx.institution.id, trigger: 'manual', read: r.read, imported: r.imported, updated: r.updated, error: r.error ?? null })
  revalidatePath(`/i/${slug}`, 'layout')
  if (r.error) return { error: r.error }
  const left = Object.values(r.skipped).reduce((n, x) => n + x, 0)
  return { message: `${r.read.toLocaleString('en-US')} students in Canvas: ${r.imported} added, ${r.updated} updated, ${r.unchanged} unchanged${left ? `, ${left} left out (no email or name)` : ''}${r.errors ? `, ${r.errors} rows with problems (see the import history)` : ''}.` }
}

export async function disconnectCanvas(slug: string): Promise<{ error?: string }> {
  const a = await adminCtx(slug, { paid: false })
  if ('error' in a) return { error: a.error }
  const { ctx } = a
  const c = await prisma.institutionCanvasConnection.findUnique({ where: { institutionId: ctx.institution.id }, select: { host: true, clientId: true, clientSecret: true, refreshToken: true } })
  if (c?.refreshToken) {
    // Best effort: end our access in Canvas too. The admin can also delete the developer key.
    try {
      const app = { host: c.host, clientId: c.clientId, clientSecret: decryptToken(c.clientSecret) }
      const t = await refreshAccess(app, decryptToken(c.refreshToken))
      await revoke(app, t.accessToken)
    } catch {
      // Already revoked or the key is off: nothing to end.
    }
  }
  await prisma.institutionCanvasConnection.deleteMany({ where: { institutionId: ctx.institution.id } })
  captureServerEvent(ctx.userId, 'he_canvas_disconnected', { institutionId: ctx.institution.id })
  await recordInstitutionAudit(ctx, 'crm.canvas_disconnected', { type: 'institution', id: ctx.institution.id })
  revalidatePath(`/i/${slug}`, 'layout')
  return {}
}
