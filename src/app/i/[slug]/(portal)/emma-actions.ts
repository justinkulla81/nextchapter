'use server'

import { revalidatePath } from 'next/cache'
import { prisma } from '@/lib/prisma'
import { captureServerEvent } from '@/lib/posthog/server'
import { requireWorkspace } from '@/lib/higher-ed/access'
import { recordInstitutionAudit } from '@/lib/higher-ed/partner-audit'
import { institutionEntitlements } from '@/lib/plans/entitlements'
import { decryptToken, encryptToken } from '@/lib/security/token-crypto'
import { EmmaSession } from '@/lib/higher-ed/emma/client'
import { isAccountId, isGroupId, isKey, rosterRecord, type EmmaMember } from '@/lib/higher-ed/emma/map'
import { syncEmma } from '@/lib/higher-ed/emma/sync'

// Admin > Roster > Emma. Whole-institution settings.

async function adminCtx(slug: string, opts: { paid?: boolean } = { paid: true }) {
  const ctx = await requireWorkspace(slug, 'admin', { write: true })
  if (ctx.units?.length) return { error: 'Ask your institution admin: the Emma connection covers the whole institution.' } as const
  if (ctx.institution.isDemo) return { error: 'Demo colleges can’t connect a real Emma account.' } as const
  if (opts.paid && !institutionEntitlements({ plan: ctx.institution.plan }).crmExchange) return { error: 'The CRM exchange is on the paid plan.' } as const
  return { ctx } as const
}

export type EmmaFormState = { ok?: boolean; message?: string; error?: string; groups?: { id: string; name: string }[]; suggested?: string } | undefined

/**
 * Two steps in one form. Without a group: checks the keys and lists the groups. With one: reads its first page of
 * members, then saves. A blank private key keeps the saved one.
 */
export async function connectEmma(slug: string, _prev: EmmaFormState, formData: FormData): Promise<EmmaFormState> {
  const a = await adminCtx(slug)
  if ('error' in a) return { error: a.error }
  const { ctx } = a
  const field = (k: string) => String(formData.get(k) ?? '').trim()
  const affiliation = field('affiliation') === 'STUDENT' ? 'STUDENT' : 'ALUM'
  const accountId = field('accountId')
  if (!isAccountId(accountId)) return { error: 'The account ID is a number, like 1234567.' }
  const publicKey = field('publicKey')
  if (!isKey(publicKey)) return { error: 'Paste the public API key from the API Key tab of your Emma account settings.' }
  const existing = await prisma.institutionEmmaConnection.findUnique({ where: { institutionId: ctx.institution.id }, select: { id: true, privateKey: true } })
  const privateKey = field('privateKey') || (existing ? decryptToken(existing.privateKey) : '')
  if (!privateKey) return { error: 'Paste the private API key. Emma shows it once, when the key is generated.' }
  if (!isKey(privateKey)) return { error: 'That isn’t an Emma private key. Copy it again from the API Key tab, or generate a new key.' }
  const session = new EmmaSession(accountId, publicKey, privateKey)

  let groups: { id: string; name: string; members: number }[]
  try {
    groups = await session.groups()
  } catch (e) {
    captureServerEvent(ctx.userId, 'he_emma_connect_failed', { institutionId: ctx.institution.id, step: 'keys' })
    return { error: e instanceof Error ? e.message : 'Emma could not be reached.' }
  }
  if (!groups.length) return { error: 'The keys work, but the account has no groups. Put your alumni in a group in Emma first.' }
  const choices = groups.map((g) => ({ id: g.id, name: `${g.name} (${g.members.toLocaleString('en-US')})` }))
  const groupId = field('groupId')
  if (!groupId) {
    return { groups: choices, suggested: groups.find((g) => /alum/i.test(g.name))?.id ?? (groups.length === 1 ? groups[0].id : ''), message: 'The keys work. Now pick the group to bring in.' }
  }
  const group = isGroupId(groupId) ? groups.find((g) => g.id === groupId) : undefined
  if (!group) return { error: 'That group isn’t in the account any more. Pick another.', groups: choices }
  let firstPage = 0
  let usable = 0
  let idField: string | null = null
  try {
    const map = await session.fieldMap()
    idField = map.studentIdLabel
    const first = await session.members(group.id).next()
    const members: EmmaMember[] = first.value ?? []
    firstPage = members.length
    usable = members.filter((m) => !('skip' in rosterRecord(m, map, affiliation))).length
  } catch (e) {
    captureServerEvent(ctx.userId, 'he_emma_connect_failed', { institutionId: ctx.institution.id, step: 'members' })
    return { error: e instanceof Error ? e.message : 'Emma could not be reached.', groups: choices }
  }
  if (!firstPage) return { error: `“${group.name}” has no members. Pick another group.`, groups: choices }
  if (!usable) return { error: `The members of “${group.name}” have no first and last name. Add them to the First Name and Last Name fields in Emma.`, groups: choices }
  const data = { accountId, publicKey, privateKey: encryptToken(privateKey), groupId: group.id, groupName: group.name, affiliation, connectedBy: ctx.email ?? ctx.userId, status: 'CONNECTED', lastError: null }
  if (existing) await prisma.institutionEmmaConnection.update({ where: { id: existing.id }, data })
  else await prisma.institutionEmmaConnection.create({ data: { ...data, institutionId: ctx.institution.id } })
  captureServerEvent(ctx.userId, 'he_emma_connected', { institutionId: ctx.institution.id, groupId: group.id, members: group.members, hasStudentIdField: !!idField, affiliation, replaced: !!existing })
  await recordInstitutionAudit(ctx, existing ? 'crm.emma_updated' : 'crm.emma_connected', { type: 'institution', id: ctx.institution.id, detail: { group: group.name, affiliation } })
  revalidatePath(`/i/${slug}`, 'layout')
  const idNote = idField ? ` The ${idField} field is used as the student ID.` : ' The account has no student ID field, so people are matched by their Emma record.'
  return { ok: true, message: `Connected to “${group.name}”.${idNote} The first sync runs tonight, or press Sync now.` }
}

export async function syncEmmaNow(slug: string): Promise<{ error?: string; message?: string }> {
  const a = await adminCtx(slug)
  if ('error' in a) return { error: a.error }
  const { ctx } = a
  const r = await syncEmma(ctx.institution.id, { createdBy: ctx.email ?? ctx.userId })
  captureServerEvent(ctx.userId, 'he_emma_synced', { institutionId: ctx.institution.id, trigger: 'manual', read: r.read, imported: r.imported, updated: r.updated, error: r.error ?? null })
  revalidatePath(`/i/${slug}`, 'layout')
  if (r.error) return { error: r.error }
  const left = Object.values(r.skipped).reduce((n, x) => n + x, 0)
  return { message: `${r.read.toLocaleString('en-US')} people in the group: ${r.imported} added, ${r.updated} updated, ${r.unchanged} unchanged${left ? `, ${left} left out (bouncing or deleted, or no email or name)` : ''}${r.errors ? `, ${r.errors} rows with problems (see the import history)` : ''}.` }
}

export async function disconnectEmma(slug: string): Promise<{ error?: string }> {
  const a = await adminCtx(slug, { paid: false })
  if ('error' in a) return { error: a.error }
  const { ctx } = a
  await prisma.institutionEmmaConnection.deleteMany({ where: { institutionId: ctx.institution.id } })
  captureServerEvent(ctx.userId, 'he_emma_disconnected', { institutionId: ctx.institution.id })
  await recordInstitutionAudit(ctx, 'crm.emma_disconnected', { type: 'institution', id: ctx.institution.id })
  revalidatePath(`/i/${slug}`, 'layout')
  return {}
}
