'use server'

// Rapid response outreach on a layoff notice in the organization's region. Its own contacts stay on its side (LayoffOutreach), never
// on NextChapter's CRM. "Offer rapid response" returns a draft the organization sends from its own mail; NextChapter sends nothing.

import { revalidatePath } from 'next/cache'
import { requireWorkspace } from '@/lib/higher-ed/access'
import { prisma } from '@/lib/prisma'
import { captureServerEvent } from '@/lib/posthog/server'
import { mainOrigin } from '@/lib/org-hosts'
import { contactsForNotices, offerContext } from '@/lib/workforce/layoff-outreach'
import { followUpDate, rapidResponseDraft, validateOrgContact } from '@/lib/workforce/layoff-outreach-core'
import type { Draft } from '@/lib/workforce/relocators-core'

export type OutreachResult = { ok?: boolean; message?: string; error?: string; draft?: Draft } | undefined

const done = (slug: string) => revalidatePath(`/i/${slug}`, 'layout')
const fields = (f: FormData) => ({ get: (k: string) => { const x = f.get(k); return typeof x === 'string' ? x : null } })
const NOT_READY = 'Layoff outreach is being switched on for your organization. Try again in a few minutes.'

async function hub(slug: string) {
  return requireWorkspace(slug, 'hub', { write: true })
}

const noticeFor = (id: string) => prisma.warnNotice.findUnique({ where: { id }, select: { id: true, employer: true, employees: true, companyId: true, promotedOrgId: true, workforceBoardId: true } })


/** The organization adds its own contact at the company. Kept on its side. */
export async function addLayoffContact(slug: string, warnNoticeId: string, _prev: OutreachResult, f: FormData): Promise<OutreachResult> {
  const ctx = await hub(slug)
  const notice = await noticeFor(warnNoticeId)
  if (!notice) return { error: 'That layoff notice is gone. Reload the page.' }
  const v = validateOrgContact(fields(f))
  if ('error' in v) return { error: v.error }
  const c = v.value
  const row = await prisma.layoffOutreach
    .create({ data: { institutionId: ctx.institution.id, warnNoticeId, kind: 'CONTACT', contactName: c.name, contactTitle: c.title, contactEmail: c.email, contactPhone: c.phone, note: c.note, shareWithNc: c.shareWithNc, createdBy: ctx.email ?? ctx.userId }, select: { id: true } })
    .catch(() => null)
  if (!row) return { error: NOT_READY }
  captureServerEvent(ctx.userId, 'warn_contact_added', { institutionId: ctx.institution.id, warnNoticeId, outreachId: row.id, hasEmail: !!c.email, hasPhone: !!c.phone, hasTitle: !!c.title, shareWithNc: c.shareWithNc })
  done(slug)
  return { ok: true, message: `Added ${c.name}. Your team sees them on this layoff.` }
}

/**
 * "Offer rapid response": the email to the chosen contact, and a log line on the notice with a follow-up date in three working days.
 * A NextChapter contact is only ever addressed when Hunter called their address deliverable (checked again here, not trusted from
 * the form).
 */
export async function draftRapidResponseOffer(slug: string, warnNoticeId: string, _prev: OutreachResult, f: FormData): Promise<OutreachResult> {
  const ctx = await hub(slug)
  const notice = await noticeFor(warnNoticeId)
  if (!notice) return { error: 'That layoff notice is gone. Reload the page.' }
  const key = fields(f).get('contact') ?? ''
  let contact: { name: string | null; email: string | null; title: string | null } = { name: null, email: null, title: null }
  let from: 'nc' | 'org' | 'none' = 'none'
  if (key.startsWith('nc:')) {
    const list = (await contactsForNotices([notice])).get(notice.id) ?? []
    const c = list.find((x) => x.key === key)
    if (!c) return { error: 'That contact is no longer at this company. Choose another.' }
    contact = { name: c.name, email: c.email, title: c.title }
    from = 'nc'
  } else if (key.startsWith('org:')) {
    const c = await prisma.layoffOutreach.findFirst({ where: { id: key.slice(4), institutionId: ctx.institution.id, warnNoticeId, kind: 'CONTACT' }, select: { contactName: true, contactEmail: true, contactTitle: true } }).catch(() => null)
    if (!c) return { error: 'That contact was removed. Choose another.' }
    contact = { name: c.contactName, email: c.contactEmail, title: c.contactTitle }
    from = 'org'
  }
  const page = await prisma.rapidResponse.findFirst({ where: { institutionId: ctx.institution.id, warnNoticeId, isActive: true }, orderBy: { createdAt: 'desc' }, select: { id: true } })
  const org = ctx.institution.programBrandName ?? ctx.institution.name
  const offer = await offerContext(ctx.institution.id, notice.workforceBoardId)
  const draft = rapidResponseDraft({ org, employer: notice.employer, contactName: contact.name, contactEmail: contact.email, workers: notice.employees, signUpUrl: page ? `${mainOrigin()}/i/${slug}/rapid/${page.id}` : null, sender: null, ...offer })
  const followUpOn = followUpDate(new Date())
  const row = await prisma.layoffOutreach
    .create({ data: { institutionId: ctx.institution.id, warnNoticeId, kind: 'OFFER', contactName: contact.name, contactTitle: contact.title, contactEmail: contact.email, followUpOn, createdBy: ctx.email ?? ctx.userId }, select: { id: true } })
    .catch(() => null)
  if (!row) return { error: NOT_READY }
  captureServerEvent(ctx.userId, 'rapid_response_offer_drafted', { institutionId: ctx.institution.id, warnNoticeId, outreachId: row.id, contactFrom: from, hasRecipient: !!draft.to, hasSignUpPage: !!page })
  captureServerEvent(ctx.userId, 'layoff_outreach_drafted', { institutionId: ctx.institution.id, noticeId: warnNoticeId, outreachId: row.id, hiringMembers: offer.hiringMembers, hasBoard: !!offer.boardName, hasSignUpPage: !!page })
  done(slug)
  const when = new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'short', day: 'numeric', timeZone: 'UTC' }).format(followUpOn)
  return { ok: true, draft, message: `Your offer is ready. Send it from your own email. We'll remind you to follow up on ${when}.` }
}

/** The follow-up is done (they answered, or the team called). Clears the to-do. */
export async function markOutreachFollowedUp(slug: string, outreachId: string): Promise<{ error?: string; message?: string }> {
  const ctx = await hub(slug)
  const r = await prisma.layoffOutreach.updateMany({ where: { id: outreachId, institutionId: ctx.institution.id, kind: 'OFFER', doneAt: null }, data: { doneAt: new Date() } }).catch(() => ({ count: 0 }))
  if (!r.count) return { error: 'That follow-up is already done. Reload the page.' }
  captureServerEvent(ctx.userId, 'rapid_response_followup_done', { institutionId: ctx.institution.id, outreachId })
  done(slug)
  return { message: 'Marked done.' }
}

/**
 * "The employer said yes": the offer's status moves from contacted to accepted (a LayoffOutreach row of kind ACCEPTED). Their people
 * then sign up on the layoff's page; each is anonymous until they ask for help (src/lib/workforce/member-anonymity.ts).
 */
export async function markLayoffAccepted(slug: string, warnNoticeId: string): Promise<{ error?: string; message?: string }> {
  const ctx = await hub(slug)
  const offered = await prisma.layoffOutreach.findFirst({ where: { institutionId: ctx.institution.id, warnNoticeId, kind: 'OFFER' }, select: { id: true } }).catch(() => null)
  if (!offered) return { error: 'Reach out to the employer first, then mark their answer here.' }
  const already = await prisma.layoffOutreach.findFirst({ where: { institutionId: ctx.institution.id, warnNoticeId, kind: 'ACCEPTED' }, select: { id: true } }).catch(() => null)
  if (already) return { message: 'Already marked accepted.' }
  const row = await prisma.layoffOutreach.create({ data: { institutionId: ctx.institution.id, warnNoticeId, kind: 'ACCEPTED', createdBy: ctx.email ?? ctx.userId }, select: { id: true } }).catch(() => null)
  if (!row) return { error: NOT_READY }
  // The follow-up reminder is answered.
  await prisma.layoffOutreach.updateMany({ where: { institutionId: ctx.institution.id, warnNoticeId, kind: 'OFFER', doneAt: null }, data: { doneAt: new Date() } }).catch(() => null)
  captureServerEvent(ctx.userId, 'layoff_outreach_accepted', { institutionId: ctx.institution.id, noticeId: warnNoticeId, outreachId: row.id })
  done(slug)
  return { message: 'Marked accepted. Send them the sign-up link for their team.' }
}
