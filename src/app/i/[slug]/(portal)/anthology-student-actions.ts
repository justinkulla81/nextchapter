'use server'

import { revalidatePath } from 'next/cache'
import { prisma } from '@/lib/prisma'
import { captureServerEvent } from '@/lib/posthog/server'
import { requireWorkspace } from '@/lib/higher-ed/access'
import { recordInstitutionAudit } from '@/lib/higher-ed/partner-audit'
import { institutionEntitlements } from '@/lib/plans/entitlements'
import { decryptToken, encryptToken } from '@/lib/security/token-crypto'
import { AnthologyStudentSession } from '@/lib/higher-ed/anthology-student/client'
import { checkApiRoot, checkFilter } from '@/lib/higher-ed/anthology-student/map'
import { anthologyStudentFields, syncAnthologyStudent } from '@/lib/higher-ed/anthology-student/sync'

// Admin > Roster > Anthology Student. Whole-institution settings.

async function adminCtx(slug: string, opts: { paid?: boolean } = { paid: true }) {
  const ctx = await requireWorkspace(slug, 'admin', { write: true })
  if (ctx.units?.length) return { error: 'Ask your institution admin: the Anthology Student connection covers the whole institution.' } as const
  if (ctx.institution.isDemo) return { error: 'Demo colleges can’t connect a real Anthology Student system.' } as const
  if (opts.paid && !institutionEntitlements({ plan: ctx.institution.plan }).crmExchange) return { error: 'The CRM exchange is on the paid plan.' } as const
  return { ctx } as const
}

export type AnthologyStudentFormState = { ok?: boolean; message?: string; error?: string } | undefined

/** Checks the key and the filter against the college's server (one record), then saves. A blank key keeps the saved one. */
export async function connectAnthologyStudent(slug: string, _prev: AnthologyStudentFormState, formData: FormData): Promise<AnthologyStudentFormState> {
  const a = await adminCtx(slug)
  if ('error' in a) return { error: a.error }
  const { ctx } = a
  const field = (k: string) => String(formData.get(k) ?? '').trim()
  const affiliation = field('affiliation') === 'STUDENT' ? 'STUDENT' : 'ALUM'
  const root = checkApiRoot(field('apiRoot'))
  if ('error' in root) return { error: root.error }
  const f = checkFilter(field('filter'))
  if ('error' in f) return { error: f.error }
  const existing = await prisma.institutionAnthologyStudentConnection.findUnique({ where: { institutionId: ctx.institution.id }, select: { id: true, applicationKey: true, apiRoot: true } })
  const key = field('applicationKey') || (existing && existing.apiRoot === root.root ? decryptToken(existing.applicationKey) : '')
  if (!key) return { error: 'Paste the application key (Anthology shows it once, when it is created).' }
  let matched: string[] = []
  try {
    const r = await anthologyStudentFields(new AnthologyStudentSession({ root: root.root, key }), f.filter)
    if ('error' in r) return { error: r.error }
    if (!r.fields) return { error: f.filter ? 'The key works, but the filter returns no students. Check the filter.' : 'The key works, but it can’t see any students.' }
    const m = r.fields
    matched = ['email', 'name', m.externalId === 'Id' ? 'record ID' : 'student number', m.altEmail && 'other email', m.gradDate && 'graduation year', m.deceased.length && 'deceased', m.ferpa && 'FERPA', m.doNotContact.length && 'do not contact'].filter((x): x is string => !!x)
  } catch (e) {
    captureServerEvent(ctx.userId, 'he_anthology_student_connect_failed', { institutionId: ctx.institution.id, host: root.host })
    return { error: e instanceof Error ? e.message : 'Anthology Student could not be reached.' }
  }
  const data = { apiRoot: root.root, applicationKey: encryptToken(key), filter: f.filter, affiliation, connectedBy: ctx.email ?? ctx.userId, status: 'CONNECTED', lastError: null }
  if (existing) await prisma.institutionAnthologyStudentConnection.update({ where: { id: existing.id }, data })
  else await prisma.institutionAnthologyStudentConnection.create({ data: { ...data, institutionId: ctx.institution.id } })
  captureServerEvent(ctx.userId, 'he_anthology_student_connected', { institutionId: ctx.institution.id, host: root.host, affiliation, hasFilter: !!f.filter, matched, replaced: !!existing })
  await recordInstitutionAudit(ctx, existing ? 'crm.anthology_student_updated' : 'crm.anthology_student_connected', { type: 'institution', id: ctx.institution.id, detail: { host: root.host, affiliation, filter: f.filter } })
  revalidatePath(`/i/${slug}`, 'layout')
  return { ok: true, message: `Connected. Fields found: ${matched.join(', ')}. The first sync runs tonight, or press Sync now.` }
}

export async function syncAnthologyStudentNow(slug: string): Promise<{ error?: string; message?: string }> {
  const a = await adminCtx(slug)
  if ('error' in a) return { error: a.error }
  const { ctx } = a
  const r = await syncAnthologyStudent(ctx.institution.id, { createdBy: ctx.email ?? ctx.userId })
  captureServerEvent(ctx.userId, 'he_anthology_student_synced', { institutionId: ctx.institution.id, trigger: 'manual', read: r.read, imported: r.imported, updated: r.updated, error: r.error ?? null })
  revalidatePath(`/i/${slug}`, 'layout')
  if (r.error) return { error: r.error }
  const left = Object.values(r.skipped).reduce((n, x) => n + x, 0)
  return { message: `${r.read.toLocaleString('en-US')} students read: ${r.imported} added, ${r.updated} updated, ${r.unchanged} unchanged${left ? `, ${left} left out (deceased, FERPA-restricted or no email)` : ''}${r.errors ? `, ${r.errors} rows with problems (see the import history)` : ''}.` }
}

export async function disconnectAnthologyStudent(slug: string): Promise<{ error?: string }> {
  const a = await adminCtx(slug, { paid: false })
  if ('error' in a) return { error: a.error }
  const { ctx } = a
  await prisma.institutionAnthologyStudentConnection.deleteMany({ where: { institutionId: ctx.institution.id } })
  captureServerEvent(ctx.userId, 'he_anthology_student_disconnected', { institutionId: ctx.institution.id })
  await recordInstitutionAudit(ctx, 'crm.anthology_student_disconnected', { type: 'institution', id: ctx.institution.id })
  revalidatePath(`/i/${slug}`, 'layout')
  return {}
}
