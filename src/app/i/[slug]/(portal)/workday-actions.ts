'use server'

import { revalidatePath } from 'next/cache'
import { prisma } from '@/lib/prisma'
import { captureServerEvent } from '@/lib/posthog/server'
import { requireWorkspace } from '@/lib/higher-ed/access'
import { recordInstitutionAudit } from '@/lib/higher-ed/partner-audit'
import { institutionEntitlements } from '@/lib/plans/entitlements'
import { decryptToken, encryptToken } from '@/lib/security/token-crypto'
import { checkWorkdayUrl } from '@/lib/higher-ed/workday/map'
import { syncWorkday, testReport } from '@/lib/higher-ed/workday/sync'

// Admin > Roster > Workday Student. Whole-institution settings.

async function adminCtx(slug: string, opts: { paid?: boolean } = { paid: true }) {
  const ctx = await requireWorkspace(slug, 'admin', { write: true })
  if (ctx.units?.length) return { error: 'Ask your institution admin: the Workday connection covers the whole institution.' } as const
  if (ctx.institution.isDemo) return { error: 'Demo colleges can’t connect a real Workday tenant.' } as const
  if (opts.paid && !institutionEntitlements({ plan: ctx.institution.plan }).crmExchange) return { error: 'The CRM exchange is on the paid plan.' } as const
  return { ctx } as const
}

export type WorkdayFormState = { ok?: boolean; message?: string; error?: string } | undefined

/** Saves (or replaces) the report address and login, after running the report once. A blank password keeps the saved one. */
export async function connectWorkday(slug: string, _prev: WorkdayFormState, formData: FormData): Promise<WorkdayFormState> {
  const a = await adminCtx(slug)
  if ('error' in a) return { error: a.error }
  const { ctx } = a
  const field = (k: string) => String(formData.get(k) ?? '').trim()
  const u = checkWorkdayUrl(field('reportUrl'))
  if ('error' in u) return { error: u.error }
  const existing = await prisma.institutionWorkdayConnection.findUnique({ where: { institutionId: ctx.institution.id }, select: { id: true, host: true, password: true } })
  const username = field('username')
  const password = field('password') || (existing && existing.host === u.host ? decryptToken(existing.password) : '')
  if (!username) return { error: 'Enter the Integration System User’s username.' }
  if (!password) return { error: 'Enter the Integration System User’s password.' }

  const t = await testReport(u.url, { username, password }, u.tenant)
  if ('error' in t) {
    captureServerEvent(ctx.userId, 'he_workday_connect_failed', { institutionId: ctx.institution.id, host: u.host })
    return { error: t.error }
  }
  const data = { host: u.host, tenant: u.tenant, reportUrl: encryptToken(u.url), username: encryptToken(t.username), password: encryptToken(password), connectedBy: ctx.email ?? ctx.userId, status: 'CONNECTED', lastError: null }
  if (existing) await prisma.institutionWorkdayConnection.update({ where: { id: existing.id }, data })
  else await prisma.institutionWorkdayConnection.create({ data: { ...data, institutionId: ctx.institution.id } })
  captureServerEvent(ctx.userId, 'he_workday_connected', { institutionId: ctx.institution.id, host: u.host, rows: t.rows, replaced: !!existing })
  await recordInstitutionAudit(ctx, existing ? 'crm.workday_updated' : 'crm.workday_connected', { type: 'institution', id: ctx.institution.id, detail: { host: u.host, tenant: u.tenant } })
  revalidatePath(`/i/${slug}`, 'layout')
  return { ok: true, message: `Connected to Workday (${u.tenant}). The report returned ${t.rows.toLocaleString('en-US')} people. The first sync runs tonight, or press Sync now.` }
}

export async function syncWorkdayNow(slug: string): Promise<{ error?: string; message?: string }> {
  const a = await adminCtx(slug)
  if ('error' in a) return { error: a.error }
  const { ctx } = a
  const r = await syncWorkday(ctx.institution.id, { createdBy: ctx.email ?? ctx.userId })
  captureServerEvent(ctx.userId, 'he_workday_synced', { institutionId: ctx.institution.id, trigger: 'manual', read: r.read, imported: r.imported, updated: r.updated, error: r.error ?? null })
  revalidatePath(`/i/${slug}`, 'layout')
  if (r.error) return { error: r.error }
  const left = Object.values(r.skipped).reduce((n, x) => n + x, 0)
  return { message: `${r.read.toLocaleString('en-US')} people in the report: ${r.imported} added, ${r.updated} updated, ${r.unchanged} unchanged${left ? `, ${left} left out (deceased, confidential or no email)` : ''}${r.errors ? `, ${r.errors} rows with problems (see the import history)` : ''}.` }
}

export async function disconnectWorkday(slug: string): Promise<{ error?: string }> {
  const a = await adminCtx(slug, { paid: false })
  if ('error' in a) return { error: a.error }
  const { ctx } = a
  await prisma.institutionWorkdayConnection.deleteMany({ where: { institutionId: ctx.institution.id } })
  captureServerEvent(ctx.userId, 'he_workday_disconnected', { institutionId: ctx.institution.id })
  await recordInstitutionAudit(ctx, 'crm.workday_disconnected', { type: 'institution', id: ctx.institution.id })
  revalidatePath(`/i/${slug}`, 'layout')
  return {}
}
