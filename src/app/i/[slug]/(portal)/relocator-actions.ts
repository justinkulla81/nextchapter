'use server'

// Relocator handoffs: a partner or a member employer flags someone moving to the region; the organization matches them to open jobs,
// nudges a member employer with an intro it sends itself, or hands them to a partner. NextChapter sends nothing: every message comes
// back as a draft (copy, mailto or a compose link) the person sends from their own mail.

import { revalidatePath } from 'next/cache'
import type { Prisma } from '@prisma/client'
import { requireWorkspace } from '@/lib/higher-ed/access'
import { prisma } from '@/lib/prisma'
import { captureServerEvent } from '@/lib/posthog/server'
import { notifyRelocatorIntro } from '@/lib/notifications/org-feed-sources'
import { mainOrigin } from '@/lib/org-hosts'
import { memberCompanyFor } from '@/lib/workforce/company-portal'
import { readLocal } from '@/lib/workforce/local'
import { loadRegionJobs } from '@/components/higher-ed/screens-hub-jobs'
import { mayName } from '@/lib/workforce/relocators'
import {
  advance, handoffDraft, introDraft, inviteDraft, isRelocatorStatus, matchJobs, readMatches, relocatorFeedItem, relocatorStatusLabel, validateRelocator, withLog,
  type Draft, type FlagSource, type LogEntry,
} from '@/lib/workforce/relocators-core'

export type RelocatorResult = { ok?: boolean; message?: string; error?: string; draft?: Draft } | undefined

const done = (slug: string) => revalidatePath(`/i/${slug}`, 'layout')
const fields = (f: FormData) => ({ get: (k: string) => { const x = f.get(k); return typeof x === 'string' ? x : null } })
const entry = (by: string, kind: LogEntry['kind'], text: string): LogEntry => ({ at: new Date().toISOString(), by, kind, text })
const json = (v: unknown) => v as Prisma.InputJsonValue
const NOT_READY = 'Relocators are being switched on for your organization. Try again in a few minutes.'

async function hub(slug: string) {
  return requireWorkspace(slug, 'hub', { write: true })
}

async function load(institutionId: string, id: string) {
  return prisma.relocatorHandoff.findFirst({ where: { id, institutionId } }).catch(() => null)
}

/** Flag a person moving to the region. `as` is the side flagging: a partner, a member employer or the organization's own staff. */
export async function flagRelocator(slug: string, as: FlagSource, _prev: RelocatorResult, f: FormData): Promise<RelocatorResult> {
  const ctx = await requireWorkspace(slug, as === 'PARTNER' ? 'partnerview' : as === 'EMPLOYER' ? 'employer' : 'hub', { write: true })
  let sourcePartnerId: string | null = null
  let sourceCompanyId: string | null = null
  let sourceName: string | null = null
  if (as === 'PARTNER') {
    const p = ctx.partnerIds?.[0] ? await prisma.ecosystemPartner.findFirst({ where: { id: ctx.partnerIds[0], institutionId: ctx.institution.id }, select: { id: true, name: true } }) : null
    if (!p) return { error: 'We could not find your partner page. Ask the person who gave you access.' }
    sourcePartnerId = p.id
    sourceName = p.name
  } else if (as === 'EMPLOYER') {
    const c = await memberCompanyFor(ctx)
    if (!c) return { error: 'We could not find your company. Ask the organization to connect your login.' }
    sourceCompanyId = c.id
    sourceName = c.name
  }
  const v = validateRelocator(fields(f))
  if ('error' in v) return { error: v.error }
  const r = v.value
  if (r.email) {
    const dup = await prisma.relocatorHandoff.findFirst({ where: { institutionId: ctx.institution.id, email: r.email, status: { notIn: ['CLOSED'] } }, select: { id: true } }).catch(() => null)
    if (dup) return { error: `${r.name} is already on the list. ${ctx.institution.programBrandName ?? ctx.institution.name} is working with them.` }
  }
  const member = r.email ? await prisma.institutionMember.findFirst({ where: { institutionId: ctx.institution.id, email: r.email }, select: { id: true } }) : null
  const by = ctx.email ?? ctx.userId
  const created = await prisma.relocatorHandoff
    .create({
      data: {
        institutionId: ctx.institution.id, source: as, sourcePartnerId, sourceCompanyId, sourceName, flaggedBy: by, ...r, memberId: member?.id ?? null,
        log: json([entry(by, 'FLAGGED', `Flagged by ${sourceName ?? 'your team'}`)]),
      },
      select: { id: true },
    })
    .catch(() => null)
  if (!created) return { error: NOT_READY }
  captureServerEvent(ctx.userId, 'relocator_flagged', { institutionId: ctx.institution.id, relocatorId: created.id, source: as, sourcePartnerId, sourceCompanyId, hasEmail: !!r.email, hasProfile: !!r.profileUrl, onRoster: !!member, hasField: !!r.field })
  // A partner or member employer handed someone over: the organization's feed and bell (staff adding someone need no notice).
  if (as !== 'STAFF') await notifyRelocatorIntro(ctx.institution.id, relocatorFeedItem({ id: created.id, sourceName, field: r.field, movingFrom: r.movingFrom, timing: r.timing })).catch(() => false)
  done(slug)
  const org = ctx.institution.programBrandName ?? ctx.institution.name
  return { ok: true, message: as === 'STAFF' ? `Added ${r.name}. Match them to open jobs next.` : `Thank you. ${org} has ${r.name} now and will follow up. You can see how it goes here.` }
}

/** Match a relocator to the region's open jobs and the jobs member employers posted. Saves the best five and marks them matched. */
export async function matchRelocator(slug: string, id: string): Promise<{ error?: string; message?: string }> {
  const ctx = await hub(slug)
  const r = await load(ctx.institution.id, id)
  if (!r) return { error: 'That person is not on your list any more. Reload the page.' }
  if (!r.field) return { error: 'Add their field first (such as “Finance manager”), so we know which jobs fit.' }
  const inst = await prisma.institution.findUnique({ where: { id: ctx.institution.id }, select: { enabledFeatures: true } })
  const local = readLocal(inst?.enabledFeatures)
  const [regionJobs, memberJobs, companies] = await Promise.all([
    local ? loadRegionJobs(local.anchorCity, local.anchorState).catch(() => []) : Promise.resolve([]),
    prisma.exclusiveJobPosting.findMany({
      where: { institutionScopeId: ctx.institution.id, status: 'approved', archivedAt: null },
      orderBy: { createdAt: 'desc' },
      take: 100,
      select: { id: true, title: true, companyName: true, url: true, location: true },
    }).catch(() => []),
    prisma.memberCompany.findMany({ where: { institutionId: ctx.institution.id }, select: { name: true }, take: 500 }),
  ])
  const matches = matchJobs(r.field, [...memberJobs, ...regionJobs.map((j) => ({ id: j.id, title: j.title, companyName: j.companyName, url: j.url, location: j.location }))], companies.map((c) => c.name))
  const by = ctx.email ?? ctx.userId
  const status = matches.length ? advance(r.status, 'MATCHED') : r.status
  await prisma.relocatorHandoff.update({
    where: { id },
    data: { matchedJobs: json(matches), matchedAt: new Date(), status, log: json(withLog(r.log, entry(by, 'MATCHED', matches.length ? `Matched to ${matches.length} open ${matches.length === 1 ? 'job' : 'jobs'}` : 'No open jobs fit yet'))) },
  })
  captureServerEvent(ctx.userId, 'relocator_matched', { institutionId: ctx.institution.id, relocatorId: id, matches: matches.length, memberMatches: matches.filter((m) => m.member).length, hasRegion: !!local })
  done(slug)
  if (!matches.length) return { message: local ? `No open jobs in ${local.label} fit “${r.field}” today. Try a broader field, or introduce them to an employer anyway.` : 'Set your region (Reports › Kept in region) so we can read the jobs near you.' }
  return { message: `Found ${matches.length} open ${matches.length === 1 ? 'job' : 'jobs'} that fit. Introduce them to the employer next.` }
}

/** Nudge a member employer: a short intro the organization sends itself. Anonymous unless the person joined and shared their profile. */
export async function nudgeCompany(slug: string, id: string, _prev: RelocatorResult, f: FormData): Promise<RelocatorResult> {
  const ctx = await hub(slug)
  const r = await load(ctx.institution.id, id)
  if (!r) return { error: 'That person is not on your list any more. Reload the page.' }
  const companyId = fields(f).get('companyId') ?? ''
  const company = companyId ? await prisma.memberCompany.findFirst({ where: { id: companyId, institutionId: ctx.institution.id }, select: { id: true, name: true, contactEmail: true, invitedEmail: true } }) : null
  if (!company) return { error: 'Choose the employer to introduce them to.' }
  const jobId = fields(f).get('jobId') ?? ''
  const job = jobId ? readMatches(r.matchedJobs).find((j) => j.id === jobId) ?? null : null
  const hiringContact = await prisma.memberCompanyContact.findFirst({ where: { memberCompanyId: company.id, roles: { has: 'HIRING' } }, orderBy: { createdAt: 'asc' }, select: { email: true } }).catch(() => null)
  const named = await mayName(r.memberId)
  const org = ctx.institution.programBrandName ?? ctx.institution.name
  const draft = introDraft({ org, company: company.name, to: hiringContact?.email ?? company.contactEmail ?? company.invitedEmail ?? null, person: r, named, job, sender: null })
  const by = ctx.email ?? ctx.userId
  await prisma.relocatorHandoff.update({
    where: { id },
    data: { status: advance(r.status, 'INTRODUCED'), log: json(withLog(r.log, entry(by, 'NUDGED', `Intro drafted to ${company.name}${job ? ` for ${job.title}` : ''}${named ? ' (named)' : ' (anonymous)'}`))) },
  })
  captureServerEvent(ctx.userId, 'company_nudged', { institutionId: ctx.institution.id, relocatorId: id, companyId: company.id, jobId: job?.id ?? null, named, hasRecipient: !!draft.to })
  done(slug)
  return { ok: true, draft, message: draft.to ? `Your intro to ${company.name} is ready. Send it from your own email.` : `Your intro is ready. ${company.name} has no contact on file: add their address before you send it.` }
}

/** Hand a relocator to a partner (training, a program, a job center). The partner sees it in their Partner Hub. */
export async function handToPartner(slug: string, id: string, _prev: RelocatorResult, f: FormData): Promise<RelocatorResult> {
  const ctx = await hub(slug)
  const r = await load(ctx.institution.id, id)
  if (!r) return { error: 'That person is not on your list any more. Reload the page.' }
  const partnerId = fields(f).get('partnerId') ?? ''
  const partner = partnerId ? await prisma.ecosystemPartner.findFirst({ where: { id: partnerId, institutionId: ctx.institution.id, status: { not: 'DECLINED' } }, select: { id: true, name: true, claimEmail: true } }) : null
  if (!partner) return { error: 'Choose the partner to hand them to.' }
  const ask = (fields(f).get('ask') ?? '').trim().slice(0, 600) || null
  const contact = await prisma.ecosystemPartnerContact.findFirst({ where: { partnerId: partner.id }, orderBy: { createdAt: 'asc' }, select: { email: true } }).catch(() => null)
  const named = await mayName(r.memberId)
  const org = ctx.institution.programBrandName ?? ctx.institution.name
  const draft = handoffDraft({ org, partner: partner.name, to: contact?.email ?? partner.claimEmail ?? null, person: r, named, ask })
  const by = ctx.email ?? ctx.userId
  await prisma.relocatorHandoff.update({
    where: { id },
    data: { handedToPartnerId: partner.id, handedAt: new Date(), handoffNote: ask, partnerAnswer: null, partnerAnsweredAt: null, log: json(withLog(r.log, entry(by, 'HANDED', `Handed to ${partner.name}${named ? ' (named)' : ' (anonymous)'}`))) },
  })
  captureServerEvent(ctx.userId, 'relocator_handed_to_partner', { institutionId: ctx.institution.id, relocatorId: id, partnerId: partner.id, named, hasAsk: !!ask })
  done(slug)
  return { ok: true, draft, message: `Handed to ${partner.name}. They see it in their Partner Hub; the note below lets you tell them yourself.` }
}

/** The organization moves a relocator along by hand: introduced, interviewing, hired, moved here, closed. */
export async function setRelocatorStatus(slug: string, id: string, _prev: RelocatorResult, f: FormData): Promise<RelocatorResult> {
  const ctx = await hub(slug)
  const status = fields(f).get('status') ?? ''
  if (!isRelocatorStatus(status)) return { error: 'Choose a status.' }
  const r = await load(ctx.institution.id, id)
  if (!r) return { error: 'That person is not on your list any more. Reload the page.' }
  if (r.status === status) return { ok: true, message: 'No change.' }
  const by = ctx.email ?? ctx.userId
  await prisma.relocatorHandoff.update({ where: { id }, data: { status, log: json(withLog(r.log, entry(by, 'STATUS', `${relocatorStatusLabel(r.status)} → ${relocatorStatusLabel(status)}`))) } })
  captureServerEvent(ctx.userId, 'relocator_status_changed', { institutionId: ctx.institution.id, relocatorId: id, status, from: r.status })
  done(slug)
  return { ok: true, message: `Now: ${relocatorStatusLabel(status)}.` }
}

/**
 * The invitation for a person who is not on NextChapter yet: adds them to the organization's list (email and name only, as flagged)
 * so they can join with that address, and returns the email the organization sends.
 */
export async function prepareRelocatorInvite(slug: string, id: string): Promise<{ error?: string; message?: string; draft?: Draft }> {
  const ctx = await hub(slug)
  const r = await load(ctx.institution.id, id)
  if (!r) return { error: 'That person is not on your list any more. Reload the page.' }
  if (!r.email) return { error: 'Add their email first. You can reach them through the profile link in the meantime.' }
  const [firstName, ...rest] = r.name.split(' ')
  const member =
    (await prisma.institutionMember.findFirst({ where: { institutionId: ctx.institution.id, email: r.email }, select: { id: true, status: true } })) ??
    (await prisma.institutionMember.create({
      data: { institutionId: ctx.institution.id, email: r.email, firstName: firstName?.slice(0, 80) || null, lastName: rest.join(' ').slice(0, 80) || null, affiliation: 'PARTICIPANT', matchMethod: 'MANUAL' },
      select: { id: true, status: true },
    }))
  if (member.status === 'OPTED_OUT') return { error: `${r.name} asked not to be contacted by your organization.` }
  const org = ctx.institution.programBrandName ?? ctx.institution.name
  const draft = inviteDraft({ org, firstName: firstName || null, email: r.email, joinUrl: `${mainOrigin()}/i/${slug}/join`, flaggedBy: r.sourceName })
  const by = ctx.email ?? ctx.userId
  await prisma.relocatorHandoff.update({ where: { id }, data: { memberId: member.id, invitedAt: new Date(), log: json(withLog(r.log, entry(by, 'INVITED', 'Invitation drafted'))) } })
  captureServerEvent(ctx.userId, 'relocator_invite_prepared', { institutionId: ctx.institution.id, relocatorId: id, memberId: member.id })
  done(slug)
  return { message: 'Your invitation is ready. Send it from your own email.', draft }
}

/** A person at the partner answers a handoff with a note. The partner comes from their own access, never from the form. */
export async function answerRelocatorHandoff(slug: string, id: string, _prev: RelocatorResult, f: FormData): Promise<RelocatorResult> {
  const ctx = await requireWorkspace(slug, 'partnerview', { write: true })
  const partnerId = ctx.partnerIds?.[0]
  if (!partnerId) return { error: 'We could not find your partner page. Ask the person who gave you access.' }
  const note = (fields(f).get('note') ?? '').trim().slice(0, 600)
  if (!note) return { error: 'Write a short answer, such as “We can take them in the January cohort.”' }
  const r = await prisma.relocatorHandoff.findFirst({ where: { id, institutionId: ctx.institution.id, handedToPartnerId: partnerId }, select: { id: true, log: true } }).catch(() => null)
  if (!r) return { error: 'That handoff was not found.' }
  await prisma.relocatorHandoff.update({ where: { id }, data: { partnerAnswer: note, partnerAnsweredAt: new Date(), log: json(withLog(r.log, entry(ctx.email ?? ctx.userId, 'ANSWERED', 'The partner answered'))) } })
  captureServerEvent(ctx.userId, 'relocator_handoff_answered', { institutionId: ctx.institution.id, relocatorId: id, partnerId })
  done(slug)
  return { ok: true, message: 'Sent. They see your answer on their list.' }
}
