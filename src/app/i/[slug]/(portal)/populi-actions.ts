'use server'

import { revalidatePath } from 'next/cache'
import { prisma } from '@/lib/prisma'
import { captureServerEvent } from '@/lib/posthog/server'
import { requireWorkspace } from '@/lib/higher-ed/access'
import { recordInstitutionAudit } from '@/lib/higher-ed/partner-audit'
import { institutionEntitlements } from '@/lib/plans/entitlements'
import { decryptToken, encryptToken } from '@/lib/security/token-crypto'
import { PopuliSession } from '@/lib/higher-ed/populi/client'
import { checkPopuliHost, isPopuliKey, rosterRecord, tagFilter } from '@/lib/higher-ed/populi/map'
import { syncPopuli } from '@/lib/higher-ed/populi/sync'

// Admin > Roster > Populi. Whole-institution settings.

async function adminCtx(slug: string, opts: { paid?: boolean } = { paid: true }) {
  const ctx = await requireWorkspace(slug, 'admin', { write: true })
  if (ctx.units?.length) return { error: 'Ask your institution admin: the Populi connection covers the whole institution.' } as const
  if (ctx.institution.isDemo) return { error: 'Demo colleges can’t connect a real Populi account.' } as const
  if (opts.paid && !institutionEntitlements({ plan: ctx.institution.plan }).crmExchange) return { error: 'The CRM exchange is on the paid plan.' } as const
  return { ctx } as const
}

export type PopuliFormState = { ok?: boolean; message?: string; error?: string; tags?: { id: string; name: string }[]; suggested?: string } | undefined

/**
 * Two steps in one form. Without a tag: checks the key and returns the school's tags (Alumni suggested). With one: reads
 * the first page of people with the tag, then saves. A blank key keeps the saved one.
 */
export async function connectPopuli(slug: string, _prev: PopuliFormState, formData: FormData): Promise<PopuliFormState> {
  const a = await adminCtx(slug)
  if ('error' in a) return { error: a.error }
  const { ctx } = a
  const field = (k: string) => String(formData.get(k) ?? '').trim()
  const h = checkPopuliHost(field('host'))
  if ('error' in h) return { error: h.error }
  const existing = await prisma.institutionPopuliConnection.findUnique({ where: { institutionId: ctx.institution.id }, select: { id: true, apiKey: true, host: true } })
  const key = field('apiKey') || (existing && existing.host === h.host ? decryptToken(existing.apiKey) : '')
  if (!key) return { error: 'Paste the API key (it starts with sk_).' }
  if (!isPopuliKey(key)) return { error: 'A Populi API key starts with sk_. Copy it again from Account & Settings, API.' }
  const session = new PopuliSession({ host: h.host, key })

  const tagId = field('tagId')
  let tags: { id: string; name: string }[]
  try {
    tags = await session.tags()
  } catch (e) {
    captureServerEvent(ctx.userId, 'he_populi_connect_failed', { institutionId: ctx.institution.id, step: 'credentials' })
    return { error: e instanceof Error ? e.message : 'Populi could not be reached.' }
  }
  if (!tagId) {
    if (!tags.length) return { error: 'The key works, but Populi has no tags to pick from. Tag the people to bring in (your alumni) first.' }
    return { tags, suggested: tags.find((t) => /^alumni$/i.test(t.name))?.id ?? '', message: 'Connected. Now pick the tag of the people to bring in.' }
  }
  const tag = tags.find((t) => t.id === tagId)
  if (!tag) return { error: 'That tag isn’t in Populi any more. Pick again.', tags }
  let firstPage = 0
  let withEmail = 0
  try {
    const first = await session.people(tagFilter(tag), 1).next()
    const rows: Record<string, unknown>[] = first.value ?? []
    firstPage = rows.length
    withEmail = rows.filter((r) => !('skip' in rosterRecord(r))).length
  } catch (e) {
    captureServerEvent(ctx.userId, 'he_populi_connect_failed', { institutionId: ctx.institution.id, step: 'people' })
    return { error: e instanceof Error ? e.message : 'Populi could not be reached.', tags }
  }
  if (!firstPage) return { error: `Nobody has the tag “${tag.name}”. Pick another tag.`, tags }
  if (!withEmail) return { error: `People with “${tag.name}” came back without a primary email the key can see. Check the key’s role can read contact details.`, tags }
  const data = { host: h.host, apiKey: encryptToken(key), tagId: tag.id, tagName: tag.name.slice(0, 200), connectedBy: ctx.email ?? ctx.userId, status: 'CONNECTED', lastError: null }
  if (existing) await prisma.institutionPopuliConnection.update({ where: { id: existing.id }, data })
  else await prisma.institutionPopuliConnection.create({ data: { ...data, institutionId: ctx.institution.id } })
  captureServerEvent(ctx.userId, 'he_populi_connected', { institutionId: ctx.institution.id, host: h.host, tag: tag.name, firstPageRows: firstPage, replaced: !!existing })
  await recordInstitutionAudit(ctx, existing ? 'crm.populi_updated' : 'crm.populi_connected', { type: 'institution', id: ctx.institution.id, detail: { host: h.host, tag: tag.name } })
  revalidatePath(`/i/${slug}`, 'layout')
  return { ok: true, message: `Connected to the people tagged “${tag.name}”. The first sync runs tonight, or press Sync now.` }
}

export async function syncPopuliNow(slug: string): Promise<{ error?: string; message?: string }> {
  const a = await adminCtx(slug)
  if ('error' in a) return { error: a.error }
  const { ctx } = a
  const r = await syncPopuli(ctx.institution.id, { createdBy: ctx.email ?? ctx.userId })
  captureServerEvent(ctx.userId, 'he_populi_synced', { institutionId: ctx.institution.id, trigger: 'manual', read: r.read, imported: r.imported, updated: r.updated, error: r.error ?? null })
  revalidatePath(`/i/${slug}`, 'layout')
  if (r.error) return { error: r.error }
  const left = Object.values(r.skipped).reduce((n, x) => n + x, 0)
  return { message: `${r.read.toLocaleString('en-US')} people with the tag: ${r.imported} added, ${r.updated} updated, ${r.unchanged} unchanged${left ? `, ${left} left out (deceased, private profile or no email)` : ''}${r.errors ? `, ${r.errors} rows with problems (see the import history)` : ''}.` }
}

export async function disconnectPopuli(slug: string): Promise<{ error?: string }> {
  const a = await adminCtx(slug, { paid: false })
  if ('error' in a) return { error: a.error }
  const { ctx } = a
  await prisma.institutionPopuliConnection.deleteMany({ where: { institutionId: ctx.institution.id } })
  captureServerEvent(ctx.userId, 'he_populi_disconnected', { institutionId: ctx.institution.id })
  await recordInstitutionAudit(ctx, 'crm.populi_disconnected', { type: 'institution', id: ctx.institution.id })
  revalidatePath(`/i/${slug}`, 'layout')
  return {}
}
