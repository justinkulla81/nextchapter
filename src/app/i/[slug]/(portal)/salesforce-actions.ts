'use server'

import { revalidatePath } from 'next/cache'
import { prisma } from '@/lib/prisma'
import { captureServerEvent } from '@/lib/posthog/server'
import { requireWorkspace } from '@/lib/higher-ed/access'
import { recordInstitutionAudit } from '@/lib/higher-ed/partner-audit'
import { institutionEntitlements } from '@/lib/plans/entitlements'
import { decryptToken, encryptToken } from '@/lib/security/token-crypto'
import { SalesforceSession } from '@/lib/higher-ed/salesforce/client'
import { checkMyDomain, isSalesforceId } from '@/lib/higher-ed/salesforce/map'
import { salesforceViewQuery, syncSalesforce } from '@/lib/higher-ed/salesforce/sync'

// Admin > Roster > Salesforce Education Cloud. Whole-institution settings.

async function adminCtx(slug: string, opts: { paid?: boolean } = { paid: true }) {
  const ctx = await requireWorkspace(slug, 'admin', { write: true })
  if (ctx.units?.length) return { error: 'Ask your institution admin: the Salesforce connection covers the whole institution.' } as const
  if (ctx.institution.isDemo) return { error: 'Demo colleges can’t connect a real Salesforce org.' } as const
  if (opts.paid && !institutionEntitlements({ plan: ctx.institution.plan }).crmExchange) return { error: 'The CRM exchange is on the paid plan.' } as const
  return { ctx } as const
}

export type SalesforceFormState = { ok?: boolean; message?: string; error?: string; views?: { id: string; name: string }[] } | undefined

/**
 * Two steps in one form. Without a list view: checks the app's credentials and returns the org's Contact list views to
 * pick from. With one: checks the fields and the view's query (one page), then saves. A blank secret keeps the saved one.
 */
export async function connectSalesforce(slug: string, _prev: SalesforceFormState, formData: FormData): Promise<SalesforceFormState> {
  const a = await adminCtx(slug)
  if ('error' in a) return { error: a.error }
  const { ctx } = a
  const field = (k: string) => String(formData.get(k) ?? '').trim()
  const affiliation = field('affiliation') === 'STUDENT' ? 'STUDENT' : 'ALUM'
  const dom = checkMyDomain(field('host'))
  if ('error' in dom) return { error: dom.error }
  const clientId = field('clientId')
  if (clientId.length < 20 || /\s/.test(clientId)) return { error: 'The consumer key is the long code on the app’s OAuth settings (Manage Consumer Details).' }
  const existing = await prisma.institutionSalesforceConnection.findUnique({ where: { institutionId: ctx.institution.id }, select: { id: true, clientSecret: true, clientId: true } })
  const clientSecret = field('clientSecret') || (existing && existing.clientId === clientId ? decryptToken(existing.clientSecret) : '')
  if (!clientSecret) return { error: 'Paste the app’s consumer secret.' }
  const session = new SalesforceSession({ host: dom.host, clientId, clientSecret })

  const listViewId = field('listViewId')
  if (!listViewId) {
    try {
      const views = await session.contactListViews()
      if (!views.length) return { error: 'The app connected, but its integration user can’t see any Contact list views. Share a list view with it, or give it access to all list views.' }
      return { views, message: 'Connected. Now pick the Contact list view to bring in.' }
    } catch (e) {
      captureServerEvent(ctx.userId, 'he_salesforce_connect_failed', { institutionId: ctx.institution.id, step: 'credentials' })
      return { error: e instanceof Error ? e.message : 'Salesforce could not be reached.' }
    }
  }
  if (!isSalesforceId(listViewId)) return { error: 'Pick a list view from the list.' }
  let listViewName = 'Contact list view'
  let rows = 0
  try {
    const views = await session.contactListViews()
    const v = views.find((x) => x.id === listViewId)
    if (!v) return { error: 'That list view isn’t one the integration user can see any more. Pick again.', views }
    listViewName = v.name.slice(0, 200)
    const q = await salesforceViewQuery(session, listViewId)
    if ('error' in q) return { error: q.error, views }
    const first = await session.query(`${q.soql} LIMIT 1`, 1).next()
    rows = first.value?.total ?? 0
  } catch (e) {
    captureServerEvent(ctx.userId, 'he_salesforce_connect_failed', { institutionId: ctx.institution.id, step: 'view' })
    return { error: e instanceof Error ? e.message : 'Salesforce could not be reached.' }
  }
  const data = { host: dom.host, clientId, clientSecret: encryptToken(clientSecret), listViewId, listViewName, affiliation, connectedBy: ctx.email ?? ctx.userId, status: 'CONNECTED', lastError: null }
  if (existing) await prisma.institutionSalesforceConnection.update({ where: { id: existing.id }, data })
  else await prisma.institutionSalesforceConnection.create({ data: { ...data, institutionId: ctx.institution.id } })
  captureServerEvent(ctx.userId, 'he_salesforce_connected', { institutionId: ctx.institution.id, host: dom.host, affiliation, firstPageRows: rows, replaced: !!existing })
  await recordInstitutionAudit(ctx, existing ? 'crm.salesforce_updated' : 'crm.salesforce_connected', { type: 'institution', id: ctx.institution.id, detail: { host: dom.host, view: listViewName, affiliation } })
  revalidatePath(`/i/${slug}`, 'layout')
  return { ok: true, message: `Connected to “${listViewName}”. The first sync runs tonight, or press Sync now.` }
}

export async function syncSalesforceNow(slug: string): Promise<{ error?: string; message?: string }> {
  const a = await adminCtx(slug)
  if ('error' in a) return { error: a.error }
  const { ctx } = a
  const r = await syncSalesforce(ctx.institution.id, { createdBy: ctx.email ?? ctx.userId })
  captureServerEvent(ctx.userId, 'he_salesforce_synced', { institutionId: ctx.institution.id, trigger: 'manual', read: r.read, imported: r.imported, updated: r.updated, error: r.error ?? null })
  revalidatePath(`/i/${slug}`, 'layout')
  if (r.error) return { error: r.error }
  const left = Object.values(r.skipped).reduce((n, x) => n + x, 0)
  return { message: `${r.read.toLocaleString('en-US')} contacts in the list view: ${r.imported} added, ${r.updated} updated, ${r.unchanged} unchanged${left ? `, ${left} left out (deceased, FERPA-confidential or no email)` : ''}${r.errors ? `, ${r.errors} rows with problems (see the import history)` : ''}.` }
}

export async function disconnectSalesforce(slug: string): Promise<{ error?: string }> {
  const a = await adminCtx(slug, { paid: false })
  if ('error' in a) return { error: a.error }
  const { ctx } = a
  await prisma.institutionSalesforceConnection.deleteMany({ where: { institutionId: ctx.institution.id } })
  captureServerEvent(ctx.userId, 'he_salesforce_disconnected', { institutionId: ctx.institution.id })
  await recordInstitutionAudit(ctx, 'crm.salesforce_disconnected', { type: 'institution', id: ctx.institution.id })
  revalidatePath(`/i/${slug}`, 'layout')
  return {}
}
