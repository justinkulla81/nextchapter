'use server'

import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { prisma } from '@/lib/prisma'
import { captureServerEvent } from '@/lib/posthog/server'
import { requireWorkspace } from '@/lib/higher-ed/access'
import { recordInstitutionAudit } from '@/lib/higher-ed/partner-audit'
import { institutionEntitlements } from '@/lib/plans/entitlements'
import { decryptToken, encryptToken } from '@/lib/security/token-crypto'
import { authorizeUrl, makeState } from '@/lib/higher-ed/brightspace/client'
import { checkBrightspaceHost, checkRoleName, isClientId, isClientSecret } from '@/lib/higher-ed/brightspace/map'
import { syncBrightspace } from '@/lib/higher-ed/brightspace/sync'

// Admin > Roster > Brightspace. Whole-institution settings. The sign-in finishes at /api/auth/brightspace/callback.

async function adminCtx(slug: string, opts: { paid?: boolean } = { paid: true }) {
  const ctx = await requireWorkspace(slug, 'admin', { write: true })
  if (ctx.units?.length) return { error: 'Ask your institution admin: the Brightspace connection covers the whole institution.' } as const
  if (ctx.institution.isDemo) return { error: 'Demo colleges can’t connect a real Brightspace.' } as const
  if (opts.paid && !institutionEntitlements({ plan: ctx.institution.plan }).crmExchange) return { error: 'The CRM exchange is on the paid plan.' } as const
  return { ctx } as const
}

export type BrightspaceFormState = { error?: string } | undefined

/** Saves the app and the role, then sends the admin to Brightspace to sign in. A blank secret keeps the saved one. */
export async function startBrightspaceConnect(slug: string, _prev: BrightspaceFormState, formData: FormData): Promise<BrightspaceFormState> {
  const a = await adminCtx(slug)
  if ('error' in a) return { error: a.error }
  const { ctx } = a
  const field = (k: string) => String(formData.get(k) ?? '').trim()
  const h = checkBrightspaceHost(field('host'))
  if ('error' in h) return { error: h.error }
  const clientId = field('clientId')
  if (!isClientId(clientId)) return { error: 'The Client ID is the long code shown on the app under Manage Extensibility, OAuth 2.0, like 3f2a…-….' }
  const role = checkRoleName(field('roleName') || 'Student')
  if ('error' in role) return { error: role.error }
  const affiliation = field('affiliation') === 'ALUM' ? 'ALUM' : 'STUDENT'
  const existing = await prisma.institutionBrightspaceConnection.findUnique({ where: { institutionId: ctx.institution.id }, select: { id: true, host: true, clientId: true, clientSecret: true } })
  const secret = field('clientSecret') || (existing ? decryptToken(existing.clientSecret) : '')
  if (!secret) return { error: 'Paste the app’s Client secret.' }
  if (!isClientSecret(secret)) return { error: 'That isn’t a Client secret. Copy it again from the app under Manage Extensibility, OAuth 2.0.' }
  const sameApp = !!existing && existing.host === h.host && existing.clientId === clientId && decryptToken(existing.clientSecret) === secret
  const data = { host: h.host, clientId, clientSecret: encryptToken(secret), roleName: role.roleName, affiliation, connectedBy: ctx.email ?? ctx.userId }
  // A different site or app: the saved sign-in belongs to the old one, so it waits for the new sign-in.
  const reset = sameApp ? {} : { refreshToken: null, status: 'PENDING', lastError: null }
  if (existing) await prisma.institutionBrightspaceConnection.update({ where: { id: existing.id }, data: { ...data, ...reset } })
  else await prisma.institutionBrightspaceConnection.create({ data: { ...data, institutionId: ctx.institution.id, status: 'PENDING' } })
  captureServerEvent(ctx.userId, 'he_brightspace_connect_started', { institutionId: ctx.institution.id, host: h.host, roleName: role.roleName, affiliation, reconnect: !!existing })
  redirect(authorizeUrl({ clientId, clientSecret: secret }, makeState(slug, ctx.userId, secret)))
}

export async function syncBrightspaceNow(slug: string): Promise<{ error?: string; message?: string }> {
  const a = await adminCtx(slug)
  if ('error' in a) return { error: a.error }
  const { ctx } = a
  const r = await syncBrightspace(ctx.institution.id, { createdBy: ctx.email ?? ctx.userId })
  captureServerEvent(ctx.userId, 'he_brightspace_synced', { institutionId: ctx.institution.id, trigger: 'manual', read: r.read, imported: r.imported, updated: r.updated, error: r.error ?? null })
  revalidatePath(`/i/${slug}`, 'layout')
  if (r.error) return { error: r.error }
  const left = Object.values(r.skipped).reduce((n, x) => n + x, 0)
  return { message: `${r.read.toLocaleString('en-US')} people in the role: ${r.imported} added, ${r.updated} updated, ${r.unchanged} unchanged${left ? `, ${left} left out (no email or name)` : ''}${r.errors ? `, ${r.errors} rows with problems (see the import history)` : ''}.` }
}

export async function disconnectBrightspace(slug: string): Promise<{ error?: string }> {
  const a = await adminCtx(slug, { paid: false })
  if ('error' in a) return { error: a.error }
  const { ctx } = a
  await prisma.institutionBrightspaceConnection.deleteMany({ where: { institutionId: ctx.institution.id } })
  captureServerEvent(ctx.userId, 'he_brightspace_disconnected', { institutionId: ctx.institution.id })
  await recordInstitutionAudit(ctx, 'crm.brightspace_disconnected', { type: 'institution', id: ctx.institution.id })
  revalidatePath(`/i/${slug}`, 'layout')
  return {}
}
