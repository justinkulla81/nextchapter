'use server'

import { revalidatePath } from 'next/cache'
import type { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { captureServerEvent } from '@/lib/posthog/server'
import { requireWorkspace } from '@/lib/higher-ed/access'
import { recordInstitutionAudit } from '@/lib/higher-ed/partner-audit'
import { institutionEntitlements } from '@/lib/plans/entitlements'
import { decryptToken, encryptToken } from '@/lib/security/token-crypto'
import { allColumns, isRegion } from '@/lib/higher-ed/encompass/client'
import { chooseColumns } from '@/lib/higher-ed/encompass/map'
import { syncEncompass } from '@/lib/higher-ed/encompass/sync'

// Admin > Roster > Anthology Encompass. Whole-institution settings.

async function adminCtx(slug: string, opts: { paid?: boolean } = { paid: true }) {
  const ctx = await requireWorkspace(slug, 'admin', { write: true })
  if (ctx.units?.length) return { error: 'Ask your institution admin: the Encompass connection covers the whole institution.' } as const
  if (ctx.institution.isDemo) return { error: 'Demo colleges can’t connect a real Encompass site.' } as const
  if (opts.paid && !institutionEntitlements({ plan: ctx.institution.plan }).crmExchange) return { error: 'The CRM exchange is on the paid plan.' } as const
  return { ctx } as const
}

export type EncompassFormState = { ok?: boolean; message?: string; error?: string } | undefined

const GUID = /^[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}$/i

/** Saves (or replaces) the login after listing the site's columns with it. A blank password keeps the saved one. */
export async function connectEncompass(slug: string, _prev: EncompassFormState, formData: FormData): Promise<EncompassFormState> {
  const a = await adminCtx(slug)
  if ('error' in a) return { error: a.error }
  const { ctx } = a
  const field = (k: string) => String(formData.get(k) ?? '').trim()
  const region = field('region')
  if (!isRegion(region)) return { error: 'Pick where your Encompass site is hosted.' }
  const login = field('login')
  if (!GUID.test(login)) return { error: 'The web services login is a GUID like 1a2b3c4d-0000-1111-2222-333344445555. Your Encompass Customer Success Manager issues it.' }
  const existing = await prisma.institutionEncompassConnection.findUnique({ where: { institutionId: ctx.institution.id }, select: { id: true, password: true } })
  const password = field('password') || (existing ? decryptToken(existing.password) : '')
  if (!password) return { error: 'Enter the web services password.' }

  let cols: string[]
  try {
    cols = await allColumns({ region, login, password })
  } catch (e) {
    captureServerEvent(ctx.userId, 'he_encompass_connect_failed', { institutionId: ctx.institution.id, region })
    return { error: e instanceof Error ? e.message : 'Encompass could not be reached.' }
  }
  const map = chooseColumns(cols)
  if ('missing' in map) {
    captureServerEvent(ctx.userId, 'he_encompass_connect_failed', { institutionId: ctx.institution.id, region, missing: map.missing.join(',') })
    return { error: `Encompass accepted the login, but this site has no ${map.missing.join(' or ')} column NextChapter recognizes. Ask your Customer Success Manager which columns hold them.` }
  }
  const data = { region, login: encryptToken(login), password: encryptToken(password), columns: map as unknown as Prisma.InputJsonValue, connectedBy: ctx.email ?? ctx.userId, status: 'CONNECTED', lastError: null }
  if (existing) await prisma.institutionEncompassConnection.update({ where: { id: existing.id }, data })
  else await prisma.institutionEncompassConnection.create({ data: { ...data, institutionId: ctx.institution.id } })
  captureServerEvent(ctx.userId, 'he_encompass_connected', { institutionId: ctx.institution.id, region, hasClassYear: !!map.classYear, hasDeceased: !!map.deceased, replaced: !!existing })
  await recordInstitutionAudit(ctx, existing ? 'crm.encompass_updated' : 'crm.encompass_connected', { type: 'institution', id: ctx.institution.id, detail: { region } })
  revalidatePath(`/i/${slug}`, 'layout')
  const notes = [!map.classYear && 'no class year column', !map.deceased && 'no deceased column'].filter(Boolean)
  return { ok: true, message: `Connected to Encompass. Email comes from ${map.email}${map.classYear ? `, class year from ${map.classYear}` : ''}.${notes.length ? ` Found ${notes.join(' and ')}.` : ''} The first sync runs tonight, or press Sync now.` }
}

export async function syncEncompassNow(slug: string): Promise<{ error?: string; message?: string }> {
  const a = await adminCtx(slug)
  if ('error' in a) return { error: a.error }
  const { ctx } = a
  const r = await syncEncompass(ctx.institution.id, { deadline: Date.now() + 120_000, createdBy: ctx.email ?? ctx.userId })
  captureServerEvent(ctx.userId, 'he_encompass_synced', { institutionId: ctx.institution.id, trigger: 'manual', read: r.read, imported: r.imported, updated: r.updated, caughtUp: r.caughtUp, error: r.error ?? null })
  revalidatePath(`/i/${slug}`, 'layout')
  const msg = `${r.read.toLocaleString('en-US')} members read: ${r.imported} added, ${r.updated} updated, ${r.unchanged} unchanged.`
  if (r.error) return { error: r.read ? `${msg} Then it stopped: ${r.error}` : r.error }
  return { message: msg + (r.caughtUp ? ' Up to date.' : ' More is waiting: the next sync carries on.') }
}

export async function disconnectEncompass(slug: string): Promise<{ error?: string }> {
  const a = await adminCtx(slug, { paid: false })
  if ('error' in a) return { error: a.error }
  const { ctx } = a
  await prisma.institutionEncompassConnection.deleteMany({ where: { institutionId: ctx.institution.id } })
  captureServerEvent(ctx.userId, 'he_encompass_disconnected', { institutionId: ctx.institution.id })
  await recordInstitutionAudit(ctx, 'crm.encompass_disconnected', { type: 'institution', id: ctx.institution.id })
  revalidatePath(`/i/${slug}`, 'layout')
  return {}
}
