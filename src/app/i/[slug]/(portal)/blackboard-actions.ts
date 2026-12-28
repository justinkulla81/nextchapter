'use server'

import { revalidatePath } from 'next/cache'
import { prisma } from '@/lib/prisma'
import { captureServerEvent } from '@/lib/posthog/server'
import { requireWorkspace } from '@/lib/higher-ed/access'
import { recordInstitutionAudit } from '@/lib/higher-ed/partner-audit'
import { institutionEntitlements } from '@/lib/plans/entitlements'
import { decryptToken, encryptToken } from '@/lib/security/token-crypto'
import { LearnSession } from '@/lib/higher-ed/blackboard/client'
import { checkLearnHost, isAppKey, isAppSecret, rosterRecord, type LearnUser } from '@/lib/higher-ed/blackboard/map'
import { syncBlackboard } from '@/lib/higher-ed/blackboard/sync'

// Admin > Roster > Blackboard Learn. Whole-institution settings.

async function adminCtx(slug: string, opts: { paid?: boolean } = { paid: true }) {
  const ctx = await requireWorkspace(slug, 'admin', { write: true })
  if (ctx.units?.length) return { error: 'Ask your institution admin: the Blackboard connection covers the whole institution.' } as const
  if (ctx.institution.isDemo) return { error: 'Demo colleges can’t connect a real Blackboard.' } as const
  if (opts.paid && !institutionEntitlements({ plan: ctx.institution.plan }).crmExchange) return { error: 'The CRM exchange is on the paid plan.' } as const
  return { ctx } as const
}

export type BlackboardFormState = { ok?: boolean; message?: string; error?: string; roles?: { id: string; name: string }[]; suggested?: string } | undefined

/**
 * Two steps in one form. Without a role: checks the application and lists the institution roles. With one: reads the
 * first page of that role's users, then saves. A blank secret keeps the saved one.
 */
export async function connectBlackboard(slug: string, _prev: BlackboardFormState, formData: FormData): Promise<BlackboardFormState> {
  const a = await adminCtx(slug)
  if ('error' in a) return { error: a.error }
  const { ctx } = a
  const field = (k: string) => String(formData.get(k) ?? '').trim()
  const affiliation = field('affiliation') === 'STUDENT' ? 'STUDENT' : 'ALUM'
  const h = checkLearnHost(field('host'))
  if ('error' in h) return { error: h.error }
  const appKey = field('appKey')
  if (!isAppKey(appKey)) return { error: 'The application key is on your application’s page in the Anthology Developer Portal. It looks like 3f2a9c1e-5b7d-4e8f-9a0b-1c2d3e4f5a6b.' }
  const existing = await prisma.institutionBlackboardConnection.findUnique({ where: { institutionId: ctx.institution.id }, select: { id: true, host: true, appKey: true, appSecret: true } })
  const secret = field('appSecret') || (existing && existing.host === h.host && existing.appKey === appKey ? decryptToken(existing.appSecret) : '')
  if (!secret) return { error: 'Paste the application secret. The Developer Portal shows it once, when the application is made.' }
  if (!isAppSecret(secret)) return { error: 'That isn’t an application secret. Copy the secret (not the Application ID) from the Developer Portal.' }
  const session = new LearnSession({ host: h.host, appKey, appSecret: secret })

  let roles: { id: string; name: string }[]
  try {
    roles = await session.roles()
  } catch (e) {
    captureServerEvent(ctx.userId, 'he_blackboard_connect_failed', { institutionId: ctx.institution.id, step: 'credentials' })
    return { error: e instanceof Error ? e.message : 'Blackboard could not be reached.' }
  }
  if (!roles.length) return { error: 'The application works, but Blackboard listed no institution roles. Give the integration’s Learn user system.institutionrole.VIEW.' }
  const roleId = field('roleId')
  if (!roleId) {
    return { roles, suggested: roles.find((r) => /alum/i.test(`${r.id} ${r.name}`))?.id ?? '', message: 'The application works. Now pick the role to bring in.' }
  }
  const role = roles.find((r) => r.id === roleId)
  if (!role) return { error: 'That role isn’t in Blackboard any more. Pick another.', roles }
  let firstPage = 0
  let usable = 0
  try {
    const first = await session.users(role.id).next()
    const users: LearnUser[] = first.value ?? []
    firstPage = users.length
    usable = users.filter((u) => !('skip' in rosterRecord(u, role.id, affiliation))).length
  } catch (e) {
    captureServerEvent(ctx.userId, 'he_blackboard_connect_failed', { institutionId: ctx.institution.id, step: 'users' })
    return { error: e instanceof Error ? e.message : 'Blackboard could not be reached.', roles }
  }
  if (!firstPage) return { error: `No one in Blackboard has the role “${role.name}”. Pick another role.`, roles }
  if (!usable) return { error: `The people with the role “${role.name}” came back without email or name. Give the integration’s Learn user a role that can see users’ contact details.`, roles }
  const data = { host: h.host, appKey, appSecret: encryptToken(secret), roleId: role.id, roleName: role.name, affiliation, connectedBy: ctx.email ?? ctx.userId, status: 'CONNECTED', lastError: null }
  if (existing) await prisma.institutionBlackboardConnection.update({ where: { id: existing.id }, data })
  else await prisma.institutionBlackboardConnection.create({ data: { ...data, institutionId: ctx.institution.id } })
  captureServerEvent(ctx.userId, 'he_blackboard_connected', { institutionId: ctx.institution.id, roleId: role.id, firstPageRows: firstPage, affiliation, replaced: !!existing })
  await recordInstitutionAudit(ctx, existing ? 'crm.blackboard_updated' : 'crm.blackboard_connected', { type: 'institution', id: ctx.institution.id, detail: { host: h.host, role: role.name, affiliation } })
  revalidatePath(`/i/${slug}`, 'layout')
  return { ok: true, message: `Connected to the role “${role.name}”. The first sync runs tonight, or press Sync now.` }
}

export async function syncBlackboardNow(slug: string): Promise<{ error?: string; message?: string }> {
  const a = await adminCtx(slug)
  if ('error' in a) return { error: a.error }
  const { ctx } = a
  const r = await syncBlackboard(ctx.institution.id, { createdBy: ctx.email ?? ctx.userId })
  captureServerEvent(ctx.userId, 'he_blackboard_synced', { institutionId: ctx.institution.id, trigger: 'manual', read: r.read, imported: r.imported, updated: r.updated, partial: !!r.partial, error: r.error ?? null })
  revalidatePath(`/i/${slug}`, 'layout')
  if (r.error) return { error: r.error }
  const left = Object.values(r.skipped).reduce((n, x) => n + x, 0)
  return {
    message: `${r.read.toLocaleString('en-US')} people with the role: ${r.imported} added, ${r.updated} updated, ${r.unchanged} unchanged${left ? `, ${left} left out (no email or name)` : ''}${r.errors ? `, ${r.errors} rows with problems (see the import history)` : ''}${r.partial ? '. Blackboard answered slowly, so the run stopped early' : ''}.`,
  }
}

export async function disconnectBlackboard(slug: string): Promise<{ error?: string }> {
  const a = await adminCtx(slug, { paid: false })
  if ('error' in a) return { error: a.error }
  const { ctx } = a
  await prisma.institutionBlackboardConnection.deleteMany({ where: { institutionId: ctx.institution.id } })
  captureServerEvent(ctx.userId, 'he_blackboard_disconnected', { institutionId: ctx.institution.id })
  await recordInstitutionAudit(ctx, 'crm.blackboard_disconnected', { type: 'institution', id: ctx.institution.id })
  revalidatePath(`/i/${slug}`, 'layout')
  return {}
}
