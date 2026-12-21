'use server'

// The employer relocation network (src/lib/workforce/relocation-network.ts): job tags, the employer pledge, the pledge invitation and
// the monthly mover-interest report. Staff act from Talent Hub (hub workspace); a member employer's hiring contact from "Your company".

import { revalidatePath } from 'next/cache'
import { captureServerEvent } from '@/lib/posthog/server'
import { employerRoleError, requireEmployerRole, requireWorkspace } from '@/lib/higher-ed/access'
import { prisma } from '@/lib/prisma'
import { memberCompanyFor } from '@/lib/workforce/company-portal'
import { EMPLOYER_TAG, employerProfileFor } from '@/lib/higher-ed/employers'
import { isSettableTag, moveWindow, moverReportMonth, type SettableTag } from '@/lib/workforce/relocation-network'
import { notifyOrgRelocation, sendMoverReport, sendPledgeInvite, setJobTag, setPledge } from '@/lib/workforce/relocation-network-server'

export type RelocResult = { error?: string; ok?: boolean; message?: string } | undefined

const str = (f: FormData, k: string) => String(f.get(k) ?? '').trim()

function readTag(f: FormData): { tag: SettableTag | null; months: number | null } | { error: string } {
  const tag = tagOf(str(f, 'tag'))
  if (tag === undefined) return { error: 'Pick a tag.' }
  const months = tag === 'remote_then_move' ? moveWindow(str(f, 'months')) : null
  if (tag === 'remote_then_move' && months === null) return { error: 'Give the months to move in as a whole number from 1 to 24.' }
  return { tag, months }
}
function tagOf(v: string): SettableTag | null | undefined {
  if (v === '' || v === 'none') return null
  return isSettableTag(v) ? v : undefined
}

// ── Staff ────────────────────────────────────────────────────────────────

/** Staff tag a job their organization or a member employer posted, or a live public job, on the employer's behalf. */
export async function setJobRelocationTagAction(slug: string, _prev: RelocResult, f: FormData): Promise<RelocResult> {
  const ctx = await requireWorkspace(slug, 'hub', { write: true })
  const postingId = str(f, 'postingId')
  const t = readTag(f)
  if ('error' in t) return { error: t.error }
  const job = await prisma.exclusiveJobPosting.findFirst({
    where: { id: postingId, archivedAt: null, OR: [{ postedThroughInstitutionId: ctx.institution.id }, { institutionScopeId: ctx.institution.id }, { institutionScopeId: null, status: 'approved' }] },
    select: { id: true, title: true, companyName: true },
  })
  if (!job) return { error: 'That job is gone or closed. Reload the page.' }
  const r = await setJobTag({ postingId: job.id, tag: t.tag, months: t.months, source: 'staff', institutionId: ctx.institution.id, setBy: ctx.email ?? ctx.userId })
  if ('error' in r) return { error: r.error }
  captureServerEvent(ctx.userId, 'job_relocation_tag_set', { jobId: job.id, tag: t.tag ?? 'none', by: 'staff', institutionId: ctx.institution.id, months: t.months })
  if (r.isNew && t.tag) await notifyOrgRelocation(ctx.userId, { kind: 'job_tagged', institutionId: ctx.institution.id, postingId: job.id, title: job.title, companyName: job.companyName, tag: t.tag, by: 'staff' })
  revalidatePath(`/i/${slug}`, 'layout')
  return { ok: true, message: t.tag ? 'Saved. The job shows the tag.' : 'Tag removed.' }
}

/** Staff record the pledge for a member employer that gave it by phone or email (logged with who recorded it), or take it back. */
export async function recordPledgeAction(slug: string, _prev: RelocResult, f: FormData): Promise<RelocResult> {
  const ctx = await requireWorkspace(slug, 'hub', { write: true })
  const companyId = str(f, 'companyId')
  const on = str(f, 'on') === '1'
  const r = await setPledge({ institutionId: ctx.institution.id, memberCompanyId: companyId, on, by: ctx.email ?? ctx.userId, role: 'staff' })
  if ('error' in r) return { error: r.error }
  if (on) {
    captureServerEvent(ctx.userId, 'employer_relocation_pledged', { companyId, orgId: ctx.institution.id, by: 'staff' })
    if (r.changed) await notifyOrgRelocation(ctx.userId, { kind: 'pledge', institutionId: ctx.institution.id, memberCompanyId: companyId, companyName: r.companyName, by: 'staff' })
  } else captureServerEvent(ctx.userId, 'employer_relocation_pledge_withdrawn', { companyId, orgId: ctx.institution.id, by: 'staff' })
  revalidatePath(`/i/${slug}`, 'layout')
  return { ok: true, message: on ? `Recorded for ${r.companyName}, with your name on it.` : `Taken back for ${r.companyName}.` }
}

export async function sendPledgeInviteAction(slug: string, _prev: RelocResult, f: FormData): Promise<RelocResult> {
  const ctx = await requireWorkspace(slug, 'hub', { write: true })
  const companyId = str(f, 'companyId')
  const r = await sendPledgeInvite({ institutionId: ctx.institution.id, memberCompanyId: companyId, subject: str(f, 'subject'), body: String(f.get('body') ?? ''), by: ctx.email ?? ctx.userId, replyTo: ctx.email ?? null })
  if ('error' in r) return { error: r.error }
  captureServerEvent(ctx.userId, 'employer_pledge_invite_sent', { companyId, orgId: ctx.institution.id, emailed: r.sent })
  revalidatePath(`/i/${slug}`, 'layout')
  return { ok: true, message: r.sent ? `Sent to ${r.to}.` : `Demo: nothing is emailed. In your own account this goes to ${r.to}.` }
}

export async function sendMoverReportAction(slug: string, _prev: RelocResult, f: FormData): Promise<RelocResult> {
  const ctx = await requireWorkspace(slug, 'hub', { write: true })
  const companyId = str(f, 'companyId')
  const month = moverReportMonth().key
  const r = await sendMoverReport({ institutionId: ctx.institution.id, memberCompanyId: companyId, subject: str(f, 'subject'), body: String(f.get('body') ?? ''), by: ctx.email ?? ctx.userId, replyTo: ctx.email ?? null, month })
  if ('error' in r) return { error: r.error }
  captureServerEvent(ctx.userId, 'employer_mover_report_sent', { companyId, orgId: ctx.institution.id, month, emailed: r.sent })
  revalidatePath(`/i/${slug}`, 'layout')
  return { ok: true, message: r.sent ? `Sent to ${r.to}.` : `Demo: nothing is emailed. In your own account this goes to ${r.to}.` }
}

// ── The member employer ──────────────────────────────────────────────────

async function employer(slug: string) {
  const ctx = await requireEmployerRole(slug, 'hiring')
  if (!ctx) return { error: employerRoleError('hiring') }
  const c = await memberCompanyFor(ctx)
  if (!c) return { error: 'Your login isn’t connected to a member company. Ask the organization for an invite.' }
  return { ctx, c }
}

export async function setOwnPledgeAction(slug: string, _prev: RelocResult, f: FormData): Promise<RelocResult> {
  const e = await employer(slug)
  if ('error' in e) return { error: e.error }
  if (e.ctx.readOnly) return { error: 'This is a read-only preview, so nothing is saved.' }
  const on = str(f, 'on') === '1'
  const r = await setPledge({ institutionId: e.ctx.institution.id, memberCompanyId: e.c.id, on, by: e.ctx.email ?? e.ctx.userId, role: 'employer' })
  if ('error' in r) return { error: r.error }
  if (on) {
    captureServerEvent(e.ctx.userId, 'employer_relocation_pledged', { companyId: e.c.id, orgId: e.ctx.institution.id, by: 'employer' })
    if (r.changed) await notifyOrgRelocation(e.ctx.userId, { kind: 'pledge', institutionId: e.ctx.institution.id, memberCompanyId: e.c.id, companyName: r.companyName, by: 'employer' })
  } else captureServerEvent(e.ctx.userId, 'employer_relocation_pledge_withdrawn', { companyId: e.c.id, orgId: e.ctx.institution.id, by: 'employer' })
  revalidatePath(`/i/${slug}`, 'layout')
  return { ok: true, message: on ? 'Done. Your jobs and profile now show it.' : 'Taken back. The badge is off your jobs.' }
}

/** The employer tags one of its own jobs. */
export async function setOwnJobRelocationTagAction(slug: string, _prev: RelocResult, f: FormData): Promise<RelocResult> {
  const e = await employer(slug)
  if ('error' in e) return { error: e.error }
  if (e.ctx.readOnly) return { error: 'This is a read-only preview, so nothing is saved.' }
  const t = readTag(f)
  if ('error' in t) return { error: t.error }
  const profileId = await employerProfileFor(e.ctx)
  const job = await prisma.exclusiveJobPosting.findFirst({
    where: {
      id: str(f, 'postingId'),
      archivedAt: null,
      OR: [
        ...(profileId ? [{ addedBy: `${EMPLOYER_TAG}${profileId}` }] : []),
        { postedThroughInstitutionId: e.ctx.institution.id, companyName: { equals: e.c.name, mode: 'insensitive' as const } },
      ],
    },
    select: { id: true, title: true, companyName: true },
  })
  if (!job) return { error: 'That job is gone, or it is not one of yours.' }
  const r = await setJobTag({ postingId: job.id, tag: t.tag, months: t.months, source: 'employer', institutionId: e.ctx.institution.id, setBy: e.ctx.email ?? e.ctx.userId })
  if ('error' in r) return { error: r.error }
  captureServerEvent(e.ctx.userId, 'job_relocation_tag_set', { jobId: job.id, tag: t.tag ?? 'none', by: 'employer', institutionId: e.ctx.institution.id, months: t.months })
  if (r.isNew && t.tag) await notifyOrgRelocation(e.ctx.userId, { kind: 'job_tagged', institutionId: e.ctx.institution.id, postingId: job.id, title: job.title, companyName: job.companyName, tag: t.tag, by: 'employer' })
  revalidatePath(`/i/${slug}`, 'layout')
  return { ok: true, message: t.tag ? 'Saved. The job shows the tag.' : 'Tag removed.' }
}
