'use server'

import { revalidatePath } from 'next/cache'
import { prisma } from '@/lib/prisma'
import { captureServerEvent } from '@/lib/posthog/server'
import { requireWorkspace } from '@/lib/higher-ed/access'
import { recordInstitutionAudit } from '@/lib/higher-ed/partner-audit'
import { institutionEntitlements } from '@/lib/plans/entitlements'
import { decryptToken, encryptToken } from '@/lib/security/token-crypto'
import { GoogleDirectorySession } from '@/lib/higher-ed/google-groups/client'
import { checkGroupEmail, isEmail, parseServiceKey } from '@/lib/higher-ed/google-groups/map'
import { syncGoogleGroup } from '@/lib/higher-ed/google-groups/sync'

// Admin > Roster > Google Workspace groups. Whole-institution settings. The college's own service account, acting for
// an admin it names, with read-only Directory scopes: nothing is ever written to its Google Workspace.

async function adminCtx(slug: string, opts: { paid?: boolean } = { paid: true }) {
  const ctx = await requireWorkspace(slug, 'admin', { write: true })
  if (ctx.units?.length) return { error: 'Ask your institution admin: the Google Workspace connection covers the whole institution.' } as const
  if (ctx.institution.isDemo) return { error: 'Demo colleges can’t connect a real Google Workspace.' } as const
  if (opts.paid && !institutionEntitlements({ plan: ctx.institution.plan }).crmExchange) return { error: 'The CRM exchange is on the paid plan.' } as const
  return { ctx } as const
}

export type GoogleGroupsFormState = { ok?: boolean; message?: string; error?: string } | undefined

/** Checks the key, the delegation and the group with one page of each read, then saves. A blank key keeps the saved one. */
export async function connectGoogleGroup(slug: string, _prev: GoogleGroupsFormState, formData: FormData): Promise<GoogleGroupsFormState> {
  const a = await adminCtx(slug)
  if ('error' in a) return { error: a.error }
  const { ctx } = a
  const field = (k: string) => String(formData.get(k) ?? '').trim()
  const affiliation = field('affiliation') === 'STUDENT' ? 'STUDENT' : 'ALUM'
  const g = checkGroupEmail(field('groupKey'))
  if ('error' in g) return { error: g.error }
  const adminEmail = field('adminEmail').toLowerCase()
  if (!isEmail(adminEmail)) return { error: 'Enter the email of an admin in your Google Workspace. The service account reads as that admin, read only.' }
  const existing = await prisma.institutionGoogleGroupConnection.findUnique({ where: { institutionId: ctx.institution.id }, select: { id: true, serviceKey: true } })
  const rawKey = field('serviceKey') || (existing ? decryptToken(existing.serviceKey) : '')
  if (!rawKey) return { error: 'Paste the service account’s JSON key.' }
  const key = parseServiceKey(rawKey)
  if ('error' in key) return { error: key.error }
  const session = new GoogleDirectorySession(key, adminEmail)
  let group: { email: string; name: string }
  let sample: { members: number; hasMore: boolean }
  try {
    group = await session.group(g.groupKey)
    sample = await session.check(g.groupKey)
  } catch (e) {
    captureServerEvent(ctx.userId, 'he_google_groups_connect_failed', { institutionId: ctx.institution.id })
    return { error: e instanceof Error ? e.message : 'Google could not be reached.' }
  }
  if (!sample.members) return { error: `“${group.name}” has no people in it. Pick another group.` }
  const data = { serviceKey: encryptToken(rawKey), serviceAccount: key.clientEmail, adminEmail, groupKey: group.email.toLowerCase(), groupName: group.name, affiliation, connectedBy: ctx.email ?? ctx.userId, status: 'CONNECTED', lastError: null }
  if (existing) await prisma.institutionGoogleGroupConnection.update({ where: { id: existing.id }, data })
  else await prisma.institutionGoogleGroupConnection.create({ data: { ...data, institutionId: ctx.institution.id } })
  captureServerEvent(ctx.userId, 'he_google_groups_connected', { institutionId: ctx.institution.id, affiliation, replaced: !!existing })
  await recordInstitutionAudit(ctx, existing ? 'crm.google_groups_updated' : 'crm.google_groups_connected', { type: 'institution', id: ctx.institution.id, detail: { group: group.email, affiliation } })
  revalidatePath(`/i/${slug}`, 'layout')
  return { ok: true, message: `Connected to “${group.name}”. The first sync runs tonight, or press Sync now.` }
}

export async function syncGoogleGroupNow(slug: string): Promise<{ error?: string; message?: string }> {
  const a = await adminCtx(slug)
  if ('error' in a) return { error: a.error }
  const { ctx } = a
  const r = await syncGoogleGroup(ctx.institution.id, { createdBy: ctx.email ?? ctx.userId })
  captureServerEvent(ctx.userId, 'he_google_groups_synced', { institutionId: ctx.institution.id, trigger: 'manual', read: r.read, imported: r.imported, updated: r.updated, error: r.error ?? null })
  revalidatePath(`/i/${slug}`, 'layout')
  if (r.error) return { error: r.error }
  const outside = r.skipped.outside_domain ?? 0
  const other = Object.entries(r.skipped).filter(([k]) => k !== 'outside_domain').reduce((n, [, x]) => n + x, 0)
  return {
    message: `${r.read.toLocaleString('en-US')} people in the group: ${r.imported} added, ${r.updated} updated, ${r.unchanged} unchanged${other ? `, ${other} left out (suspended, or no name)` : ''}${outside ? `, ${outside} with addresses outside your domain left out (Google has no name for them; upload them in a file)` : ''}${r.errors ? `, ${r.errors} rows with problems (see the import history)` : ''}.`,
  }
}

export async function disconnectGoogleGroup(slug: string): Promise<{ error?: string }> {
  const a = await adminCtx(slug, { paid: false })
  if ('error' in a) return { error: a.error }
  const { ctx } = a
  await prisma.institutionGoogleGroupConnection.deleteMany({ where: { institutionId: ctx.institution.id } })
  captureServerEvent(ctx.userId, 'he_google_groups_disconnected', { institutionId: ctx.institution.id })
  await recordInstitutionAudit(ctx, 'crm.google_groups_disconnected', { type: 'institution', id: ctx.institution.id })
  revalidatePath(`/i/${slug}`, 'layout')
  return {}
}
