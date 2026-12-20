'use server'

import { revalidatePath } from 'next/cache'
import { prisma } from '@/lib/prisma'
import { captureServerEvent } from '@/lib/posthog/server'
import { requireWorkspace } from '@/lib/higher-ed/access'
import { recordInstitutionAudit } from '@/lib/higher-ed/partner-audit'
import { institutionEntitlements } from '@/lib/plans/entitlements'
import { decryptToken, encryptToken } from '@/lib/security/token-crypto'
import { HivebriteSession } from '@/lib/higher-ed/hivebrite/client'
import { isClientId, isClientSecret, isZone, rosterRecord } from '@/lib/higher-ed/hivebrite/map'
import { syncHivebrite } from '@/lib/higher-ed/hivebrite/sync'

// Admin > Roster > Hivebrite. Whole-institution settings.

async function adminCtx(slug: string, opts: { paid?: boolean } = { paid: true }) {
  const ctx = await requireWorkspace(slug, 'admin', { write: true })
  if (ctx.units?.length) return { error: 'Ask your institution admin: the Hivebrite connection covers the whole institution.' } as const
  if (ctx.institution.isDemo) return { error: 'Demo colleges can’t connect a real Hivebrite.' } as const
  if (opts.paid && !institutionEntitlements({ plan: ctx.institution.plan }).crmExchange) return { error: 'The CRM exchange is on the paid plan.' } as const
  return { ctx } as const
}

export type HivebriteFormState = { ok?: boolean; message?: string; error?: string } | undefined

/** Checks the Service App by reading the first page of members, then saves. A blank secret keeps the saved one. */
export async function connectHivebrite(slug: string, _prev: HivebriteFormState, formData: FormData): Promise<HivebriteFormState> {
  const a = await adminCtx(slug)
  if ('error' in a) return { error: a.error }
  const { ctx } = a
  const field = (k: string) => String(formData.get(k) ?? '').trim()
  const affiliation = field('affiliation') === 'STUDENT' ? 'STUDENT' : 'ALUM'
  const zone = field('zone')
  if (!isZone(zone)) return { error: 'Pick the region your community is hosted in. Your Hivebrite contact can tell you if you aren’t sure.' }
  const clientId = field('clientId')
  if (!isClientId(clientId)) return { error: 'The client ID is on the Service App’s page in the Back Office (Integrations, External integrations, Service apps).' }
  const existing = await prisma.institutionHivebriteConnection.findUnique({ where: { institutionId: ctx.institution.id }, select: { id: true, zone: true, clientId: true, clientSecret: true } })
  const same = !!existing && existing.zone === zone && existing.clientId === clientId
  const secret = field('clientSecret') || (same ? decryptToken(existing.clientSecret) : '')
  if (!secret) return { error: 'Paste the client secret. Hivebrite shows it once, when the Service App is made.' }
  if (!isClientSecret(secret)) return { error: 'That isn’t a client secret. Copy the secret (not the client ID) from the Service App.' }

  let total: number | null = null
  let firstPage = 0
  let usable = 0
  try {
    const r = await new HivebriteSession({ zone, clientId, clientSecret: secret }).page(1, null)
    total = r.total
    firstPage = r.users.length
    usable = r.users.filter((u) => !('skip' in rosterRecord(u, affiliation))).length
  } catch (e) {
    captureServerEvent(ctx.userId, 'he_hivebrite_connect_failed', { institutionId: ctx.institution.id, zone })
    return { error: e instanceof Error ? e.message : 'Hivebrite could not be reached.' }
  }
  if (!firstPage) return { error: 'The Service App works, but the community has no members yet.' }
  if (!usable) return { error: 'The members came back without email or name. The admin who owns the Service App needs permission to see members’ profiles.' }
  // A different community starts its first read again; the same one keeps its place.
  const restart = same ? {} : { syncedThrough: null, cursorPage: null, cursorSince: null, passStartedAt: null }
  const data = { zone, clientId, clientSecret: encryptToken(secret), members: total, affiliation, connectedBy: ctx.email ?? ctx.userId, status: 'CONNECTED', lastError: null, ...restart }
  if (existing) await prisma.institutionHivebriteConnection.update({ where: { id: existing.id }, data })
  else await prisma.institutionHivebriteConnection.create({ data: { ...data, institutionId: ctx.institution.id } })
  captureServerEvent(ctx.userId, 'he_hivebrite_connected', { institutionId: ctx.institution.id, zone, members: total, affiliation, replaced: !!existing })
  await recordInstitutionAudit(ctx, existing ? 'crm.hivebrite_updated' : 'crm.hivebrite_connected', { type: 'institution', id: ctx.institution.id, detail: { zone, members: total, affiliation } })
  revalidatePath(`/i/${slug}`, 'layout')
  const size = total !== null ? `${total.toLocaleString('en-US')} members` : 'your members'
  return { ok: true, message: `Connected. ${size[0].toUpperCase()}${size.slice(1)} start coming in tonight, or press Sync now.` }
}

export async function syncHivebriteNow(slug: string): Promise<{ error?: string; message?: string }> {
  const a = await adminCtx(slug)
  if ('error' in a) return { error: a.error }
  const { ctx } = a
  // Sync now waits on screen, so it reads for about a minute; the nightly run reads for about four.
  const r = await syncHivebrite(ctx.institution.id, { createdBy: ctx.email ?? ctx.userId, budgetMs: 60_000 })
  captureServerEvent(ctx.userId, 'he_hivebrite_synced', { institutionId: ctx.institution.id, trigger: 'manual', read: r.read, imported: r.imported, updated: r.updated, done: r.done, error: r.error ?? null })
  revalidatePath(`/i/${slug}`, 'layout')
  if (r.error) return { error: r.error }
  const left = Object.values(r.skipped).reduce((n, x) => n + x, 0)
  const counts = `${r.imported} added, ${r.updated} updated, ${r.unchanged} unchanged${left ? `, ${left} left out (deceased, or no email or name)` : ''}${r.errors ? `, ${r.errors} rows with problems (see the import history)` : ''}`
  return {
    message: r.done
      ? `${r.read.toLocaleString('en-US')} people read: ${counts}. Up to date.`
      : `${r.read.toLocaleString('en-US')} people read: ${counts}. Hivebrite sends 30 full profiles a call, so the rest come in over the next nights.`,
  }
}

export async function disconnectHivebrite(slug: string): Promise<{ error?: string }> {
  const a = await adminCtx(slug, { paid: false })
  if ('error' in a) return { error: a.error }
  const { ctx } = a
  await prisma.institutionHivebriteConnection.deleteMany({ where: { institutionId: ctx.institution.id } })
  captureServerEvent(ctx.userId, 'he_hivebrite_disconnected', { institutionId: ctx.institution.id })
  await recordInstitutionAudit(ctx, 'crm.hivebrite_disconnected', { type: 'institution', id: ctx.institution.id })
  revalidatePath(`/i/${slug}`, 'layout')
  return {}
}
