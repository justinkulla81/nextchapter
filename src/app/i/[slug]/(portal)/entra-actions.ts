'use server'

import { revalidatePath } from 'next/cache'
import { prisma } from '@/lib/prisma'
import { captureServerEvent } from '@/lib/posthog/server'
import { requireWorkspace } from '@/lib/higher-ed/access'
import { recordInstitutionAudit } from '@/lib/higher-ed/partner-audit'
import { institutionEntitlements } from '@/lib/plans/entitlements'
import { decryptToken, encryptToken } from '@/lib/security/token-crypto'
import { EntraSession } from '@/lib/higher-ed/entra/client'
import { checkSearch, isClientSecret, isGuid, isTenant, rosterRecord, type GraphUser } from '@/lib/higher-ed/entra/map'
import { syncEntra } from '@/lib/higher-ed/entra/sync'

// Admin > Roster > Microsoft 365 groups. Whole-institution settings.

async function adminCtx(slug: string, opts: { paid?: boolean } = { paid: true }) {
  const ctx = await requireWorkspace(slug, 'admin', { write: true })
  if (ctx.units?.length) return { error: 'Ask your institution admin: the Microsoft 365 connection covers the whole institution.' } as const
  if (ctx.institution.isDemo) return { error: 'Demo colleges can’t connect a real Microsoft 365.' } as const
  if (opts.paid && !institutionEntitlements({ plan: ctx.institution.plan }).crmExchange) return { error: 'The CRM exchange is on the paid plan.' } as const
  return { ctx } as const
}

export type EntraFormState = { ok?: boolean; message?: string; error?: string; groups?: { id: string; name: string }[]; suggested?: string } | undefined

/**
 * Two steps in one form. Without a group: checks the app and searches the groups by name (or the object ID pasted).
 * With one: reads the first page of members, then saves. A blank secret keeps the saved one.
 */
export async function connectEntra(slug: string, _prev: EntraFormState, formData: FormData): Promise<EntraFormState> {
  const a = await adminCtx(slug)
  if ('error' in a) return { error: a.error }
  const { ctx } = a
  const field = (k: string) => String(formData.get(k) ?? '').trim()
  const affiliation = field('affiliation') === 'STUDENT' ? 'STUDENT' : 'ALUM'
  const tenantId = field('tenantId')
  if (!isTenant(tenantId)) return { error: 'The tenant ID is the Directory (tenant) ID on the app’s Overview page, or your Microsoft 365 domain.' }
  const clientId = field('clientId')
  if (!isGuid(clientId)) return { error: 'The client ID is the Application (client) ID on the app’s Overview page.' }
  const search = checkSearch(field('search') || 'alumni')
  if ('error' in search) return { error: search.error }
  const existing = await prisma.institutionEntraConnection.findUnique({ where: { institutionId: ctx.institution.id }, select: { id: true, tenantId: true, clientId: true, clientSecret: true } })
  const secret = field('clientSecret') || (existing && existing.tenantId === tenantId && existing.clientId === clientId ? decryptToken(existing.clientSecret) : '')
  if (!secret) return { error: 'Paste the client secret’s Value (from Certificates & secrets).' }
  if (!isClientSecret(secret)) return { error: 'That isn’t a client secret. Copy its Value (not its Secret ID) from Certificates & secrets.' }
  const session = new EntraSession({ tenantId, clientId, clientSecret: secret })

  let groups: { id: string; name: string }[]
  try {
    groups = await session.groups(search.q)
  } catch (e) {
    captureServerEvent(ctx.userId, 'he_entra_connect_failed', { institutionId: ctx.institution.id, step: 'credentials' })
    return { error: e instanceof Error ? e.message : 'Microsoft could not be reached.' }
  }
  const groupId = field('groupId')
  if (!groupId) {
    if (!groups.length) return { error: `The app works, but no group’s name has “${search.q}” in it. Search for another word, or paste the group’s object ID.` }
    return { groups, suggested: groups.length === 1 ? groups[0].id : (groups.find((g) => /alum/i.test(g.name))?.id ?? ''), message: 'The app works. Now pick the group to bring in.' }
  }
  const group = groups.find((g) => g.id === groupId)
  if (!group) return { error: 'That group isn’t in the search any more. Search again.', groups }
  let firstPage = 0
  let usable = 0
  try {
    const first = await session.members(group.id).next()
    const users: GraphUser[] = first.value ?? []
    firstPage = users.length
    usable = users.filter((u) => !('skip' in rosterRecord(u, affiliation))).length
  } catch (e) {
    captureServerEvent(ctx.userId, 'he_entra_connect_failed', { institutionId: ctx.institution.id, step: 'members' })
    return { error: e instanceof Error ? e.message : 'Microsoft could not be reached.', groups }
  }
  if (!firstPage) return { error: `“${group.name}” has no people in it. Pick another group.`, groups }
  if (!usable) return { error: `The people in “${group.name}” came back without email or name. Give the app User.Read.All and grant admin consent.`, groups }
  const data = { tenantId, clientId, clientSecret: encryptToken(secret), groupId: group.id, groupName: group.name, affiliation, connectedBy: ctx.email ?? ctx.userId, status: 'CONNECTED', lastError: null }
  if (existing) await prisma.institutionEntraConnection.update({ where: { id: existing.id }, data })
  else await prisma.institutionEntraConnection.create({ data: { ...data, institutionId: ctx.institution.id } })
  captureServerEvent(ctx.userId, 'he_entra_connected', { institutionId: ctx.institution.id, groupId: group.id, firstPageRows: firstPage, affiliation, replaced: !!existing })
  await recordInstitutionAudit(ctx, existing ? 'crm.entra_updated' : 'crm.entra_connected', { type: 'institution', id: ctx.institution.id, detail: { group: group.name, affiliation } })
  revalidatePath(`/i/${slug}`, 'layout')
  return { ok: true, message: `Connected to “${group.name}”. The first sync runs tonight, or press Sync now.` }
}

export async function syncEntraNow(slug: string): Promise<{ error?: string; message?: string }> {
  const a = await adminCtx(slug)
  if ('error' in a) return { error: a.error }
  const { ctx } = a
  const r = await syncEntra(ctx.institution.id, { createdBy: ctx.email ?? ctx.userId })
  captureServerEvent(ctx.userId, 'he_entra_synced', { institutionId: ctx.institution.id, trigger: 'manual', read: r.read, imported: r.imported, updated: r.updated, error: r.error ?? null })
  revalidatePath(`/i/${slug}`, 'layout')
  if (r.error) return { error: r.error }
  const left = Object.values(r.skipped).reduce((n, x) => n + x, 0)
  return { message: `${r.read.toLocaleString('en-US')} people in the group: ${r.imported} added, ${r.updated} updated, ${r.unchanged} unchanged${left ? `, ${left} left out (disabled accounts, or no email or name)` : ''}${r.errors ? `, ${r.errors} rows with problems (see the import history)` : ''}.` }
}

export async function disconnectEntra(slug: string): Promise<{ error?: string }> {
  const a = await adminCtx(slug, { paid: false })
  if ('error' in a) return { error: a.error }
  const { ctx } = a
  await prisma.institutionEntraConnection.deleteMany({ where: { institutionId: ctx.institution.id } })
  captureServerEvent(ctx.userId, 'he_entra_disconnected', { institutionId: ctx.institution.id })
  await recordInstitutionAudit(ctx, 'crm.entra_disconnected', { type: 'institution', id: ctx.institution.id })
  revalidatePath(`/i/${slug}`, 'layout')
  return {}
}
