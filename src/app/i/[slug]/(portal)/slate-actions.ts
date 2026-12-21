'use server'

import { revalidatePath } from 'next/cache'
import type { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { captureServerEvent } from '@/lib/posthog/server'
import { requireWorkspace } from '@/lib/higher-ed/access'
import { recordInstitutionAudit } from '@/lib/higher-ed/partner-audit'
import { institutionEntitlements } from '@/lib/plans/entitlements'
import { decryptToken, encryptToken } from '@/lib/security/token-crypto'
import { checkSlateUrl } from '@/lib/higher-ed/slate/map'
import { readSettings } from '@/lib/higher-ed/slate/settings'
import { syncSlate, testQuery } from '@/lib/higher-ed/slate/sync'

// Admin > Roster > Slate. Whole-institution settings: a school or department admin cannot change them.

async function adminCtx(slug: string, opts: { paid?: boolean } = { paid: true }) {
  const ctx = await requireWorkspace(slug, 'admin', { write: true })
  if (ctx.units?.length) return { error: 'Ask your institution admin: the Slate connection covers the whole institution.' } as const
  if (ctx.institution.isDemo) return { error: 'Demo colleges can’t connect a real Slate database.' } as const
  if (opts.paid && !institutionEntitlements({ plan: ctx.institution.plan }).crmExchange) return { error: 'The CRM exchange is on the paid plan.' } as const
  return { ctx } as const
}

export type SlateFormState = { ok?: boolean; message?: string; error?: string } | undefined

/** Saves (or replaces) the addresses and login, after checking them against Slate. A blank password keeps the saved one. */
export async function connectSlate(slug: string, _prev: SlateFormState, formData: FormData): Promise<SlateFormState> {
  const a = await adminCtx(slug)
  if ('error' in a) return { error: a.error }
  const { ctx } = a
  const field = (k: string) => String(formData.get(k) ?? '').trim()
  const existing = await prisma.institutionSlateConnection.findUnique({ where: { institutionId: ctx.institution.id }, select: { id: true, host: true, password: true } })

  const roster = checkSlateUrl(field('rosterUrl'), 'query')
  if ('error' in roster) return { error: roster.error }
  const gifts = field('giftsUrl') ? checkSlateUrl(field('giftsUrl'), 'query') : null
  if (gifts && 'error' in gifts) return { error: `Gifts: ${gifts.error}` }
  const upload = field('importUrl') ? checkSlateUrl(field('importUrl'), 'import') : null
  if (upload && 'error' in upload) return { error: upload.error }
  for (const u of [gifts, upload]) {
    if (u && 'host' in u && u.host !== roster.host) return { error: `Every address must be on your Slate host, ${roster.host}. ${u.host} is not.` }
  }
  const username = field('username')
  const password = field('password') || (existing && existing.host === roster.host ? decryptToken(existing.password) : '')
  if (!username) return { error: 'Enter the service account’s username.' }
  if (!password) return { error: 'Enter the service account’s password.' }

  const login = { username, password }
  const fail = (error: string, step: string) => {
    captureServerEvent(ctx.userId, 'he_slate_connect_failed', { institutionId: ctx.institution.id, host: roster.host, step })
    return { error }
  }
  const r = await testQuery(roster.url, login, 'roster')
  if ('error' in r) return fail(r.error, 'roster')
  const g = gifts && 'url' in gifts ? await testQuery(gifts.url, login, 'gifts') : null
  if (g && 'error' in g) return fail(`Gifts: ${g.error}`, 'gifts')

  const data = {
    host: roster.host,
    rosterUrl: encryptToken(roster.url),
    giftsUrl: gifts && 'url' in gifts ? encryptToken(gifts.url) : null,
    importUrl: upload && 'url' in upload ? encryptToken(upload.url) : null,
    username: encryptToken(username),
    password: encryptToken(password),
    connectedBy: ctx.email ?? ctx.userId,
    status: 'CONNECTED',
    lastError: null,
  }
  if (existing) {
    // A different Slate database: what was sent to the old one says nothing about the new one.
    if (existing.host !== roster.host) await prisma.institutionSlatePush.deleteMany({ where: { connectionId: existing.id } })
    await prisma.institutionSlateConnection.update({ where: { id: existing.id }, data })
  } else {
    await prisma.institutionSlateConnection.create({ data: { ...data, institutionId: ctx.institution.id } })
  }
  captureServerEvent(ctx.userId, 'he_slate_connected', { institutionId: ctx.institution.id, host: roster.host, rosterRows: r.rows, giftsRows: g && 'rows' in g ? g.rows : null, hasUpload: !!data.importUrl, replaced: !!existing })
  await recordInstitutionAudit(ctx, existing ? 'crm.slate_updated' : 'crm.slate_connected', { type: 'institution', id: ctx.institution.id, detail: { host: roster.host, gifts: !!data.giftsUrl, upload: !!data.importUrl } })
  revalidatePath(`/i/${slug}`, 'layout')
  return { ok: true, message: `Connected to ${roster.host}. The roster query returned ${r.rows.toLocaleString('en-US')} people. The first sync runs tonight, or press Sync now.` }
}

export async function saveSlateSettings(slug: string, _prev: SlateFormState, formData: FormData): Promise<SlateFormState> {
  const a = await adminCtx(slug)
  if ('error' in a) return { error: a.error }
  const { ctx } = a
  const conn = await prisma.institutionSlateConnection.findUnique({ where: { institutionId: ctx.institution.id }, select: { id: true, settings: true, importUrl: true, giftsUrl: true } })
  if (!conn) return { error: 'Connect Slate first.' }
  const next = readSettings({ importRoster: formData.get('importRoster') === 'on', importGifts: formData.get('importGifts') === 'on', pushOn: formData.get('pushOn') === 'on' })
  if (next.pushOn && !conn.importUrl) return { error: 'Add the source format’s upload address first (Change addresses or login).' }
  const before = readSettings(conn.settings)
  await prisma.institutionSlateConnection.update({ where: { id: conn.id }, data: { settings: next as unknown as Prisma.InputJsonValue } })
  captureServerEvent(ctx.userId, 'he_slate_settings_saved', { institutionId: ctx.institution.id, ...next, pushTurnedOn: next.pushOn && !before.pushOn })
  await recordInstitutionAudit(ctx, 'crm.slate_settings', { type: 'institution', id: ctx.institution.id, detail: next as unknown as Prisma.InputJsonObject })
  revalidatePath(`/i/${slug}`, 'layout')
  return { ok: true, message: next.pushOn ? 'Saved. Career updates go to Slate with tonight’s sync.' : 'Saved.' }
}

export async function syncSlateNow(slug: string): Promise<{ error?: string; message?: string }> {
  const a = await adminCtx(slug)
  if ('error' in a) return { error: a.error }
  const { ctx } = a
  const r = await syncSlate(ctx.institution.id, { createdBy: ctx.email ?? ctx.userId })
  captureServerEvent(ctx.userId, 'he_slate_synced', {
    institutionId: ctx.institution.id,
    trigger: 'manual',
    rosterRead: r.roster?.read ?? 0,
    rosterImported: r.roster?.imported ?? 0,
    rosterUpdated: r.roster?.updated ?? 0,
    giftsImported: r.gifts?.imported ?? 0,
    rowsSent: r.push?.sent ?? 0,
    error: r.error ?? null,
  })
  revalidatePath(`/i/${slug}`, 'layout')
  if (r.error) return { error: r.error }
  const parts = [
    r.roster && `${r.roster.imported} people added, ${r.roster.updated} updated${r.roster.errors ? `, ${r.roster.errors} rows with problems (see the import history)` : ''}`,
    r.gifts && `${r.gifts.imported} gifts added`,
    r.push && r.push.sent && `${r.push.sent} career updates sent to Slate (they appear there within about 15 minutes)`,
  ].filter(Boolean)
  return { message: `${parts.length ? parts.join('; ') : 'Nothing new'}.${r.push?.capped ? ' More is waiting: the next sync carries on.' : ''}` }
}

// Removes the saved addresses and login and what the sync recorded. Roster, gifts and anything already in Slate stay.
export async function disconnectSlate(slug: string): Promise<{ error?: string }> {
  const a = await adminCtx(slug, { paid: false })
  if ('error' in a) return { error: a.error }
  const { ctx } = a
  await prisma.institutionSlateConnection.deleteMany({ where: { institutionId: ctx.institution.id } })
  captureServerEvent(ctx.userId, 'he_slate_disconnected', { institutionId: ctx.institution.id })
  await recordInstitutionAudit(ctx, 'crm.slate_disconnected', { type: 'institution', id: ctx.institution.id })
  revalidatePath(`/i/${slug}`, 'layout')
  return {}
}
