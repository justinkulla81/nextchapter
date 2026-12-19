'use server'

import { revalidatePath } from 'next/cache'
import type { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { captureServerEvent } from '@/lib/posthog/server'
import { requireWorkspace } from '@/lib/higher-ed/access'
import { recordInstitutionAudit } from '@/lib/higher-ed/partner-audit'
import { institutionEntitlements } from '@/lib/plans/entitlements'
import { syncInstitution } from '@/lib/higher-ed/blackbaud/sync'
import { pushBlockedReason, readSettings } from '@/lib/higher-ed/blackbaud/settings'

// Admin > Roster > Raiser's Edge NXT. Whole-institution settings: a school or department admin cannot change them.

async function adminCtx(slug: string, opts: { paid?: boolean } = { paid: true }) {
  const ctx = await requireWorkspace(slug, 'admin', { write: true })
  if (ctx.units?.length) return { error: 'Ask your institution admin: the Raiser’s Edge connection covers the whole institution.' } as const
  if (opts.paid && !institutionEntitlements({ plan: ctx.institution.plan }).crmExchange) return { error: 'The CRM exchange is on the paid plan.' } as const
  return { ctx } as const
}

export type BlackbaudFormState = { ok?: boolean; message?: string; error?: string } | undefined

export async function saveBlackbaudSettings(slug: string, _prev: BlackbaudFormState, formData: FormData): Promise<BlackbaudFormState> {
  const a = await adminCtx(slug)
  if ('error' in a) return { error: a.error }
  const { ctx } = a
  const conn = await prisma.institutionCrmConnection.findUnique({ where: { institutionId: ctx.institution.id }, select: { id: true, settings: true } })
  if (!conn) return { error: 'Connect Raiser’s Edge first.' }
  const next = readSettings({
    importRoster: formData.get('importRoster') === 'on',
    importGifts: formData.get('importGifts') === 'on',
    pushOn: formData.get('pushOn') === 'on',
    noteType: String(formData.get('noteType') ?? ''),
    solicitCode: String(formData.get('solicitCode') ?? ''),
  })
  const blocked = next.pushOn ? pushBlockedReason(next) : null
  if (blocked) return { error: blocked }
  const before = readSettings(conn.settings)
  await prisma.institutionCrmConnection.update({ where: { id: conn.id }, data: { settings: next as unknown as Prisma.InputJsonValue } })
  captureServerEvent(ctx.userId, 'he_blackbaud_settings_saved', { institutionId: ctx.institution.id, ...next, pushTurnedOn: next.pushOn && !before.pushOn })
  await recordInstitutionAudit(ctx, 'crm.blackbaud_settings', { type: 'institution', id: ctx.institution.id, detail: next as unknown as Prisma.InputJsonObject })
  revalidatePath(`/i/${slug}`, 'layout')
  return { ok: true, message: next.pushOn ? 'Saved. Career updates go to Raiser’s Edge with tonight’s sync.' : 'Saved.' }
}

export async function syncBlackbaudNow(slug: string): Promise<{ error?: string; message?: string }> {
  const a = await adminCtx(slug)
  if ('error' in a) return { error: a.error }
  const { ctx } = a
  const r = await syncInstitution(ctx.institution.id, { createdBy: ctx.email ?? ctx.userId })
  captureServerEvent(ctx.userId, 'he_blackbaud_synced', {
    institutionId: ctx.institution.id,
    trigger: 'manual',
    rosterImported: r.roster?.imported ?? 0,
    rosterUpdated: r.roster?.updated ?? 0,
    giftsImported: r.gifts?.imported ?? 0,
    notesWritten: r.push?.notes ?? 0,
    error: r.error ?? null,
  })
  revalidatePath(`/i/${slug}`, 'layout')
  if (r.error) return { error: r.error }
  const parts = [
    r.roster && `${r.roster.imported} people added, ${r.roster.updated} updated`,
    r.gifts && `${r.gifts.imported} gifts added`,
    r.push && (r.push.notes || r.push.solicitAdded || r.push.solicitRemoved) && `${r.push.notes} career notes and ${r.push.solicitAdded + r.push.solicitRemoved} solicit-code changes written to Raiser’s Edge`,
  ].filter(Boolean)
  const more = r.roster?.truncated || r.gifts?.truncated || r.push?.capped ? ' More is waiting: the next sync carries on.' : ''
  return { message: `${parts.length ? parts.join('; ') : 'Nothing new'}.${more}` }
}

// Removes the stored tokens and what the sync recorded. Roster, gifts and anything already written to Raiser's Edge stay.
export async function disconnectBlackbaud(slug: string): Promise<{ error?: string }> {
  // Disconnecting is always allowed, on any plan.
  const a = await adminCtx(slug, { paid: false })
  if ('error' in a) return { error: a.error }
  const { ctx } = a
  await prisma.institutionCrmConnection.deleteMany({ where: { institutionId: ctx.institution.id } })
  captureServerEvent(ctx.userId, 'he_blackbaud_disconnected', { institutionId: ctx.institution.id })
  await recordInstitutionAudit(ctx, 'crm.blackbaud_disconnected', { type: 'institution', id: ctx.institution.id })
  revalidatePath(`/i/${slug}`, 'layout')
  return {}
}
