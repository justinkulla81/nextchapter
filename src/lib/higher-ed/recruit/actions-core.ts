import { revalidatePath } from 'next/cache'
import { captureServerEvent } from '@/lib/posthog/server'
import { requireWorkspace } from '@/lib/higher-ed/access'
import { recordInstitutionAudit } from '@/lib/higher-ed/partner-audit'
import { institutionEntitlements } from '@/lib/plans/entitlements'
import { decryptToken, encryptToken } from '@/lib/security/token-crypto'
import { chooseColumns } from '@/lib/higher-ed/dataverse/map'
import { checkAdfsHost, checkCrmRootUrl, checkOnlineUrl, checkServiceAccount, isGuid, isTenant } from './map'
import { asTable, crmConnections, recruitSession, syncEllucianCrm, type RecruitSecrets } from './sync'
import { ELLUCIAN_CRM, type EllucianCrmProduct } from './products'

// Admin > Roster > Ellucian CRM Recruit and CRM Advance: the server actions' work, for one product. Whole-institution
// settings. The actions themselves are the thin 'use server' wrappers in app/i/[slug]/(portal)/recruit-actions.ts and
// advance-actions.ts.

import 'server-only'

async function adminCtx(product: EllucianCrmProduct, slug: string, opts: { paid?: boolean } = { paid: true }) {
  const name = ELLUCIAN_CRM[product].name
  const ctx = await requireWorkspace(slug, 'admin', { write: true })
  if (ctx.units?.length) return { error: `Ask your institution admin: the ${name} connection covers the whole institution.` } as const
  if (ctx.institution.isDemo) return { error: `Demo colleges can’t connect a real ${name} environment.` } as const
  if (opts.paid && !institutionEntitlements({ plan: ctx.institution.plan }).crmExchange) return { error: 'The CRM exchange is on the paid plan.' } as const
  return { ctx } as const
}

export type RecruitFormState = { ok?: boolean; message?: string; error?: string; views?: { id: string; name: string }[] } | undefined

/**
 * Two steps in one form. Without a view: signs in and returns the environment's contact and application views to pick
 * from (ids "contact:<guid>" or "opportunity:<guid>"). With a view: reads its first page to check the columns, then
 * saves. A blank password or secret keeps the saved one when the login is otherwise the same.
 */
export async function connectEllucianCrm(product: EllucianCrmProduct, slug: string, _prev: RecruitFormState, formData: FormData): Promise<RecruitFormState> {
  const a = await adminCtx(product, slug)
  const p = ELLUCIAN_CRM[product]
  const table = crmConnections(product)
  if ('error' in a) return { error: a.error }
  const { ctx } = a
  const field = (k: string) => String(formData.get(k) ?? '').trim()
  const auth = field('auth') === 'ENTRA' ? 'ENTRA' : 'ADFS'
  const affiliation = field('affiliation') === 'ALUM' ? 'ALUM' : field('affiliation') === 'STUDENT' ? 'STUDENT' : p.defaultAffiliation
  const clientId = field('clientId')
  if (!isGuid(clientId)) return { error: auth === 'ADFS' ? `The client ID is a GUID. Ellucian gives it with the service account; ask your Ellucian support contact for the ADFS client ID for ${p.name}.` : 'The client ID is the app registration’s Application (client) ID, a GUID.' }

  const existing = await table.findUnique({ where: { institutionId: ctx.institution.id }, select: { id: true, auth: true, envUrl: true, username: true, clientId: true, secret: true } })
  let c: RecruitSecrets
  let host: string
  if (auth === 'ADFS') {
    const env = checkCrmRootUrl(field('envUrl'))
    if ('error' in env) return { error: env.error }
    const adfs = checkAdfsHost(field('adfsHost') || 'adfs4produs01.elluciancloud.com')
    if ('error' in adfs) return { error: adfs.error }
    const acct = checkServiceAccount(field('username'))
    if ('error' in acct) return { error: acct.error }
    const same = existing && existing.auth === 'ADFS' && existing.envUrl === env.url && existing.clientId === clientId && existing.username && decryptToken(existing.username) === acct.username
    const secret = field('secret') || (same ? decryptToken(existing.secret) : '')
    if (!secret) return { error: 'Enter the service account’s password.' }
    c = { auth, envUrl: env.url, adfsHost: adfs.host, tenantId: null, clientId, username: acct.username, secret }
    host = env.host
  } else {
    const env = checkOnlineUrl(field('envUrl'))
    if ('error' in env) return { error: env.error }
    const tenantId = field('tenantId')
    if (!isTenant(tenantId)) return { error: 'The tenant ID is a GUID (Microsoft Entra admin center, Overview) or your domain, like college.onmicrosoft.com.' }
    const same = existing && existing.auth === 'ENTRA' && existing.envUrl === env.url && existing.clientId === clientId
    const secret = field('secret') || (same ? decryptToken(existing.secret) : '')
    if (!secret) return { error: 'Paste the app registration’s client secret (its Value, not its ID).' }
    c = { auth, envUrl: env.url, adfsHost: null, tenantId, clientId, username: null, secret }
    host = env.host
  }
  const session = recruitSession(c, true)
  const listViews = async () => {
    const lists = await Promise.all(p.tables.map((t) => session.views(t)))
    return p.tables.flatMap((t, i) => lists[i].map((v) => ({ id: `${t}:${v.id}`, name: `${t === 'opportunity' ? 'Applications' : 'Contacts'}: ${v.name}` })))
  }

  const pick = field('viewId')
  if (!pick) {
    try {
      const views = await listViews()
      if (!views.length) return { error: 'Signed in, but the account can’t see any contact or application views. Give its security role read access to views (Saved Query).' }
      return { views, message: 'Signed in. Now pick the view of the people to bring in.' }
    } catch (e) {
      captureServerEvent(ctx.userId, `he_${p.key}_connect_failed`, { institutionId: ctx.institution.id, auth, step: 'credentials' })
      return { error: e instanceof Error ? e.message : `${p.name} could not be reached.` }
    }
  }
  const [tableRaw, viewId] = pick.split(':')
  const viewTable = asTable(tableRaw)
  if (!p.tables.includes(viewTable)) return { error: 'Pick a view from the list.' }
  if (!viewId || !isGuid(viewId)) return { error: 'Pick a view from the list.' }
  let viewName = ''
  let rows = 0
  try {
    const views = await listViews()
    const v = views.find((x) => x.id.toLowerCase() === `${viewTable}:${viewId}`.toLowerCase())
    if (!v) return { error: 'That view isn’t in this environment any more. Pick again.', views }
    viewName = v.name.replace(/^(Applications|Contacts): /, '')
    const first = await session.viewPages(viewId, 1, viewTable).next()
    const page = first.value ?? []
    rows = page.length
    if (page.length) {
      const m = chooseColumns(page)
      if ('missing' in m) return { error: `“${viewName}” has no ${m.missing.join(' or ')} column. Add it to the view in ${p.name}${viewTable === 'opportunity' ? ' (from the related contact)' : ''}, or pick another view.`, views }
    }
  } catch (e) {
    captureServerEvent(ctx.userId, `he_${p.key}_connect_failed`, { institutionId: ctx.institution.id, auth, step: 'view' })
    return { error: e instanceof Error ? e.message : `${p.name} could not be reached.` }
  }
  const data = {
    auth, envUrl: c.envUrl, adfsHost: c.adfsHost, tenantId: c.tenantId, clientId,
    username: c.username ? encryptToken(c.username) : null, secret: encryptToken(c.secret),
    viewTable, viewId, viewName: viewName.slice(0, 200), affiliation,
    connectedBy: ctx.email ?? ctx.userId, status: 'CONNECTED', lastError: null,
  }
  if (existing) await table.update({ where: { id: existing.id }, data })
  else await table.create({ data: { ...data, institutionId: ctx.institution.id } })
  captureServerEvent(ctx.userId, `he_${p.key}_connected`, { institutionId: ctx.institution.id, auth, host, table: viewTable, affiliation, firstPageRows: rows, replaced: !!existing })
  await recordInstitutionAudit(ctx, existing ? `crm.${p.key}_updated` : `crm.${p.key}_connected`, { type: 'institution', id: ctx.institution.id, detail: { auth, host, table: viewTable, view: viewName, affiliation } })
  revalidatePath(`/i/${slug}`, 'layout')
  return { ok: true, message: `Connected to “${viewName}”. The first sync runs tonight, or press Sync now.` }
}

export async function syncEllucianCrmNow(product: EllucianCrmProduct, slug: string): Promise<{ error?: string; message?: string }> {
  const a = await adminCtx(product, slug)
  const p = ELLUCIAN_CRM[product]
  if ('error' in a) return { error: a.error }
  const { ctx } = a
  const r = await syncEllucianCrm(product, ctx.institution.id, { createdBy: ctx.email ?? ctx.userId })
  captureServerEvent(ctx.userId, `he_${p.key}_synced`, { institutionId: ctx.institution.id, trigger: 'manual', read: r.read, imported: r.imported, updated: r.updated, error: r.error ?? null })
  revalidatePath(`/i/${slug}`, 'layout')
  if (r.error) return { error: r.error }
  const left = Object.values(r.skipped).reduce((n, x) => n + x, 0)
  return { message: `${r.read.toLocaleString('en-US')} rows in the view: ${r.imported} added, ${r.updated} updated, ${r.unchanged} unchanged${left ? `, ${left} left out (deceased, deactivated or no email)` : ''}${r.errors ? `, ${r.errors} rows with problems (see the import history)` : ''}.` }
}

export async function disconnectEllucianCrm(product: EllucianCrmProduct, slug: string): Promise<{ error?: string }> {
  const a = await adminCtx(product, slug, { paid: false })
  const p = ELLUCIAN_CRM[product]
  if ('error' in a) return { error: a.error }
  const { ctx } = a
  await crmConnections(product).deleteMany({ where: { institutionId: ctx.institution.id } })
  captureServerEvent(ctx.userId, `he_${p.key}_disconnected`, { institutionId: ctx.institution.id })
  await recordInstitutionAudit(ctx, `crm.${p.key}_disconnected`, { type: 'institution', id: ctx.institution.id })
  revalidatePath(`/i/${slug}`, 'layout')
  return {}
}
