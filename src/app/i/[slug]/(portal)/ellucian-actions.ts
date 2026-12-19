'use server'

import { revalidatePath } from 'next/cache'
import type { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { captureServerEvent } from '@/lib/posthog/server'
import { requireWorkspace } from '@/lib/higher-ed/access'
import { recordInstitutionAudit } from '@/lib/higher-ed/partner-audit'
import { institutionEntitlements } from '@/lib/plans/entitlements'
import { decryptToken, encryptToken } from '@/lib/security/token-crypto'
import { isRegion } from '@/lib/higher-ed/ellucian/client'
import { readSettings } from '@/lib/higher-ed/ellucian/settings'
import { checkGifts, syncEllucian, testConnection } from '@/lib/higher-ed/ellucian/sync'

// Admin > Roster > Ellucian (Banner or Colleague through Ethos). Whole-institution settings.

async function adminCtx(slug: string, opts: { paid?: boolean } = { paid: true }) {
  const ctx = await requireWorkspace(slug, 'admin', { write: true })
  if (ctx.units?.length) return { error: 'Ask your institution admin: the Ellucian connection covers the whole institution.' } as const
  if (ctx.institution.isDemo) return { error: 'Demo colleges can’t connect a real Banner or Colleague.' } as const
  if (opts.paid && !institutionEntitlements({ plan: ctx.institution.plan }).crmExchange) return { error: 'The CRM exchange is on the paid plan.' } as const
  return { ctx } as const
}

export type EllucianFormState = { ok?: boolean; message?: string; error?: string } | undefined

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Saves (or replaces) the key, after checking it with Ethos. A blank key keeps the saved one. */
export async function connectEllucian(slug: string, _prev: EllucianFormState, formData: FormData): Promise<EllucianFormState> {
  const a = await adminCtx(slug)
  if ('error' in a) return { error: a.error }
  const { ctx } = a
  const field = (k: string) => String(formData.get(k) ?? '').trim()
  const region = field('region')
  const system = field('system')
  if (!isRegion(region)) return { error: 'Pick where your Ethos tenant is.' }
  if (system !== 'BANNER' && system !== 'COLLEAGUE') return { error: 'Pick Banner or Colleague.' }
  const personFilter = field('personFilter') || null
  if (personFilter && !GUID.test(personFilter)) return { error: 'The person filter is a GUID like 1a2b3c4d-0000-1111-2222-333344445555. Copy it from Ethos.' }
  if (system === 'BANNER' && !personFilter) return { error: 'Banner needs a person filter: Ethos can’t list Banner people by role. Ask your Banner team for the alumni population’s filter GUID.' }
  const existing = await prisma.institutionEllucianConnection.findUnique({ where: { institutionId: ctx.institution.id }, select: { id: true, apiKey: true } })
  const apiKey = field('apiKey') || (existing ? decryptToken(existing.apiKey) : '')
  if (!apiKey) return { error: 'Paste the Ethos application’s API key.' }

  const t = await testConnection({ region, system, apiKey, personFilter })
  if ('error' in t) {
    captureServerEvent(ctx.userId, 'he_ellucian_connect_failed', { institutionId: ctx.institution.id, region, system })
    return { error: t.error }
  }
  const data = { region, system, personFilter, apiKey: encryptToken(apiKey), connectedBy: ctx.email ?? ctx.userId, status: 'CONNECTED', lastError: null, cursor: { phase: 'persons', offset: 0 } as Prisma.InputJsonValue }
  if (existing) await prisma.institutionEllucianConnection.update({ where: { id: existing.id }, data })
  else await prisma.institutionEllucianConnection.create({ data: { ...data, institutionId: ctx.institution.id } })
  captureServerEvent(ctx.userId, 'he_ellucian_connected', { institutionId: ctx.institution.id, region, system, hasPersonFilter: !!personFilter, people: t.people, replaced: !!existing })
  await recordInstitutionAudit(ctx, existing ? 'crm.ellucian_updated' : 'crm.ellucian_connected', { type: 'institution', id: ctx.institution.id, detail: { region, system, personFilter: !!personFilter } })
  revalidatePath(`/i/${slug}`, 'layout')
  const who = t.people !== null ? ` Ethos lists ${t.people.toLocaleString('en-US')} people to read.` : ''
  return { ok: true, message: `Connected to ${system === 'BANNER' ? 'Banner' : 'Colleague'}.${who} The first sync runs tonight, or press Sync now.` }
}

export async function saveEllucianSettings(slug: string, _prev: EllucianFormState, formData: FormData): Promise<EllucianFormState> {
  const a = await adminCtx(slug)
  if ('error' in a) return { error: a.error }
  const { ctx } = a
  const conn = await prisma.institutionEllucianConnection.findUnique({ where: { institutionId: ctx.institution.id }, select: { id: true, system: true } })
  if (!conn) return { error: 'Connect Banner or Colleague first.' }
  const next = readSettings({ includeStudents: formData.get('includeStudents') === 'on', includeGifts: formData.get('includeGifts') === 'on' })
  // Gifts are saved on either way (the college may grant Read later), but the admin hears now whether Ethos serves them.
  const gifts = next.includeGifts ? await checkGifts(ctx.institution.id) : null
  await prisma.institutionEllucianConnection.update({ where: { id: conn.id }, data: { settings: next as unknown as Prisma.InputJsonValue } })
  captureServerEvent(ctx.userId, 'he_ellucian_settings_saved', { institutionId: ctx.institution.id, system: conn.system, ...next, giftsAvailable: gifts ? !('error' in gifts) : null })
  await recordInstitutionAudit(ctx, 'crm.ellucian_settings', { type: 'institution', id: ctx.institution.id, detail: next as unknown as Prisma.InputJsonObject })
  revalidatePath(`/i/${slug}`, 'layout')
  if (gifts && 'error' in gifts) return { error: `Saved, but gifts can’t be read yet: ${gifts.error}` }
  const advancement = conn.system === 'BANNER' ? 'Banner Advancement' : 'Colleague Advancement'
  if (gifts) return { ok: true, message: `Saved. Ethos serves gifts${gifts.total !== null ? ` (${gifts.total.toLocaleString('en-US')} to read)` : ''}: they come in from ${advancement} after the people and degrees in the next sync.` }
  return { ok: true, message: 'Saved.' }
}

export async function syncEllucianNow(slug: string): Promise<{ error?: string; message?: string }> {
  const a = await adminCtx(slug)
  if ('error' in a) return { error: a.error }
  const { ctx } = a
  const r = await syncEllucian(ctx.institution.id, { deadline: Date.now() + 120_000, createdBy: ctx.email ?? ctx.userId })
  captureServerEvent(ctx.userId, 'he_ellucian_synced', { institutionId: ctx.institution.id, trigger: 'manual', read: r.read, imported: r.imported, updated: r.updated, degrees: r.degrees, gifts: r.gifts, giftsUnavailable: !!r.giftsUnavailable, passDone: r.passDone, error: r.error ?? null })
  revalidatePath(`/i/${slug}`, 'layout')
  if (r.error && !r.read) return { error: r.error }
  const msg = `${r.read.toLocaleString('en-US')} records read: ${r.imported} people added, ${r.updated} updated, ${r.degrees} degrees filled in${r.gifts ? `, ${r.gifts} gifts added` : ''}.${r.giftsUnavailable ? ` Gifts weren’t read: ${r.giftsUnavailable}` : ''}`
  const more = r.passDone ? ' Everyone has been read.' : ' More is waiting: the next sync carries on where this one stopped.'
  return r.error ? { error: `${msg} Then it stopped: ${r.error}` } : { message: msg + more }
}

export async function disconnectEllucian(slug: string): Promise<{ error?: string }> {
  const a = await adminCtx(slug, { paid: false })
  if ('error' in a) return { error: a.error }
  const { ctx } = a
  await prisma.institutionEllucianConnection.deleteMany({ where: { institutionId: ctx.institution.id } })
  captureServerEvent(ctx.userId, 'he_ellucian_disconnected', { institutionId: ctx.institution.id })
  await recordInstitutionAudit(ctx, 'crm.ellucian_disconnected', { type: 'institution', id: ctx.institution.id })
  revalidatePath(`/i/${slug}`, 'layout')
  return {}
}
