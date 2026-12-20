'use server'

import { revalidatePath } from 'next/cache'
import { prisma } from '@/lib/prisma'
import { captureServerEvent } from '@/lib/posthog/server'
import { requireWorkspace } from '@/lib/higher-ed/access'
import { recordInstitutionAudit } from '@/lib/higher-ed/partner-audit'
import { institutionEntitlements } from '@/lib/plans/entitlements'
import { decryptToken, encryptToken } from '@/lib/security/token-crypto'
import { MoodleSession } from '@/lib/higher-ed/moodle/client'
import { checkMoodleUrl, isMoodleToken, rosterRecord } from '@/lib/higher-ed/moodle/map'
import { syncMoodle } from '@/lib/higher-ed/moodle/sync'

// Admin > Roster > Moodle. Whole-institution settings.

async function adminCtx(slug: string, opts: { paid?: boolean } = { paid: true }) {
  const ctx = await requireWorkspace(slug, 'admin', { write: true })
  if (ctx.units?.length) return { error: 'Ask your institution admin: the Moodle connection covers the whole institution.' } as const
  if (ctx.institution.isDemo) return { error: 'Demo colleges can’t connect a real Moodle.' } as const
  if (opts.paid && !institutionEntitlements({ plan: ctx.institution.plan }).crmExchange) return { error: 'The CRM exchange is on the paid plan.' } as const
  return { ctx } as const
}

export type MoodleFormState = { ok?: boolean; message?: string; error?: string; cohorts?: { id: string; name: string }[]; suggested?: string } | undefined

/**
 * Two steps in one form. Without a cohort: checks the token and returns the site's cohorts (one named Alumni
 * suggested). With one: reads the first members' details, then saves. A blank token keeps the saved one.
 */
export async function connectMoodle(slug: string, _prev: MoodleFormState, formData: FormData): Promise<MoodleFormState> {
  const a = await adminCtx(slug)
  if ('error' in a) return { error: a.error }
  const { ctx } = a
  const field = (k: string) => String(formData.get(k) ?? '').trim()
  const affiliation = field('affiliation') === 'STUDENT' ? 'STUDENT' : 'ALUM'
  const u = checkMoodleUrl(field('baseUrl'))
  if ('error' in u) return { error: u.error }
  const existing = await prisma.institutionMoodleConnection.findUnique({ where: { institutionId: ctx.institution.id }, select: { id: true, token: true, baseUrl: true } })
  const token = field('token') || (existing && existing.baseUrl === u.base ? decryptToken(existing.token) : '')
  if (!token) return { error: 'Paste the web service token (32 letters and digits, from Manage tokens).' }
  if (!isMoodleToken(token)) return { error: 'A Moodle token is 32 letters and digits. Copy it again from Site administration, Server, Web services, Manage tokens.' }
  const session = new MoodleSession({ base: u.base, token })

  let cohorts: { id: string; name: string }[]
  try {
    cohorts = (await session.cohorts()).map(({ id, name }) => ({ id, name }))
  } catch (e) {
    captureServerEvent(ctx.userId, 'he_moodle_connect_failed', { institutionId: ctx.institution.id, step: 'credentials' })
    return { error: e instanceof Error ? e.message : 'Moodle could not be reached.' }
  }
  const cohortId = field('cohortId')
  if (!cohortId) {
    if (!cohorts.length) return { error: 'The token works, but Moodle has no cohorts it can see. Make a site cohort of the people to bring in (Site administration, Users, Cohorts).' }
    return { cohorts, suggested: cohorts.find((c) => /alum/i.test(c.name))?.id ?? '', message: 'The token works. Now pick the cohort to bring in.' }
  }
  const cohort = cohorts.find((c) => c.id === cohortId)
  if (!cohort) return { error: 'That cohort isn’t in Moodle any more. Pick again.', cohorts }
  let members = 0
  let usable = 0
  try {
    const ids = await session.memberIds(cohort.id)
    members = ids.length
    if (members) {
      const users = await session.users(ids.slice(0, 100), Date.now() + 60_000)
      usable = users.filter((x) => !('skip' in rosterRecord(x, affiliation))).length
    }
  } catch (e) {
    captureServerEvent(ctx.userId, 'he_moodle_connect_failed', { institutionId: ctx.institution.id, step: 'members' })
    return { error: e instanceof Error ? e.message : 'Moodle could not be reached.', cohorts }
  }
  if (!members) return { error: `“${cohort.name}” has nobody in it. Pick another cohort.`, cohorts }
  if (!usable) return { error: `The people in “${cohort.name}” came back without email or name. Give the token’s user moodle/user:viewdetails, moodle/user:viewalldetails and moodle/site:viewuseridentity, and keep email in Show user identity.`, cohorts }
  const data = { baseUrl: u.base, token: encryptToken(token), cohortId: cohort.id, cohortName: cohort.name, affiliation, connectedBy: ctx.email ?? ctx.userId, status: 'CONNECTED', lastError: null }
  if (existing) await prisma.institutionMoodleConnection.update({ where: { id: existing.id }, data })
  else await prisma.institutionMoodleConnection.create({ data: { ...data, institutionId: ctx.institution.id } })
  captureServerEvent(ctx.userId, 'he_moodle_connected', { institutionId: ctx.institution.id, host: u.host, cohortId: cohort.id, members, affiliation, replaced: !!existing })
  await recordInstitutionAudit(ctx, existing ? 'crm.moodle_updated' : 'crm.moodle_connected', { type: 'institution', id: ctx.institution.id, detail: { site: u.base, cohort: cohort.name, affiliation } })
  revalidatePath(`/i/${slug}`, 'layout')
  return { ok: true, message: `Connected to “${cohort.name}” (${members.toLocaleString('en-US')} people). The first sync runs tonight, or press Sync now.` }
}

export async function syncMoodleNow(slug: string): Promise<{ error?: string; message?: string }> {
  const a = await adminCtx(slug)
  if ('error' in a) return { error: a.error }
  const { ctx } = a
  const r = await syncMoodle(ctx.institution.id, { createdBy: ctx.email ?? ctx.userId })
  captureServerEvent(ctx.userId, 'he_moodle_synced', { institutionId: ctx.institution.id, trigger: 'manual', read: r.read, imported: r.imported, updated: r.updated, error: r.error ?? null })
  revalidatePath(`/i/${slug}`, 'layout')
  if (r.error) return { error: r.error }
  const left = Object.values(r.skipped).reduce((n, x) => n + x, 0)
  return { message: `${r.read.toLocaleString('en-US')} people in the cohort: ${r.imported} added, ${r.updated} updated, ${r.unchanged} unchanged${left ? `, ${left} left out (suspended, hidden from the token, or no email or name)` : ''}${r.errors ? `, ${r.errors} rows with problems (see the import history)` : ''}.` }
}

export async function disconnectMoodle(slug: string): Promise<{ error?: string }> {
  const a = await adminCtx(slug, { paid: false })
  if ('error' in a) return { error: a.error }
  const { ctx } = a
  await prisma.institutionMoodleConnection.deleteMany({ where: { institutionId: ctx.institution.id } })
  captureServerEvent(ctx.userId, 'he_moodle_disconnected', { institutionId: ctx.institution.id })
  await recordInstitutionAudit(ctx, 'crm.moodle_disconnected', { type: 'institution', id: ctx.institution.id })
  revalidatePath(`/i/${slug}`, 'layout')
  return {}
}
