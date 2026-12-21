'use server'

import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { prisma } from '@/lib/prisma'
import { captureServerEvent } from '@/lib/posthog/server'
import { requireWorkspace } from '@/lib/higher-ed/access'
import { recordInstitutionAudit } from '@/lib/higher-ed/partner-audit'
import { institutionEntitlements } from '@/lib/plans/entitlements'
import { decryptToken, encryptToken } from '@/lib/security/token-crypto'
import { authorizeUrl, freshSession, makeState, revoke } from '@/lib/higher-ed/constant-contact/client'
import { isClientId, isClientSecret, isListId, rosterRecord, type ConstantContact } from '@/lib/higher-ed/constant-contact/map'
import { syncConstantContact } from '@/lib/higher-ed/constant-contact/sync'

// Admin > Roster > Constant Contact. Whole-institution settings. The sign-in itself finishes at
// /api/auth/constant-contact/callback; the list is picked after it.

async function adminCtx(slug: string, opts: { paid?: boolean } = { paid: true }) {
  const ctx = await requireWorkspace(slug, 'admin', { write: true })
  if (ctx.units?.length) return { error: 'Ask your institution admin: the Constant Contact connection covers the whole institution.' } as const
  if (ctx.institution.isDemo) return { error: 'Demo colleges can’t connect a real Constant Contact.' } as const
  if (opts.paid && !institutionEntitlements({ plan: ctx.institution.plan }).crmExchange) return { error: 'The CRM exchange is on the paid plan.' } as const
  return { ctx } as const
}

export type ConstantContactFormState = { error?: string } | undefined
export type ConstantContactListState = { ok?: boolean; message?: string; error?: string; lists?: { id: string; name: string }[]; suggested?: string } | undefined

/** Saves the app's API key and secret and sends the user to Constant Contact to sign in. A blank secret keeps the saved one. */
export async function startConstantContactConnect(slug: string, _prev: ConstantContactFormState, formData: FormData): Promise<ConstantContactFormState> {
  const a = await adminCtx(slug)
  if ('error' in a) return { error: a.error }
  const { ctx } = a
  const field = (k: string) => String(formData.get(k) ?? '').trim()
  const clientId = field('clientId')
  if (!isClientId(clientId)) return { error: 'The API key is on the app’s page in Constant Contact’s developer portal, like 1a2b3c4d-5e6f-7a8b-9c0d-1e2f3a4b5c6d.' }
  const existing = await prisma.institutionConstantContactConnection.findUnique({ where: { institutionId: ctx.institution.id }, select: { id: true, clientId: true, clientSecret: true } })
  const secret = field('clientSecret') || (existing ? decryptToken(existing.clientSecret) : '')
  if (!secret) return { error: 'Paste the app’s client secret (Generate Client Secret on the app’s page; it is shown once).' }
  if (!isClientSecret(secret)) return { error: 'That isn’t a client secret. Generate a new one on the app’s page and copy it again.' }
  const sameApp = !!existing && existing.clientId === clientId && decryptToken(existing.clientSecret) === secret
  const data = { clientId, clientSecret: encryptToken(secret), connectedBy: ctx.email ?? ctx.userId }
  // A different app: the saved sign-in belongs to the old one, so it waits for the new sign-in.
  const reset = sameApp ? {} : { refreshToken: null, status: 'PENDING', lastError: null }
  if (existing) await prisma.institutionConstantContactConnection.update({ where: { id: existing.id }, data: { ...data, ...reset } })
  else await prisma.institutionConstantContactConnection.create({ data: { ...data, institutionId: ctx.institution.id, status: 'PENDING' } })
  captureServerEvent(ctx.userId, 'he_constant_contact_connect_started', { institutionId: ctx.institution.id, reconnect: !!existing })
  redirect(authorizeUrl({ clientId, clientSecret: secret }, makeState(slug, ctx.userId, secret)))
}

/**
 * Two steps in one form, after the sign-in. Without a list: lists the account's contact lists. With one: reads its
 * first page of contacts, then saves the choice.
 */
export async function chooseConstantContactList(slug: string, _prev: ConstantContactListState, formData: FormData): Promise<ConstantContactListState> {
  const a = await adminCtx(slug)
  if ('error' in a) return { error: a.error }
  const { ctx } = a
  const field = (k: string) => String(formData.get(k) ?? '').trim()
  const affiliation = field('affiliation') === 'STUDENT' ? 'STUDENT' : 'ALUM'
  const c = await prisma.institutionConstantContactConnection.findUnique({ where: { institutionId: ctx.institution.id }, select: { id: true, clientId: true, clientSecret: true, refreshToken: true, status: true, listId: true } })
  if (!c?.refreshToken || c.status !== 'CONNECTED') return { error: 'Sign in to Constant Contact first.' }
  let lists: { id: string; name: string; members: number }[]
  let session
  try {
    session = await freshSession({ ...c, refreshToken: c.refreshToken })
    lists = await session.lists()
  } catch (e) {
    captureServerEvent(ctx.userId, 'he_constant_contact_connect_failed', { institutionId: ctx.institution.id, step: 'lists' })
    return { error: e instanceof Error ? e.message : 'Constant Contact could not be reached.' }
  }
  if (!lists.length) return { error: 'The account has no contact lists. Make one in Constant Contact, then try again.' }
  const choices = lists.map((x) => ({ id: x.id, name: `${x.name} (${x.members.toLocaleString('en-US')})` }))
  const listId = field('listId')
  if (!listId) {
    const suggested = lists.find((x) => x.id === c.listId)?.id ?? lists.find((x) => /alum/i.test(x.name))?.id ?? (lists.length === 1 ? lists[0].id : '')
    return { lists: choices, suggested }
  }
  const list = isListId(listId) ? lists.find((x) => x.id === listId) : undefined
  if (!list) return { error: 'That list isn’t in the account any more. Pick another.', lists: choices }
  let firstPage = 0
  let usable = 0
  let idField: string | null = null
  try {
    const map = await session.fieldMap()
    idField = map.studentIdLabel
    const first = await session.contacts(list.id).next()
    const contacts: ConstantContact[] = first.value ?? []
    firstPage = contacts.length
    usable = contacts.filter((x) => !('skip' in rosterRecord(x, map, affiliation))).length
  } catch (e) {
    captureServerEvent(ctx.userId, 'he_constant_contact_connect_failed', { institutionId: ctx.institution.id, step: 'contacts' })
    return { error: e instanceof Error ? e.message : 'Constant Contact could not be reached.', lists: choices }
  }
  if (!firstPage) return { error: `“${list.name}” has no contacts. Pick another list.`, lists: choices }
  if (!usable) return { error: `The contacts in “${list.name}” have no first and last name. Add them in Constant Contact.`, lists: choices }
  await prisma.institutionConstantContactConnection.update({ where: { id: c.id }, data: { listId: list.id, listName: list.name, affiliation, lastError: null } })
  captureServerEvent(ctx.userId, 'he_constant_contact_list_chosen', { institutionId: ctx.institution.id, listId: list.id, members: list.members, hasStudentIdField: !!idField, affiliation, replaced: !!c.listId })
  await recordInstitutionAudit(ctx, c.listId ? 'crm.constant_contact_list_changed' : 'crm.constant_contact_list_chosen', { type: 'institution', id: ctx.institution.id, detail: { list: list.name, affiliation } })
  revalidatePath(`/i/${slug}`, 'layout')
  const idNote = idField ? ` The ${idField} field is used as the student ID.` : ' The account has no student ID field, so people are matched by their Constant Contact record.'
  return { ok: true, message: `Bringing in “${list.name}”.${idNote} The first sync runs tonight, or press Sync now.` }
}

export async function syncConstantContactNow(slug: string): Promise<{ error?: string; message?: string }> {
  const a = await adminCtx(slug)
  if ('error' in a) return { error: a.error }
  const { ctx } = a
  const r = await syncConstantContact(ctx.institution.id, { createdBy: ctx.email ?? ctx.userId })
  captureServerEvent(ctx.userId, 'he_constant_contact_synced', { institutionId: ctx.institution.id, trigger: 'manual', read: r.read, imported: r.imported, updated: r.updated, error: r.error ?? null })
  revalidatePath(`/i/${slug}`, 'layout')
  if (r.error) return { error: r.error }
  const left = Object.values(r.skipped).reduce((n, x) => n + x, 0)
  return { message: `${r.read.toLocaleString('en-US')} people on the list: ${r.imported} added, ${r.updated} updated, ${r.unchanged} unchanged${left ? `, ${left} left out (no email or name)` : ''}${r.errors ? `, ${r.errors} rows with problems (see the import history)` : ''}.` }
}

export async function disconnectConstantContact(slug: string): Promise<{ error?: string }> {
  const a = await adminCtx(slug, { paid: false })
  if ('error' in a) return { error: a.error }
  const { ctx } = a
  const c = await prisma.institutionConstantContactConnection.findUnique({ where: { institutionId: ctx.institution.id }, select: { clientId: true, clientSecret: true, refreshToken: true } })
  if (c?.refreshToken) {
    // Best effort: end the sign-in at Constant Contact too. The college can also delete the app.
    try {
      await revoke({ clientId: c.clientId, clientSecret: decryptToken(c.clientSecret) }, decryptToken(c.refreshToken))
    } catch {
      // Already revoked: nothing to end.
    }
  }
  await prisma.institutionConstantContactConnection.deleteMany({ where: { institutionId: ctx.institution.id } })
  captureServerEvent(ctx.userId, 'he_constant_contact_disconnected', { institutionId: ctx.institution.id })
  await recordInstitutionAudit(ctx, 'crm.constant_contact_disconnected', { type: 'institution', id: ctx.institution.id })
  revalidatePath(`/i/${slug}`, 'layout')
  return {}
}
