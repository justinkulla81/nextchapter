'use server'

import { revalidatePath } from 'next/cache'
import { prisma } from '@/lib/prisma'
import { captureServerEvent } from '@/lib/posthog/server'
import { requireWorkspace } from '@/lib/higher-ed/access'
import { recordInstitutionAudit } from '@/lib/higher-ed/partner-audit'
import { institutionEntitlements } from '@/lib/plans/entitlements'
import { decryptToken, encryptToken } from '@/lib/security/token-crypto'
import { checkQueryUrl } from '@/lib/higher-ed/peoplesoft/map'
import { readQuery, syncPeopleSoft } from '@/lib/higher-ed/peoplesoft/sync'

// Admin > Roster > PeopleSoft Campus Solutions. Whole-institution settings.

async function adminCtx(slug: string, opts: { paid?: boolean } = { paid: true }) {
  const ctx = await requireWorkspace(slug, 'admin', { write: true })
  if (ctx.units?.length) return { error: 'Ask your institution admin: the PeopleSoft connection covers the whole institution.' } as const
  if (ctx.institution.isDemo) return { error: 'Demo colleges can’t connect a real PeopleSoft system.' } as const
  if (opts.paid && !institutionEntitlements({ plan: ctx.institution.plan }).crmExchange) return { error: 'The CRM exchange is on the paid plan.' } as const
  return { ctx } as const
}

export type PeopleSoftFormState = { ok?: boolean; message?: string; error?: string } | undefined

/** Runs the query once (a few rows) to check the login and the fields, then saves. A blank password keeps the saved one. */
export async function connectPeopleSoft(slug: string, _prev: PeopleSoftFormState, formData: FormData): Promise<PeopleSoftFormState> {
  const a = await adminCtx(slug)
  if ('error' in a) return { error: a.error }
  const { ctx } = a
  const field = (k: string) => String(formData.get(k) ?? '').trim()
  const affiliation = field('affiliation') === 'STUDENT' ? 'STUDENT' : 'ALUM'
  const existing = await prisma.institutionPeopleSoftConnection.findUnique({ where: { institutionId: ctx.institution.id }, select: { id: true, username: true, password: true, queryUrl: true } })
  const q = checkQueryUrl(field('queryUrl') || existing?.queryUrl || '')
  if ('error' in q) return { error: q.error }
  const username = field('username')
  if (!username) return { error: 'Enter the PeopleSoft user that runs the query.' }
  const password = field('password') || (existing && decryptToken(existing.username) === username ? decryptToken(existing.password) : '')
  if (!password) return { error: 'Enter the PeopleSoft user’s password.' }
  let matched: string[] = []
  try {
    const r = await readQuery(q.url, { username, password }, 5)
    if (!r.fields) return { error: `The login works, but ${q.queryName} returns nobody. Check its criteria in Query Manager.` }
    const m = r.fields
    matched = ['EMPLID', 'email', 'name', m.classYear && 'class year', m.degree && 'degree', m.major && 'major', m.deceased && 'date of death', m.ferpa && 'FERPA'].filter((x): x is string => !!x)
  } catch (e) {
    captureServerEvent(ctx.userId, 'he_peoplesoft_connect_failed', { institutionId: ctx.institution.id, host: q.host })
    return { error: e instanceof Error ? e.message : 'PeopleSoft could not be reached.' }
  }
  const data = { host: q.host, queryName: q.queryName, queryUrl: q.url, username: encryptToken(username), password: encryptToken(password), affiliation, connectedBy: ctx.email ?? ctx.userId, status: 'CONNECTED', lastError: null }
  if (existing) await prisma.institutionPeopleSoftConnection.update({ where: { id: existing.id }, data })
  else await prisma.institutionPeopleSoftConnection.create({ data: { ...data, institutionId: ctx.institution.id } })
  captureServerEvent(ctx.userId, 'he_peoplesoft_connected', { institutionId: ctx.institution.id, host: q.host, queryName: q.queryName, affiliation, matched, replaced: !!existing })
  await recordInstitutionAudit(ctx, existing ? 'crm.peoplesoft_updated' : 'crm.peoplesoft_connected', { type: 'institution', id: ctx.institution.id, detail: { host: q.host, query: q.queryName, affiliation } })
  revalidatePath(`/i/${slug}`, 'layout')
  return { ok: true, message: `Connected to ${q.queryName}. Fields found: ${matched.join(', ')}. The first sync runs tonight, or press Sync now.` }
}

export async function syncPeopleSoftNow(slug: string): Promise<{ error?: string; message?: string }> {
  const a = await adminCtx(slug)
  if ('error' in a) return { error: a.error }
  const { ctx } = a
  const r = await syncPeopleSoft(ctx.institution.id, { createdBy: ctx.email ?? ctx.userId })
  captureServerEvent(ctx.userId, 'he_peoplesoft_synced', { institutionId: ctx.institution.id, trigger: 'manual', read: r.read, imported: r.imported, updated: r.updated, error: r.error ?? null })
  revalidatePath(`/i/${slug}`, 'layout')
  if (r.error) return { error: r.error }
  const left = Object.values(r.skipped).reduce((n, x) => n + x, 0)
  return { message: `${r.read.toLocaleString('en-US')} rows read: ${r.imported} added, ${r.updated} updated, ${r.unchanged} unchanged${left ? `, ${left} left out (deceased, FERPA-restricted or no email)` : ''}${r.errors ? `, ${r.errors} rows with problems (see the import history)` : ''}.` }
}

export async function disconnectPeopleSoft(slug: string): Promise<{ error?: string }> {
  const a = await adminCtx(slug, { paid: false })
  if ('error' in a) return { error: a.error }
  const { ctx } = a
  await prisma.institutionPeopleSoftConnection.deleteMany({ where: { institutionId: ctx.institution.id } })
  captureServerEvent(ctx.userId, 'he_peoplesoft_disconnected', { institutionId: ctx.institution.id })
  await recordInstitutionAudit(ctx, 'crm.peoplesoft_disconnected', { type: 'institution', id: ctx.institution.id })
  revalidatePath(`/i/${slug}`, 'layout')
  return {}
}
