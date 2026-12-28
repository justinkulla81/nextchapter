'use server'

// Talent Hub › Newcomer welcome: staff add, edit, reorder, publish, remove and import the incentives and resources shown on the
// organization's welcome page (/i/<slug>/newcomers), add suggestions from our data, and answer movers' introduction requests.
// Any Talent Hub seat that can write. Every change is audited.

import { revalidatePath } from 'next/cache'
import { prisma } from '@/lib/prisma'
import { requireWorkspace } from '@/lib/higher-ed/access'
import { captureServerEvent } from '@/lib/posthog/server'
import { recordInstitutionAudit } from '@/lib/higher-ed/partner-audit'
import { LIMITS, moveItem, parseNewcomerCsv, validateItem } from '@/lib/newcomers/core'
import { NEWCOMERS_OFF_MESSAGE, isMissingTable, newcomerSuggestions } from '@/lib/newcomers/store'

export type NewcomerResult = { ok: boolean; message: string }

async function staff(slug: string) {
  return requireWorkspace(slug, 'hub', { write: true })
}

const done = (slug: string) => {
  revalidatePath(`/i/${slug}`, 'layout')
}

async function guard(fn: () => Promise<NewcomerResult>): Promise<NewcomerResult> {
  try {
    return await fn()
  } catch (err) {
    if (isMissingTable(err)) return { ok: false, message: NEWCOMERS_OFF_MESSAGE }
    throw err
  }
}

const toDate = (d: string | null) => (d ? new Date(`${d}T00:00:00Z`) : null)

export async function addNewcomerItemAction(slug: string, raw: Record<string, unknown>): Promise<NewcomerResult> {
  const ctx = await staff(slug)
  const v = validateItem(raw)
  if (!v.ok) return { ok: false, message: v.error }
  return guard(async () => {
    const institutionId = ctx.institution.id
    const count = await prisma.newcomerResource.count({ where: { institutionId } })
    if (count >= LIMITS.items) return { ok: false, message: `The list holds ${LIMITS.items} items. Remove one you no longer show to add another.` }
    const last = await prisma.newcomerResource.findFirst({ where: { institutionId }, orderBy: { position: 'desc' }, select: { position: true } })
    const row = await prisma.newcomerResource.create({
      data: { ...v.value, verifiedOn: toDate(v.value.verifiedOn), institutionId, position: (last?.position ?? -1) + 1, createdBy: ctx.userId },
      select: { id: true },
    })
    captureServerEvent(ctx.userId, 'newcomer_incentive_added', { orgId: institutionId, itemId: row.id, kind: v.value.kind, level: v.value.level, active: v.value.active, source: 'staff', acceptsApplications: v.value.acceptsApplications, workTrack: v.value.workTrack })
    if (v.value.active) captureServerEvent(ctx.userId, 'newcomer_incentive_published', { orgId: institutionId, itemId: row.id, published: true, suggested: false })
    await recordInstitutionAudit(ctx, 'newcomer.item_added', { type: 'newcomer_resource', id: row.id, detail: { title: v.value.title } })
    done(slug)
    return { ok: true, message: v.value.active ? `Added "${v.value.title}". It is on your welcome page.` : `Added "${v.value.title}". Turn it on to show it on your welcome page.` }
  })
}

export async function updateNewcomerItemAction(slug: string, id: string, raw: Record<string, unknown>): Promise<NewcomerResult> {
  const ctx = await staff(slug)
  const v = validateItem(raw)
  if (!v.ok) return { ok: false, message: v.error }
  return guard(async () => {
    const before = await prisma.newcomerResource.findFirst({ where: { id, institutionId: ctx.institution.id }, select: { active: true, suggested: true } })
    if (!before) return { ok: false, message: 'That item is no longer on the list. Reload the page.' }
    // Editing a suggestion is checking it: it stops being "suggested" once staff save it.
    await prisma.newcomerResource.update({ where: { id }, data: { ...v.value, verifiedOn: toDate(v.value.verifiedOn), suggested: false } })
    if (before.active !== v.value.active) captureServerEvent(ctx.userId, 'newcomer_incentive_published', { orgId: ctx.institution.id, itemId: id, published: v.value.active, suggested: before.suggested })
    captureServerEvent(ctx.userId, 'newcomer_incentive_edited', { orgId: ctx.institution.id, itemId: id, kind: v.value.kind, level: v.value.level, acceptsApplications: v.value.acceptsApplications, workTrack: v.value.workTrack, housing: v.value.housing, fields: v.value.fields })
    await recordInstitutionAudit(ctx, 'newcomer.item_edited', { type: 'newcomer_resource', id, detail: { title: v.value.title } })
    done(slug)
    return { ok: true, message: `Saved "${v.value.title}".` }
  })
}

export async function setNewcomerItemActiveAction(slug: string, id: string, active: boolean): Promise<NewcomerResult> {
  const ctx = await staff(slug)
  return guard(async () => {
    const row = await prisma.newcomerResource.findFirst({ where: { id, institutionId: ctx.institution.id }, select: { title: true, suggested: true } })
    if (!row) return { ok: false, message: 'That item is no longer on the list. Reload the page.' }
    await prisma.newcomerResource.update({ where: { id }, data: { active, ...(active ? { suggested: false } : {}) } })
    captureServerEvent(ctx.userId, 'newcomer_incentive_published', { orgId: ctx.institution.id, itemId: id, published: active, suggested: row.suggested })
    await recordInstitutionAudit(ctx, active ? 'newcomer.item_published' : 'newcomer.item_unpublished', { type: 'newcomer_resource', id })
    done(slug)
    return { ok: true, message: active ? `"${row.title}" is on your welcome page.` : `"${row.title}" is hidden from your welcome page.` }
  })
}

export async function moveNewcomerItemAction(slug: string, id: string, dir: 'up' | 'down'): Promise<NewcomerResult> {
  const ctx = await staff(slug)
  return guard(async () => {
    const items = await prisma.newcomerResource.findMany({ where: { institutionId: ctx.institution.id }, select: { id: true, position: true, title: true }, take: LIMITS.items })
    const writes = moveItem(items, id, dir)
    if (!writes.length) return { ok: true, message: dir === 'up' ? 'Already first.' : 'Already last.' }
    await prisma.$transaction(writes.map((w) => prisma.newcomerResource.update({ where: { id: w.id }, data: { position: w.position } })))
    captureServerEvent(ctx.userId, 'newcomer_incentive_moved', { orgId: ctx.institution.id, itemId: id, dir })
    done(slug)
    return { ok: true, message: 'Moved.' }
  })
}

/** Removing is confirmed in the browser first (two steps); this is the second. */
export async function removeNewcomerItemAction(slug: string, id: string): Promise<NewcomerResult> {
  const ctx = await staff(slug)
  return guard(async () => {
    const r = await prisma.newcomerResource.deleteMany({ where: { id, institutionId: ctx.institution.id } })
    if (!r.count) return { ok: false, message: 'That item is no longer on the list. Reload the page.' }
    captureServerEvent(ctx.userId, 'newcomer_incentive_removed', { orgId: ctx.institution.id, itemId: id })
    await recordInstitutionAudit(ctx, 'newcomer.item_removed', { type: 'newcomer_resource', id })
    done(slug)
    return { ok: true, message: 'Removed.' }
  })
}

export async function importNewcomerCsvAction(slug: string, text: string): Promise<NewcomerResult & { errors?: { row: number; error: string }[] }> {
  const ctx = await staff(slug)
  if (text.length > 500_000) return { ok: false, message: 'That file is over 500 KB. Split it into smaller files.' }
  const parsed = parseNewcomerCsv(text)
  if (!parsed.items.length) return { ok: false, message: parsed.errors[0]?.error ?? 'No rows to add.', errors: parsed.errors }
  const r = await guard(async () => {
    const institutionId = ctx.institution.id
    const count = await prisma.newcomerResource.count({ where: { institutionId } })
    const room = LIMITS.items - count
    if (room <= 0) return { ok: false, message: `The list holds ${LIMITS.items} items. Remove some before importing.` }
    const take = parsed.items.slice(0, room)
    const last = await prisma.newcomerResource.findFirst({ where: { institutionId }, orderBy: { position: 'desc' }, select: { position: true } })
    const start = (last?.position ?? -1) + 1
    await prisma.newcomerResource.createMany({
      data: take.map((v, i) => ({ ...v, verifiedOn: toDate(v.verifiedOn), institutionId, position: start + i, createdBy: ctx.userId })),
    })
    const published = take.filter((v) => v.active).length
    captureServerEvent(ctx.userId, 'newcomer_incentives_imported', { orgId: institutionId, added: take.length, published, skipped: parsed.items.length - take.length, errorRows: parsed.errors.length })
    await recordInstitutionAudit(ctx, 'newcomer.csv_imported', { type: 'institution', id: institutionId, detail: { added: take.length, errorRows: parsed.errors.length } })
    done(slug)
    const left = parsed.items.length - take.length
    return {
      ok: true,
      message: `Added ${take.length} ${take.length === 1 ? 'item' : 'items'}${published ? `, ${published} on your welcome page` : ', all hidden until you turn them on'}.${left ? ` ${left} did not fit: the list holds ${LIMITS.items}.` : ''}${parsed.errors.length ? ` ${parsed.errors.length} ${parsed.errors.length === 1 ? 'row was' : 'rows were'} skipped (below).` : ''}`,
    }
  })
  return { ...r, errors: parsed.errors }
}

/** Adds every suggestion for the region that is not on the list yet, all unpublished and marked suggested. */
export async function addNewcomerSuggestionsAction(slug: string): Promise<NewcomerResult> {
  const ctx = await staff(slug)
  return guard(async () => {
    const institutionId = ctx.institution.id
    const inst = await prisma.institution.findUnique({ where: { id: institutionId }, select: { id: true, profile: true, enabledFeatures: true } })
    if (!inst) return { ok: false, message: 'Reload the page and try again.' }
    const have = await prisma.newcomerResource.findMany({ where: { institutionId }, select: { source: true, position: true }, take: LIMITS.items })
    const suggestions = (await newcomerSuggestions(inst, have)).slice(0, Math.max(0, LIMITS.items - have.length))
    if (!suggestions.length) return { ok: true, message: 'Nothing new to suggest for your region. Add your own items or import a CSV.' }
    const start = have.reduce((m, h) => Math.max(m, h.position), -1) + 1
    const r = await prisma.newcomerResource.createMany({
      data: suggestions.map((s, i) => ({ ...s, verifiedOn: null, active: false, suggested: true, institutionId, position: start + i, createdBy: ctx.userId })),
      skipDuplicates: true,
    })
    for (const s of suggestions) captureServerEvent(ctx.userId, 'newcomer_incentive_added', { orgId: institutionId, kind: s.kind, level: s.level, active: false, source: s.source.split(':')[0], suggested: true })
    await recordInstitutionAudit(ctx, 'newcomer.suggestions_added', { type: 'institution', id: institutionId, detail: { added: r.count } })
    done(slug)
    return { ok: true, message: `Added ${r.count} ${r.count === 1 ? 'suggestion' : 'suggestions'}, all hidden. Check each on its own page, then turn it on.` }
  })
}

export async function answerIntroRequestAction(slug: string, id: string): Promise<NewcomerResult> {
  const ctx = await staff(slug)
  return guard(async () => {
    const r = await prisma.newcomerIntroRequest.updateMany({ where: { id, institutionId: ctx.institution.id, status: 'OPEN' }, data: { status: 'ANSWERED', answeredBy: ctx.userId, answeredAt: new Date() } })
    if (!r.count) return { ok: false, message: 'Someone on your team already marked it answered. Reload the page.' }
    captureServerEvent(ctx.userId, 'newcomer_intro_answered', { orgId: ctx.institution.id, requestId: id })
    await recordInstitutionAudit(ctx, 'newcomer.intro_answered', { type: 'newcomer_intro_request', id })
    done(slug)
    return { ok: true, message: 'Marked answered.' }
  })
}
