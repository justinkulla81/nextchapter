'use server'

import { revalidatePath } from 'next/cache'
import { prisma } from '@/lib/prisma'
import { captureServerEvent } from '@/lib/posthog/server'
import { requireWorkspace } from '@/lib/higher-ed/access'
import { recordInstitutionAudit } from '@/lib/higher-ed/partner-audit'
import { institutionEntitlements } from '@/lib/plans/entitlements'
import { decryptToken, encryptToken } from '@/lib/security/token-crypto'
import { OktaSession } from '@/lib/higher-ed/okta/client'
import { checkOktaHost, checkSearch, isApiToken, rosterRecord, type OktaUser } from '@/lib/higher-ed/okta/map'
import { syncOkta } from '@/lib/higher-ed/okta/sync'

// Admin > Roster > Okta groups. Whole-institution settings.

async function adminCtx(slug: string, opts: { paid?: boolean } = { paid: true }) {
  const ctx = await requireWorkspace(slug, 'admin', { write: true })
  if (ctx.units?.length) return { error: 'Ask your institution admin: the Okta connection covers the whole institution.' } as const
  if (ctx.institution.isDemo) return { error: 'Demo colleges can’t connect a real Okta.' } as const
  if (opts.paid && !institutionEntitlements({ plan: ctx.institution.plan }).crmExchange) return { error: 'The CRM exchange is on the paid plan.' } as const
  return { ctx } as const
}

export type OktaFormState = { ok?: boolean; message?: string; error?: string; groups?: { id: string; name: string }[]; suggested?: string } | undefined

/**
 * Two steps in one form. Without a group: checks the token and searches the groups by name (or the group ID pasted).
 * With one: reads the first page of members, then saves. A blank token keeps the saved one.
 */
export async function connectOkta(slug: string, _prev: OktaFormState, formData: FormData): Promise<OktaFormState> {
  const a = await adminCtx(slug)
  if ('error' in a) return { error: a.error }
  const { ctx } = a
  const field = (k: string) => String(formData.get(k) ?? '').trim()
  const affiliation = field('affiliation') === 'STUDENT' ? 'STUDENT' : 'ALUM'
  const h = checkOktaHost(field('host'))
  if ('error' in h) return { error: h.error }
  const search = checkSearch(field('search') || 'alumni')
  if ('error' in search) return { error: search.error }
  const existing = await prisma.institutionOktaConnection.findUnique({ where: { institutionId: ctx.institution.id }, select: { id: true, host: true, apiToken: true } })
  const token = field('apiToken') || (existing && existing.host === h.host ? decryptToken(existing.apiToken) : '')
  if (!token) return { error: 'Paste the API token. Okta shows it once, when it is made (Security, API, Tokens).' }
  if (!isApiToken(token)) return { error: 'That isn’t an Okta API token. Copy the token value Okta showed when you made it.' }
  const session = new OktaSession({ host: h.host, apiToken: token })

  let groups: { id: string; name: string }[]
  try {
    groups = await session.groups(search.q)
  } catch (e) {
    captureServerEvent(ctx.userId, 'he_okta_connect_failed', { institutionId: ctx.institution.id, step: 'credentials' })
    return { error: e instanceof Error ? e.message : 'Okta could not be reached.' }
  }
  const groupId = field('groupId')
  if (!groupId) {
    if (!groups.length) return { error: `The token works, but no group’s name starts with “${search.q}”. Search for another name, or paste the group’s ID (00g…).` }
    return { groups, suggested: groups.length === 1 ? groups[0].id : (groups.find((g) => /alum/i.test(g.name))?.id ?? ''), message: 'The token works. Now pick the group to bring in.' }
  }
  const group = groups.find((g) => g.id === groupId)
  if (!group) return { error: 'That group isn’t in the search any more. Search again.', groups }
  let firstPage = 0
  let usable = 0
  try {
    const first = await session.members(group.id).next()
    const users: OktaUser[] = first.value ?? []
    firstPage = users.length
    usable = users.filter((u) => !('skip' in rosterRecord(u, affiliation))).length
  } catch (e) {
    captureServerEvent(ctx.userId, 'he_okta_connect_failed', { institutionId: ctx.institution.id, step: 'members' })
    return { error: e instanceof Error ? e.message : 'Okta could not be reached.', groups }
  }
  if (!firstPage) return { error: `“${group.name}” has no people in it. Pick another group.`, groups }
  if (!usable) return { error: `The people in “${group.name}” came back without email or name. Check the group holds people, not only other groups.`, groups }
  const data = { host: h.host, apiToken: encryptToken(token), groupId: group.id, groupName: group.name, affiliation, connectedBy: ctx.email ?? ctx.userId, status: 'CONNECTED', lastError: null }
  if (existing) await prisma.institutionOktaConnection.update({ where: { id: existing.id }, data })
  else await prisma.institutionOktaConnection.create({ data: { ...data, institutionId: ctx.institution.id } })
  captureServerEvent(ctx.userId, 'he_okta_connected', { institutionId: ctx.institution.id, groupId: group.id, firstPageRows: firstPage, affiliation, replaced: !!existing })
  await recordInstitutionAudit(ctx, existing ? 'crm.okta_updated' : 'crm.okta_connected', { type: 'institution', id: ctx.institution.id, detail: { group: group.name, affiliation } })
  revalidatePath(`/i/${slug}`, 'layout')
  return { ok: true, message: `Connected to “${group.name}”. The first sync runs tonight, or press Sync now.` }
}

export async function syncOktaNow(slug: string): Promise<{ error?: string; message?: string }> {
  const a = await adminCtx(slug)
  if ('error' in a) return { error: a.error }
  const { ctx } = a
  const r = await syncOkta(ctx.institution.id, { createdBy: ctx.email ?? ctx.userId })
  captureServerEvent(ctx.userId, 'he_okta_synced', { institutionId: ctx.institution.id, trigger: 'manual', read: r.read, imported: r.imported, updated: r.updated, error: r.error ?? null })
  revalidatePath(`/i/${slug}`, 'layout')
  if (r.error) return { error: r.error }
  const left = Object.values(r.skipped).reduce((n, x) => n + x, 0)
  return { message: `${r.read.toLocaleString('en-US')} people in the group: ${r.imported} added, ${r.updated} updated, ${r.unchanged} unchanged${left ? `, ${left} left out (deactivated or suspended accounts, or no email or name)` : ''}${r.errors ? `, ${r.errors} rows with problems (see the import history)` : ''}.` }
}

export async function disconnectOkta(slug: string): Promise<{ error?: string }> {
  const a = await adminCtx(slug, { paid: false })
  if ('error' in a) return { error: a.error }
  const { ctx } = a
  await prisma.institutionOktaConnection.deleteMany({ where: { institutionId: ctx.institution.id } })
  captureServerEvent(ctx.userId, 'he_okta_disconnected', { institutionId: ctx.institution.id })
  await recordInstitutionAudit(ctx, 'crm.okta_disconnected', { type: 'institution', id: ctx.institution.id })
  revalidatePath(`/i/${slug}`, 'layout')
  return {}
}
