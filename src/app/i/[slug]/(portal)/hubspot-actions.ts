'use server'

import { revalidatePath } from 'next/cache'
import { prisma } from '@/lib/prisma'
import { captureServerEvent } from '@/lib/posthog/server'
import { requireWorkspace } from '@/lib/higher-ed/access'
import { recordInstitutionAudit } from '@/lib/higher-ed/partner-audit'
import { institutionEntitlements } from '@/lib/plans/entitlements'
import { decryptToken, encryptToken } from '@/lib/security/token-crypto'
import { HubSpotSession } from '@/lib/higher-ed/hubspot/client'
import { checkListId, chooseFields, isHubSpotKey, propertyList, rosterRecord } from '@/lib/higher-ed/hubspot/map'
import { syncHubSpot } from '@/lib/higher-ed/hubspot/sync'

// Admin > Roster > HubSpot. Whole-institution settings.

async function adminCtx(slug: string, opts: { paid?: boolean } = { paid: true }) {
  const ctx = await requireWorkspace(slug, 'admin', { write: true })
  if (ctx.units?.length) return { error: 'Ask your institution admin: the HubSpot connection covers the whole institution.' } as const
  if (ctx.institution.isDemo) return { error: 'Demo colleges can’t connect a real HubSpot account.' } as const
  if (opts.paid && !institutionEntitlements({ plan: ctx.institution.plan }).crmExchange) return { error: 'The CRM exchange is on the paid plan.' } as const
  return { ctx } as const
}

export type HubSpotFormState = { ok?: boolean; message?: string; error?: string } | undefined

/** Reads the list and its first contacts to check the key and the list, then saves. A blank key keeps the saved one. */
export async function connectHubSpot(slug: string, _prev: HubSpotFormState, formData: FormData): Promise<HubSpotFormState> {
  const a = await adminCtx(slug)
  if ('error' in a) return { error: a.error }
  const { ctx } = a
  const field = (k: string) => String(formData.get(k) ?? '').trim()
  const affiliation = field('affiliation') === 'STUDENT' ? 'STUDENT' : 'ALUM'
  const l = checkListId(field('listId'))
  if ('error' in l) return { error: l.error }
  const existing = await prisma.institutionHubSpotConnection.findUnique({ where: { institutionId: ctx.institution.id }, select: { id: true, serviceKey: true } })
  const key = field('serviceKey') || (existing ? decryptToken(existing.serviceKey) : '')
  if (!key) return { error: 'Paste the service key (it starts with pat-).' }
  if (!isHubSpotKey(key)) return { error: 'A HubSpot service key starts with pat-. Copy it again from Development, Keys, Service keys.' }
  const session = new HubSpotSession(key)
  let listName: string
  const found: string[] = []
  try {
    const list = await session.list(l.listId)
    if (list.objectTypeId && list.objectTypeId !== '0-1') return { error: `“${list.name}” isn’t a contact list. Pick a list of contacts.` }
    listName = list.name.slice(0, 200)
    const m = chooseFields(await session.contactProperties())
    const first = await session.contacts(l.listId, propertyList(m), 100).next()
    const contacts: { id: string; properties: Record<string, unknown> }[] = first.value ?? []
    if (!contacts.length) return { error: `“${listName}” has no contacts yet.` }
    if (!contacts.some((c) => !('skip' in rosterRecord(c, m, affiliation)))) return { error: `The first contacts in “${listName}” have no email, first name or last name.` }
    found.push(...[m.externalId && `student ID (${m.externalId})`, m.classYear && `class year (${m.classYear})`, m.degree && 'degree', m.major && 'major', m.deceased && 'deceased', m.doNotContact.length && 'email opt-out'].filter((x): x is string => !!x))
  } catch (e) {
    captureServerEvent(ctx.userId, 'he_hubspot_connect_failed', { institutionId: ctx.institution.id })
    return { error: e instanceof Error ? e.message : 'HubSpot could not be reached.' }
  }
  const data = { serviceKey: encryptToken(key), listId: l.listId, listName, affiliation, connectedBy: ctx.email ?? ctx.userId, status: 'CONNECTED', lastError: null }
  if (existing) await prisma.institutionHubSpotConnection.update({ where: { id: existing.id }, data })
  else await prisma.institutionHubSpotConnection.create({ data: { ...data, institutionId: ctx.institution.id } })
  captureServerEvent(ctx.userId, 'he_hubspot_connected', { institutionId: ctx.institution.id, listId: l.listId, affiliation, found, replaced: !!existing })
  await recordInstitutionAudit(ctx, existing ? 'crm.hubspot_updated' : 'crm.hubspot_connected', { type: 'institution', id: ctx.institution.id, detail: { list: listName, affiliation } })
  revalidatePath(`/i/${slug}`, 'layout')
  return { ok: true, message: `Connected to “${listName}” with email and name${found.length ? `, plus ${found.join(', ')}` : ''}. The first sync runs tonight, or press Sync now.` }
}

export async function syncHubSpotNow(slug: string): Promise<{ error?: string; message?: string }> {
  const a = await adminCtx(slug)
  if ('error' in a) return { error: a.error }
  const { ctx } = a
  const r = await syncHubSpot(ctx.institution.id, { createdBy: ctx.email ?? ctx.userId })
  captureServerEvent(ctx.userId, 'he_hubspot_synced', { institutionId: ctx.institution.id, trigger: 'manual', read: r.read, imported: r.imported, updated: r.updated, error: r.error ?? null })
  revalidatePath(`/i/${slug}`, 'layout')
  if (r.error) return { error: r.error }
  const left = Object.values(r.skipped).reduce((n, x) => n + x, 0)
  return { message: `${r.read.toLocaleString('en-US')} contacts in the list: ${r.imported} added, ${r.updated} updated, ${r.unchanged} unchanged${left ? `, ${left} left out (deceased or no email or name)` : ''}${r.errors ? `, ${r.errors} rows with problems (see the import history)` : ''}.` }
}

export async function disconnectHubSpot(slug: string): Promise<{ error?: string }> {
  const a = await adminCtx(slug, { paid: false })
  if ('error' in a) return { error: a.error }
  const { ctx } = a
  await prisma.institutionHubSpotConnection.deleteMany({ where: { institutionId: ctx.institution.id } })
  captureServerEvent(ctx.userId, 'he_hubspot_disconnected', { institutionId: ctx.institution.id })
  await recordInstitutionAudit(ctx, 'crm.hubspot_disconnected', { type: 'institution', id: ctx.institution.id })
  revalidatePath(`/i/${slug}`, 'layout')
  return {}
}
