'use server'

import { revalidatePath } from 'next/cache'
import { prisma } from '@/lib/prisma'
import { captureServerEvent } from '@/lib/posthog/server'
import { requireWorkspace } from '@/lib/higher-ed/access'
import { recordInstitutionAudit } from '@/lib/higher-ed/partner-audit'
import { institutionEntitlements } from '@/lib/plans/entitlements'
import { decryptToken, encryptToken } from '@/lib/security/token-crypto'
import { DataverseSession } from '@/lib/higher-ed/dataverse/client'
import { checkEnvUrl, chooseColumns, isGuid, isTenant } from '@/lib/higher-ed/dataverse/map'
import { syncDataverse } from '@/lib/higher-ed/dataverse/sync'

// Admin > Roster > Anthology Reach / Raise (Dynamics 365). Whole-institution settings.

async function adminCtx(slug: string, opts: { paid?: boolean } = { paid: true }) {
  const ctx = await requireWorkspace(slug, 'admin', { write: true })
  if (ctx.units?.length) return { error: 'Ask your institution admin: the Dynamics connection covers the whole institution.' } as const
  if (ctx.institution.isDemo) return { error: 'Demo colleges can’t connect a real Dynamics environment.' } as const
  if (opts.paid && !institutionEntitlements({ plan: ctx.institution.plan }).crmExchange) return { error: 'The CRM exchange is on the paid plan.' } as const
  return { ctx } as const
}

export type DataverseFormState = { ok?: boolean; message?: string; error?: string; views?: { id: string; name: string }[] } | undefined

const PRODUCTS = ['REACH', 'RAISE', 'OTHER'] as const

/**
 * Two steps in one form. Without a view: checks the app's credentials and returns the environment's contact views to
 * pick from. With a view: reads its first page to check the columns, then saves. A blank secret keeps the saved one.
 */
export async function connectDataverse(slug: string, _prev: DataverseFormState, formData: FormData): Promise<DataverseFormState> {
  const a = await adminCtx(slug)
  if ('error' in a) return { error: a.error }
  const { ctx } = a
  const field = (k: string) => String(formData.get(k) ?? '').trim()
  const product = PRODUCTS.find((p) => p === field('product')) ?? 'REACH'
  const env = checkEnvUrl(field('envUrl'))
  if ('error' in env) return { error: env.error }
  const tenantId = field('tenantId')
  const clientId = field('clientId')
  if (!isTenant(tenantId)) return { error: 'The tenant ID is a GUID (Microsoft Entra admin center, Overview) or your domain, like college.onmicrosoft.com.' }
  if (!isGuid(clientId)) return { error: 'The client ID is the app registration’s Application (client) ID, a GUID.' }
  const existing = await prisma.institutionDataverseConnection.findUnique({ where: { institutionId: ctx.institution.id }, select: { id: true, clientSecret: true, clientId: true } })
  const clientSecret = field('clientSecret') || (existing && existing.clientId === clientId ? decryptToken(existing.clientSecret) : '')
  if (!clientSecret) return { error: 'Paste the app registration’s client secret (its Value, not its ID).' }
  const session = new DataverseSession({ envUrl: env.url, tenantId, clientId, clientSecret })

  const viewId = field('viewId')
  if (!viewId) {
    try {
      const views = await session.contactViews()
      if (!views.length) return { error: 'The app connected, but it can’t see any contact views. Give its security role read access to views (Saved Query).' }
      return { views, message: 'Connected. Now pick the view that lists your alumni.' }
    } catch (e) {
      captureServerEvent(ctx.userId, 'he_dataverse_connect_failed', { institutionId: ctx.institution.id, product, step: 'credentials' })
      return { error: e instanceof Error ? e.message : 'Dynamics could not be reached.' }
    }
  }
  if (!isGuid(viewId)) return { error: 'Pick a view from the list.' }
  let viewName = field('viewName').slice(0, 200) || 'Contact view'
  let rows = 0
  try {
    const views = await session.contactViews()
    const v = views.find((x) => x.id.toLowerCase() === viewId.toLowerCase())
    if (!v) return { error: 'That view isn’t one of this environment’s contact views any more. Pick again.', views }
    viewName = v.name
    const first = await session.viewPages(viewId, 1).next()
    const page = first.value ?? []
    rows = page.length
    if (page.length) {
      const m = chooseColumns(page)
      if ('missing' in m) return { error: `“${v.name}” has no ${m.missing.join(' or ')} column. Add it to the view in Dynamics, or pick another view.`, views }
    }
  } catch (e) {
    captureServerEvent(ctx.userId, 'he_dataverse_connect_failed', { institutionId: ctx.institution.id, product, step: 'view' })
    return { error: e instanceof Error ? e.message : 'Dynamics could not be reached.' }
  }
  const data = { product, envUrl: env.url, tenantId, clientId, clientSecret: encryptToken(clientSecret), viewId, viewName, connectedBy: ctx.email ?? ctx.userId, status: 'CONNECTED', lastError: null }
  if (existing) await prisma.institutionDataverseConnection.update({ where: { id: existing.id }, data })
  else await prisma.institutionDataverseConnection.create({ data: { ...data, institutionId: ctx.institution.id } })
  captureServerEvent(ctx.userId, 'he_dataverse_connected', { institutionId: ctx.institution.id, product, host: env.host, firstPageRows: rows, replaced: !!existing })
  await recordInstitutionAudit(ctx, existing ? 'crm.dataverse_updated' : 'crm.dataverse_connected', { type: 'institution', id: ctx.institution.id, detail: { product, host: env.host, view: viewName } })
  revalidatePath(`/i/${slug}`, 'layout')
  return { ok: true, message: `Connected to “${viewName}”. The first sync runs tonight, or press Sync now.` }
}

export async function syncDataverseNow(slug: string): Promise<{ error?: string; message?: string }> {
  const a = await adminCtx(slug)
  if ('error' in a) return { error: a.error }
  const { ctx } = a
  const r = await syncDataverse(ctx.institution.id, { createdBy: ctx.email ?? ctx.userId })
  captureServerEvent(ctx.userId, 'he_dataverse_synced', { institutionId: ctx.institution.id, trigger: 'manual', read: r.read, imported: r.imported, updated: r.updated, error: r.error ?? null })
  revalidatePath(`/i/${slug}`, 'layout')
  if (r.error) return { error: r.error }
  const left = Object.values(r.skipped).reduce((n, x) => n + x, 0)
  return { message: `${r.read.toLocaleString('en-US')} contacts in the view: ${r.imported} added, ${r.updated} updated, ${r.unchanged} unchanged${left ? `, ${left} left out (deceased, deactivated or no email)` : ''}${r.errors ? `, ${r.errors} rows with problems (see the import history)` : ''}.` }
}

export async function disconnectDataverse(slug: string): Promise<{ error?: string }> {
  const a = await adminCtx(slug, { paid: false })
  if ('error' in a) return { error: a.error }
  const { ctx } = a
  await prisma.institutionDataverseConnection.deleteMany({ where: { institutionId: ctx.institution.id } })
  captureServerEvent(ctx.userId, 'he_dataverse_disconnected', { institutionId: ctx.institution.id })
  await recordInstitutionAudit(ctx, 'crm.dataverse_disconnected', { type: 'institution', id: ctx.institution.id })
  revalidatePath(`/i/${slug}`, 'layout')
  return {}
}
