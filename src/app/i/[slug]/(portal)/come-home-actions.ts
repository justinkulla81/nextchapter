'use server'

// A partner college's Come home campaign, from its own partner space (src/lib/alumni/come-home.ts). The college comes from the
// signed-in person's own access (ctx.partnerIds), never from the form. No staff step at the organization: the college starts it,
// shares it and sends its one invitation itself.

import { revalidatePath } from 'next/cache'
import { requireWorkspace } from '@/lib/higher-ed/access'
import { captureServerEvent } from '@/lib/posthog/server'
import { collegeListRows, inviteAlumni, previewAlumni, remindAlumni, startComeHome } from '@/lib/alumni/come-home-server'
import { MAX_ALUMNI_PER_SEND } from '@/lib/alumni/come-home'
import type { RosterRow } from '@/lib/workforce/bulk-invite'

export type ComeHomeResult = { ok?: boolean; error?: string; message?: string } | undefined

async function college(slug: string) {
  const ctx = await requireWorkspace(slug, 'partnerview', { write: true })
  const partnerId = ctx.partnerIds?.[0]
  return partnerId ? { ctx, partnerId } : null
}

const NO_PARTNER = 'We could not find your partner page. Ask the person who gave you access.'

export async function startComeHomeAction(slug: string, _prev: ComeHomeResult, _f: FormData): Promise<ComeHomeResult> {
  const c = await college(slug)
  if (!c) return { error: NO_PARTNER }
  const r = await startComeHome({ institutionId: c.ctx.institution.id, partnerId: c.partnerId, userId: c.ctx.userId })
  if ('error' in r) return { error: r.error }
  revalidatePath(`/i/${slug}`, 'layout')
  return { ok: true, message: r.created ? 'Your Come home campaign is live. Share the link below.' : 'Your campaign was already live.' }
}

/** The preview for the alumni list form: each row with why it is kept or skipped. */
export async function previewAlumniAction(slug: string, text: string): Promise<{ rows: RosterRow[]; error?: string }> {
  const c = await college(slug)
  if (!c) return { rows: [], error: NO_PARTNER }
  return previewAlumni({ institutionId: c.ctx.institution.id, partnerId: c.partnerId, text })
}

export async function inviteAlumniAction(slug: string, text: string, _option: string, _rows: number): Promise<ComeHomeResult> {
  const c = await college(slug)
  if (!c) return { error: NO_PARTNER }
  const r = await inviteAlumni({ institutionId: c.ctx.institution.id, partnerId: c.partnerId, text, userId: c.ctx.userId, replyTo: c.ctx.email, source: 'csv' })
  if (r.error) return { error: r.error }
  revalidatePath(`/i/${slug}`, 'layout')
  return { ok: true, message: `${r.demo ? 'Demo: nothing was emailed. ' : ''}Sent ${r.sent.toLocaleString('en-US')} ${r.sent === 1 ? 'invitation' : 'invitations'} in your college’s name${r.skipped ? `; ${r.skipped.toLocaleString('en-US')} skipped` : ''}. Each alum gets one, and at most one reminder.` }
}

/** The college's own NextChapter alumni list: what would be sent, before Send. */
export async function previewCollegeListAction(slug: string): Promise<{ error?: string; ready: number; skipped: number; total: number }> {
  const c = await college(slug)
  if (!c) return { error: NO_PARTNER, ready: 0, skipped: 0, total: 0 }
  const r = await collegeListRows({ institutionId: c.ctx.institution.id, partnerId: c.partnerId, userId: c.ctx.userId })
  if (!r.available) return { error: r.reason, ready: 0, skipped: 0, total: 0 }
  const ready = r.rows.filter((x) => x.status === 'ok').length
  captureServerEvent(c.ctx.userId, 'come_home_college_list_previewed', { institutionId: c.ctx.institution.id, partnerId: c.partnerId, total: r.collegeTotal, ready })
  return { ready, skipped: r.rows.length - ready, total: r.collegeTotal }
}

export async function inviteCollegeListAction(slug: string, _prev: ComeHomeResult, _f: FormData): Promise<ComeHomeResult> {
  const c = await college(slug)
  if (!c) return { error: NO_PARTNER }
  const list = await collegeListRows({ institutionId: c.ctx.institution.id, partnerId: c.partnerId, userId: c.ctx.userId })
  if (!list.available) return { error: list.reason }
  const ready = list.rows.filter((x) => x.status === 'ok').slice(0, MAX_ALUMNI_PER_SEND)
  const r = await inviteAlumni({ institutionId: c.ctx.institution.id, partnerId: c.partnerId, rows: ready, userId: c.ctx.userId, replyTo: c.ctx.email, source: 'college_list' })
  if (r.error) return { error: r.error }
  revalidatePath(`/i/${slug}`, 'layout')
  const more = list.rows.filter((x) => x.status === 'ok').length - ready.length
  return { ok: true, message: `Sent ${r.sent.toLocaleString('en-US')} ${r.sent === 1 ? 'invitation' : 'invitations'} in your college’s name.${more > 0 ? ` ${more.toLocaleString('en-US')} more are ready: press Send again.` : ''}` }
}

export async function remindAlumniAction(slug: string, _prev: ComeHomeResult, _f: FormData): Promise<ComeHomeResult> {
  const c = await college(slug)
  if (!c) return { error: NO_PARTNER }
  const r = await remindAlumni({ institutionId: c.ctx.institution.id, partnerId: c.partnerId, userId: c.ctx.userId, replyTo: c.ctx.email })
  if (r.error) return { error: r.error }
  revalidatePath(`/i/${slug}`, 'layout')
  return { ok: true, message: `Sent ${r.sent.toLocaleString('en-US')} ${r.sent === 1 ? 'reminder' : 'reminders'}. That was each person’s one reminder.` }
}
