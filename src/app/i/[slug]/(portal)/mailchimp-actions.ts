'use server'

import { revalidatePath } from 'next/cache'
import { prisma } from '@/lib/prisma'
import { captureServerEvent } from '@/lib/posthog/server'
import { requireWorkspace } from '@/lib/higher-ed/access'
import { recordInstitutionAudit } from '@/lib/higher-ed/partner-audit'
import { institutionEntitlements } from '@/lib/plans/entitlements'
import { decryptToken, encryptToken } from '@/lib/security/token-crypto'
import { MailchimpSession } from '@/lib/higher-ed/mailchimp/client'
import { dataCenter, rosterRecord, type MailchimpMember } from '@/lib/higher-ed/mailchimp/map'
import { syncMailchimp } from '@/lib/higher-ed/mailchimp/sync'

// Admin > Roster > Mailchimp. Whole-institution settings.

async function adminCtx(slug: string, opts: { paid?: boolean } = { paid: true }) {
  const ctx = await requireWorkspace(slug, 'admin', { write: true })
  if (ctx.units?.length) return { error: 'Ask your institution admin: the Mailchimp connection covers the whole institution.' } as const
  if (ctx.institution.isDemo) return { error: 'Demo colleges can’t connect a real Mailchimp.' } as const
  if (opts.paid && !institutionEntitlements({ plan: ctx.institution.plan }).crmExchange) return { error: 'The CRM exchange is on the paid plan.' } as const
  return { ctx } as const
}

export type MailchimpFormState = { ok?: boolean; message?: string; error?: string; audiences?: { id: string; name: string }[]; suggested?: string } | undefined

/**
 * Two steps in one form. Without an audience: checks the key and lists the audiences. With one: reads its first page
 * of members, then saves. A blank key keeps the saved one.
 */
export async function connectMailchimp(slug: string, _prev: MailchimpFormState, formData: FormData): Promise<MailchimpFormState> {
  const a = await adminCtx(slug)
  if ('error' in a) return { error: a.error }
  const { ctx } = a
  const field = (k: string) => String(formData.get(k) ?? '').trim()
  const affiliation = field('affiliation') === 'STUDENT' ? 'STUDENT' : 'ALUM'
  const existing = await prisma.institutionMailchimpConnection.findUnique({ where: { institutionId: ctx.institution.id }, select: { id: true, apiKey: true } })
  const key = field('apiKey') || (existing ? decryptToken(existing.apiKey) : '')
  if (!key) return { error: 'Paste the API key (Profile, Extras, API keys). Mailchimp shows it once, when it is made.' }
  const dc = dataCenter(key)
  if (!dc) return { error: 'That isn’t a Mailchimp API key. It looks like 32 letters and digits, a dash, and a code such as us6.' }
  const session = new MailchimpSession(key)

  let audiences: { id: string; name: string; members: number }[]
  try {
    audiences = await session.audiences()
  } catch (e) {
    captureServerEvent(ctx.userId, 'he_mailchimp_connect_failed', { institutionId: ctx.institution.id, step: 'key' })
    return { error: e instanceof Error ? e.message : 'Mailchimp could not be reached.' }
  }
  const choices = audiences.map((x) => ({ id: x.id, name: `${x.name} (${x.members.toLocaleString('en-US')})` }))
  if (!audiences.length) return { error: 'The key works, but the account has no audiences.' }
  const listId = field('listId')
  if (!listId) {
    return { audiences: choices, suggested: audiences.find((x) => /alum/i.test(x.name))?.id ?? (audiences.length === 1 ? audiences[0].id : ''), message: 'The key works. Now pick the audience to bring in.' }
  }
  const list = audiences.find((x) => x.id === listId)
  if (!list) return { error: 'That audience isn’t in the account any more. Pick another.', audiences: choices }
  let firstPage = 0
  let usable = 0
  let idField: string | null = null
  try {
    const map = await session.fieldMap(list.id)
    idField = map.studentId
    const first = await session.members(list.id).next()
    const members: MailchimpMember[] = first.value ?? []
    firstPage = members.length
    usable = members.filter((m) => !('skip' in rosterRecord(m, map, affiliation))).length
  } catch (e) {
    captureServerEvent(ctx.userId, 'he_mailchimp_connect_failed', { institutionId: ctx.institution.id, step: 'members' })
    return { error: e instanceof Error ? e.message : 'Mailchimp could not be reached.', audiences: choices }
  }
  if (!firstPage) return { error: `“${list.name}” has no members. Pick another audience.`, audiences: choices }
  if (!usable) return { error: `The members of “${list.name}” have no first and last name. Add them to the audience’s First Name and Last Name fields.`, audiences: choices }
  const data = { apiKey: encryptToken(key), dataCenter: dc, listId: list.id, listName: list.name, affiliation, connectedBy: ctx.email ?? ctx.userId, status: 'CONNECTED', lastError: null }
  if (existing) await prisma.institutionMailchimpConnection.update({ where: { id: existing.id }, data })
  else await prisma.institutionMailchimpConnection.create({ data: { ...data, institutionId: ctx.institution.id } })
  captureServerEvent(ctx.userId, 'he_mailchimp_connected', { institutionId: ctx.institution.id, listId: list.id, members: list.members, hasStudentIdField: !!idField, affiliation, replaced: !!existing })
  await recordInstitutionAudit(ctx, existing ? 'crm.mailchimp_updated' : 'crm.mailchimp_connected', { type: 'institution', id: ctx.institution.id, detail: { audience: list.name, affiliation } })
  revalidatePath(`/i/${slug}`, 'layout')
  const idNote = idField ? ` The ${idField} field is used as the student ID.` : ' The audience has no student ID field, so people are matched by their Mailchimp record.'
  return { ok: true, message: `Connected to “${list.name}”.${idNote} The first sync runs tonight, or press Sync now.` }
}

export async function syncMailchimpNow(slug: string): Promise<{ error?: string; message?: string }> {
  const a = await adminCtx(slug)
  if ('error' in a) return { error: a.error }
  const { ctx } = a
  const r = await syncMailchimp(ctx.institution.id, { createdBy: ctx.email ?? ctx.userId })
  captureServerEvent(ctx.userId, 'he_mailchimp_synced', { institutionId: ctx.institution.id, trigger: 'manual', read: r.read, imported: r.imported, updated: r.updated, error: r.error ?? null })
  revalidatePath(`/i/${slug}`, 'layout')
  if (r.error) return { error: r.error }
  const left = Object.values(r.skipped).reduce((n, x) => n + x, 0)
  return { message: `${r.read.toLocaleString('en-US')} people in the audience: ${r.imported} added, ${r.updated} updated, ${r.unchanged} unchanged${left ? `, ${left} left out (bounced or archived, or no email or name)` : ''}${r.errors ? `, ${r.errors} rows with problems (see the import history)` : ''}.` }
}

export async function disconnectMailchimp(slug: string): Promise<{ error?: string }> {
  const a = await adminCtx(slug, { paid: false })
  if ('error' in a) return { error: a.error }
  const { ctx } = a
  await prisma.institutionMailchimpConnection.deleteMany({ where: { institutionId: ctx.institution.id } })
  captureServerEvent(ctx.userId, 'he_mailchimp_disconnected', { institutionId: ctx.institution.id })
  await recordInstitutionAudit(ctx, 'crm.mailchimp_disconnected', { type: 'institution', id: ctx.institution.id })
  revalidatePath(`/i/${slug}`, 'layout')
  return {}
}
