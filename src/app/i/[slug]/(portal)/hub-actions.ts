'use server'

// Program workspace (workforce customers): member companies, layoff seat
// offers, participants and the stay-local region.

import { institutionEntitlements, lockedReason } from '@/lib/plans/entitlements'
import { seatPoolLeft } from '@/lib/workforce/seat-pool'
import { revalidatePath } from 'next/cache'
import { captureServerEvent } from '@/lib/posthog/server'
import { requireWorkspace } from '@/lib/higher-ed/access'
import { prisma } from '@/lib/prisma'
import type { Prisma } from '@prisma/client'
import { placeAt } from '@/lib/workforce/local'
import { STATE_NAMES } from '@/lib/workforce/places'
import { mainOrigin } from '@/lib/org-hosts'
import { inviteMemberCompany, syncMemberAccess } from '@/lib/workforce/member-access'
import { answerCompanyRequest } from '@/lib/workforce/company-requests'
import { CONTACT_ROLE_LABELS, inviteCompanyContact, parseContactRoles, removeCompanyContact } from '@/lib/workforce/member-contacts'
import { answerSeatRequest } from '@/lib/workforce/company-portal'
import { RESPONSE_STEPS } from '@/lib/workforce/program-content'
import { FUNDING_STATUS_KEYS } from '@/lib/workforce/hub-flow'
import { fixAllCapsCompanyName } from '@/lib/text/org-name-match'
import { linkPostingToCompany } from '@/lib/companies/posting-company'
import { groupPostingData, parseJobRows } from '@/lib/workforce/group-jobs'
import { EMPLOYMENT_TYPE_KEYS, applyLink, orgJobData, payNumber, publicBlocked, stateCode } from '@/lib/workforce/public-org-jobs'
import { confirmOrgJobOpen, findSamePublicJob, screenPosting } from '@/lib/workforce/public-org-jobs-server'
import { ORG_PENDING, cleanReason, declineBlocked, hoursWaiting } from '@/lib/workforce/employer-jobs'
import { MAX_FEEDS, feedTag, parseBoardLink } from '@/lib/workforce/job-feeds'
import { fetchBoard, syncFeed } from '@/lib/workforce/job-feeds-sync'
import { cleanNote, featureBlocked } from '@/lib/workforce/featured-jobs'
import { PARTNER_KIND_KEYS, normalizeScopes } from '@/lib/workforce/partner-views'
import { randomBytes } from 'crypto'
import { ECO_KIND_KEYS, canDecide, canInvite } from '@/lib/workforce/ecosystem'
import { nearbyColleges } from '@/lib/workforce/colleges-near'
import { giveAccess, removeAccess } from '@/lib/workforce/partner-access'
import { orgCallbackOrigin } from '@/lib/org-hosts'

type Result = { error?: string; ok?: boolean; message?: string; existingId?: string }
export type HubResult = Result | undefined

const str = (f: FormData, k: string) => String(f.get(k) ?? '').trim()
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

async function hub(slug: string) {
  return requireWorkspace(slug, 'hub', { write: true })
}


export async function addMemberCompany(slug: string, _prev: HubResult, f: FormData): Promise<HubResult> {
  const ctx = await hub(slug)
  const name = str(f, 'name').slice(0, 120)
  if (!name) return { error: 'Add the company’s name.' }
  const email = str(f, 'contactEmail').toLowerCase()
  if (email && !EMAIL.test(email)) return { error: 'That contact email doesn’t look right.' }
  const state = str(f, 'state').toUpperCase()
  if (state && !STATE_NAMES[state]) return { error: 'Use the two-letter state, like KY.' }
  try {
    const c = await prisma.memberCompany.create({
      data: {
        institutionId: ctx.institution.id,
        name,
        industry: str(f, 'industry').slice(0, 80) || null,
        city: str(f, 'city').slice(0, 80) || null,
        state: state || null,
        contactName: str(f, 'contactName').slice(0, 120) || null,
        contactEmail: email || null,
        hiring: f.get('hiring') === 'on',
      },
      select: { id: true },
    })
    captureServerEvent(ctx.userId, 'hub_member_company_added', { institutionId: ctx.institution.id, companyId: c.id })
  } catch {
    return { error: `${name} is already on your list.` }
  }
  revalidatePath(`/i/${slug}`, 'layout')
  return { ok: true, message: `${name} added.` }
}

export async function setCompanyHiring(slug: string, companyId: string, hiring: boolean): Promise<Result> {
  const ctx = await hub(slug)
  const r = await prisma.memberCompany.updateMany({ where: { id: companyId, institutionId: ctx.institution.id }, data: { hiring } })
  if (!r.count) return { error: 'That company is gone. Reload the page.' }
  await syncMemberAccess(ctx.institution.id, companyId)
  captureServerEvent(ctx.userId, 'hub_member_company_hiring_set', { institutionId: ctx.institution.id, companyId, hiring })
  revalidatePath(`/i/${slug}`, 'layout')
  return { ok: true }
}

// A layoff at a member company: seats from the pool and a public sign-up page.
export async function openLayoffSeats(slug: string, _prev: HubResult, f: FormData): Promise<HubResult> {
  const ctx = await hub(slug)
  const companyId = str(f, 'companyId')
  const seats = Number(str(f, 'seats'))
  const company = await prisma.memberCompany.findFirst({ where: { id: companyId, institutionId: ctx.institution.id }, select: { id: true, name: true } })
  if (!company) return { error: 'Pick the company.' }
  if (!Number.isInteger(seats) || seats < 1 || seats > 5000) return { error: 'Seats must be a whole number from 1 to 5,000.' }
  const left = await seatPoolLeft(ctx.institution.id)
  if (left !== null && seats > left) return { error: left > 0 ? `Only ${left.toLocaleString()} seats are left in your pool. Lower the number, or ask NextChapter to add seats.` : 'Your seat pool is used up. Ask NextChapter to add seats.' }
  const warnNoticeId = str(f, 'warnNoticeId') || null
  const brand = ctx.institution.programBrandName ?? ctx.institution.name
  const title = str(f, 'title').slice(0, 140) || `Free career support for ${company.name} employees`
  const message =
    str(f, 'message').slice(0, 2000) ||
    `${brand} is giving people affected by the ${company.name} layoff free access to NextChapter: an honest read on your job market, a plan for each week, coaching, and local employers who are hiring. Sign up below to claim your seat.`
  const r = await prisma.rapidResponse.create({
    data: { institutionId: ctx.institution.id, memberCompanyId: company.id, seats, warnNoticeId, employerName: company.name, title, message, programIds: [], createdBy: ctx.email ?? ctx.userId },
    select: { id: true },
  })
  captureServerEvent(ctx.userId, 'hub_layoff_seats_opened', { institutionId: ctx.institution.id, companyId: company.id, rapidResponseId: r.id, seats, fromWarn: !!warnNoticeId })
  revalidatePath(`/i/${slug}`, 'layout')
  return { ok: true, message: `Seats open. Share the sign-up page: ${mainOrigin()}/i/${slug}/rapid/${r.id}` }
}

export async function setLayoffOpen(slug: string, id: string, isActive: boolean): Promise<Result> {
  const ctx = await hub(slug)
  const r = await prisma.rapidResponse.updateMany({ where: { id, institutionId: ctx.institution.id }, data: { isActive } })
  if (!r.count) return { error: 'That offer is gone. Reload the page.' }
  captureServerEvent(ctx.userId, 'hub_layoff_seats_toggled', { institutionId: ctx.institution.id, rapidResponseId: id, isActive })
  revalidatePath(`/i/${slug}`, 'layout')
  return { ok: true }
}

export async function addParticipant(slug: string, _prev: HubResult, f: FormData): Promise<HubResult> {
  const ctx = await hub(slug)
  const email = str(f, 'email').toLowerCase()
  if (!str(f, 'firstName')) return { error: 'Add their first name.' }
  if (!EMAIL.test(email)) return { error: 'Add a valid email.' }
  const companyId = str(f, 'companyId') || null
  if (companyId && !(await prisma.memberCompany.count({ where: { id: companyId, institutionId: ctx.institution.id } }))) return { error: 'That company is gone. Reload the page.' }
  const existing = await prisma.institutionMember.findFirst({ where: { institutionId: ctx.institution.id, email }, select: { id: true } })
  if (existing) return { error: 'That email is already on your roster.' }
  const m = await prisma.institutionMember.create({
    data: { institutionId: ctx.institution.id, email, firstName: str(f, 'firstName').slice(0, 80), lastName: str(f, 'lastName').slice(0, 80) || null, affiliation: 'PARTICIPANT', matchMethod: 'MANUAL', memberCompanyId: companyId, isActiveSeat: true, seatActivatedAt: new Date() },
    select: { id: true },
  })
  captureServerEvent(ctx.userId, 'hub_participant_added', { institutionId: ctx.institution.id, memberId: m.id, companyId })
  revalidatePath(`/i/${slug}`, 'layout')
  return { ok: true, message: 'Added. Send their invitation from Settings › People list, or share your sign-up page.' }
}

export async function saveLocalArea(slug: string, _prev: HubResult, f: FormData): Promise<HubResult> {
  const ctx = await hub(slug)
  const anchorCity = str(f, 'anchorCity').slice(0, 80)
  const anchorState = str(f, 'anchorState').toUpperCase()
  const radiusMiles = Number(str(f, 'radiusMiles') || '40')
  if (!anchorCity || !STATE_NAMES[anchorState]) return { error: 'Add the main city and its two-letter state, like Louisville, KY.' }
  if (!Number.isInteger(radiusMiles) || radiusMiles < 5 || radiusMiles > 150) return { error: 'The radius must be 5 to 150 miles.' }
  if (!(await placeAt(anchorCity, anchorState))) return { error: `We can’t find ${anchorCity}, ${anchorState} in the Census place list. Check the spelling, or use the nearest larger city.` }
  const inst = await prisma.institution.findUniqueOrThrow({ where: { id: ctx.institution.id }, select: { enabledFeatures: true } })
  const ef = (inst.enabledFeatures ?? {}) as Record<string, unknown>
  const label = str(f, 'label').slice(0, 60) || `the ${anchorCity} area`
  await prisma.institution.update({ where: { id: ctx.institution.id }, data: { enabledFeatures: { ...ef, local: { anchorCity, anchorState, radiusMiles, label } } } })
  captureServerEvent(ctx.userId, 'hub_local_area_saved', { institutionId: ctx.institution.id, anchorState, radiusMiles })
  revalidatePath(`/i/${slug}`, 'layout')
  return { ok: true, message: `Saved. Jobs within ${radiusMiles} miles of ${anchorCity} now rank first for your participants.` }
}

// Give a member company a login to its portal (layoff seats, its people, hiring).
export async function inviteMemberContact(slug: string, companyId: string, email: string): Promise<Result & { path?: string; sent?: boolean }> {
  const ctx = await hub(slug)
  const r = await inviteMemberCompany({ institutionId: ctx.institution.id, companyId, email })
  if ('error' in r) return { error: r.error }
  captureServerEvent(ctx.userId, 'hub_member_company_invited', { institutionId: ctx.institution.id, companyId, emailed: r.sent })
  revalidatePath(`/i/${slug}`, 'layout')
  return { ok: true, sent: r.sent, path: r.path, message: r.sent ? `Invite sent to ${email.trim().toLowerCase()}.` : 'Demo: nothing is emailed. Share this link instead.' }
}

// A person at a member company with a role: hiring, outplacement, or both (owner, 2026-11-17).
export async function inviteCompanyContactAction(slug: string, _prev: unknown, f: FormData): Promise<Result & { path?: string | null }> {
  const ctx = await hub(slug)
  const companyId = str(f, 'companyId')
  const email = str(f, 'email')
  const roles = parseContactRoles(f.getAll('roles').map(String))
  const r = await inviteCompanyContact({ institutionId: ctx.institution.id, companyId, email, roles, by: ctx.email ?? ctx.userId })
  if ('error' in r) return { error: r.error }
  captureServerEvent(ctx.userId, r.updated ? 'hub_company_contact_roles_changed' : 'hub_company_contact_invited', { institutionId: ctx.institution.id, companyId, roles, emailed: r.sent })
  revalidatePath(`/i/${slug}`, 'layout')
  const who = email.trim().toLowerCase()
  return { ok: true, path: r.path, message: r.updated ? `Saved. ${who} now has ${roles.map((x) => CONTACT_ROLE_LABELS[x].toLowerCase()).join(' and ')}.` : r.sent ? `Invite sent to ${who}.` : 'Demo: nothing is emailed. Share this link instead.' }
}

export async function removeCompanyContactAction(slug: string, id: string): Promise<Result> {
  const ctx = await hub(slug)
  const r = await removeCompanyContact(ctx.institution.id, id)
  if ('error' in r) return { error: r.error }
  captureServerEvent(ctx.userId, 'hub_company_contact_removed', { institutionId: ctx.institution.id, contactId: id })
  revalidatePath(`/i/${slug}`, 'layout')
  return { ok: true }
}

// A member company's training request or grant-support offer: accept or decline, with an optional note.
export async function answerCompanyRequestAction(slug: string, id: string, accept: boolean, note: string): Promise<Result> {
  const ctx = await hub(slug)
  const r = await answerCompanyRequest({ institutionId: ctx.institution.id, id, accept, note, by: ctx.email ?? ctx.userId })
  if ('error' in r) return { error: r.error }
  captureServerEvent(ctx.userId, accept ? 'hub_company_request_accepted' : 'hub_company_request_declined', { institutionId: ctx.institution.id, requestId: id })
  revalidatePath(`/i/${slug}`, 'layout')
  return { ok: true }
}

// A member company's seat request: approve with the seats given, or decline.
export async function answerSeatRequestAction(slug: string, id: string, approve: boolean, seats?: number): Promise<Result> {
  const ctx = await hub(slug)
  const r = await answerSeatRequest({ institutionId: ctx.institution.id, id, approve, seats, orgBrand: ctx.institution.programBrandName ?? ctx.institution.name })
  if ('error' in r) return { error: r.error }
  captureServerEvent(ctx.userId, approve ? 'hub_seat_request_approved' : 'hub_seat_request_declined', { institutionId: ctx.institution.id, rapidResponseId: id, seats })
  revalidatePath(`/i/${slug}`, 'layout')
  return { ok: true }
}

// ── Phase 2: layoff response steps and funding applications ─────────────────

const STEP_KEYS: string[] = RESPONSE_STEPS.map((s) => s.key)
const whole = (f: FormData, k: string): number | null | 'bad' => {
  const v = str(f, k).replace(/[$,\s]/g, '')
  if (!v) return null
  const n = Number(v)
  return Number.isInteger(n) && n >= 0 && n <= 1_000_000_000 ? n : 'bad'
}

// Mark one step of a layoff response done, or take it back.
export async function setResponseStep(slug: string, _prev: HubResult, f: FormData): Promise<HubResult> {
  const ctx = await hub(slug)
  const responseId = str(f, 'responseId')
  const key = str(f, 'key')
  const done = str(f, 'done') === '1'
  if (!STEP_KEYS.includes(key)) return { error: 'That step does not exist.' }
  const r = await prisma.rapidResponse.findFirst({ where: { id: responseId, institutionId: ctx.institution.id }, select: { id: true } })
  if (!r) return { error: 'That layoff response was not found.' }
  if (done) {
    await prisma.rapidResponseStep.upsert({ where: { rapidResponseId_key: { rapidResponseId: r.id, key } }, create: { rapidResponseId: r.id, key, doneBy: ctx.userId }, update: {} })
  } else {
    await prisma.rapidResponseStep.deleteMany({ where: { rapidResponseId: r.id, key } })
  }
  captureServerEvent(ctx.userId, done ? 'layoff_response_step_done' : 'layoff_response_step_undone', { institutionId: ctx.institution.id, rapidResponseId: r.id, step: key })
  revalidatePath(`/i/${slug}`, 'layout')
  return { ok: true }
}

// Create or update a funding application.
export async function saveFundingApplication(slug: string, _prev: HubResult, f: FormData): Promise<HubResult> {
  const ctx = await hub(slug)
  const id = str(f, 'id')
  const name = str(f, 'name').slice(0, 160)
  if (!name) return { error: 'Add the name of the grant or funding.' }
  const status = str(f, 'status') || 'CONSIDERING'
  if (!FUNDING_STATUS_KEYS.includes(status)) return { error: 'Pick a status from the list.' }
  const nums = { amountRequested: whole(f, 'amountRequested'), amountAwarded: whole(f, 'amountAwarded'), matchRequired: whole(f, 'matchRequired'), matchCommitted: whole(f, 'matchCommitted') }
  if (Object.values(nums).includes('bad')) return { error: 'Amounts are whole dollars, such as 250000.' }
  const dueRaw = str(f, 'dueDate')
  const dueDate = dueRaw ? new Date(`${dueRaw}T12:00:00Z`) : null
  if (dueDate && Number.isNaN(dueDate.getTime())) return { error: 'Use a date like 2026-12-02.' }
  const data = {
    name,
    funder: str(f, 'funder').slice(0, 160) || null,
    status,
    amountRequested: nums.amountRequested as number | null,
    amountAwarded: nums.amountAwarded as number | null,
    matchRequired: nums.matchRequired as number | null,
    matchCommitted: nums.matchCommitted as number | null,
    dueDate,
    partners: str(f, 'partners').split(',').map((p) => p.trim()).filter(Boolean).slice(0, 12),
    notes: str(f, 'notes').slice(0, 2000) || null,
  }
  if (id) {
    const own = await prisma.fundingApplication.findFirst({ where: { id, institutionId: ctx.institution.id }, select: { id: true } })
    if (!own) return { error: 'That application was not found.' }
    await prisma.fundingApplication.update({ where: { id }, data })
  } else {
    await prisma.fundingApplication.create({ data: { ...data, institutionId: ctx.institution.id, createdBy: ctx.userId } })
  }
  captureServerEvent(ctx.userId, id ? 'funding_application_updated' : 'funding_application_added', { institutionId: ctx.institution.id, applicationId: id || null, status, funder: data.funder, amountRequested: data.amountRequested })
  revalidatePath(`/i/${slug}`, 'layout')
  return { ok: true, message: 'Saved.' }
}

// Say which funding application pays for a layoff response ("" clears it).
export async function linkResponseFunding(slug: string, _prev: HubResult, f: FormData): Promise<HubResult> {
  const ctx = await hub(slug)
  const responseId = str(f, 'responseId')
  const fundingId = str(f, 'fundingId')
  const r = await prisma.rapidResponse.findFirst({ where: { id: responseId, institutionId: ctx.institution.id }, select: { id: true } })
  if (!r) return { error: 'That layoff response was not found.' }
  if (fundingId) {
    const own = await prisma.fundingApplication.findFirst({ where: { id: fundingId, institutionId: ctx.institution.id }, select: { id: true } })
    if (!own) return { error: 'That application was not found.' }
  }
  await prisma.rapidResponse.update({ where: { id: r.id }, data: { fundingApplicationId: fundingId || null } })
  captureServerEvent(ctx.userId, 'layoff_response_funding_linked', { institutionId: ctx.institution.id, rapidResponseId: r.id, applicationId: fundingId || null })
  revalidatePath(`/i/${slug}`, 'layout')
  return { ok: true }
}

// ── Phase 4: jobs for the organization's group ──────────────────────────────

// Add one job: for the group only, or for the public board too (the per-job choice; the organization's default decides the tick).
// A job already on the public board (same company, title and city) is not added twice: the answer links to it, ready to feature.
export async function addGroupJob(slug: string, _prev: HubResult, f: FormData): Promise<HubResult> {
  const ctx = await hub(slug)
  const title = str(f, 'title').slice(0, 160)
  const companyName = fixAllCapsCompanyName(str(f, 'companyName')).slice(0, 160)
  if (!title) return { error: 'Add the job title.' }
  if (!companyName) return { error: 'Add the company name.' }
  const isPublic = f.get('public') === 'on'
  const city = str(f, 'city').slice(0, 80) || null
  const rawState = str(f, 'state')
  const state = rawState ? stateCode(rawState, STATE_NAMES) : null
  if (rawState && !state) return { error: 'Use the two-letter state, like KY.' }
  const remote = f.get('remote') === 'on'
  const employmentType = EMPLOYMENT_TYPE_KEYS.includes(str(f, 'employmentType')) ? str(f, 'employmentType') : null
  const description = str(f, 'description').slice(0, 20000) || null
  const salaryMin = payNumber(str(f, 'salaryMin'))
  const salaryMax = payNumber(str(f, 'salaryMax'))
  if (Number.isNaN(salaryMin) || Number.isNaN(salaryMax)) return { error: 'Pay is a number, such as 95000 a year or 22.50 an hour.' }
  if (salaryMin !== null && salaryMax !== null && salaryMin > salaryMax) return { error: 'The pay minimum cannot be higher than the maximum.' }
  const ref = randomBytes(3).toString('hex')
  const link = applyLink(str(f, 'apply') || str(f, 'url'), title, ref)
  if ('error' in link) return { error: link.error }
  if (isPublic) {
    const blocked = publicBlocked({ title, description, state, employmentType })
    if (blocked) return { error: blocked }
  }
  if (await prisma.exclusiveJobPosting.findFirst({ where: { url: link.url }, select: { id: true } })) return { error: 'That posting is already on NextChapter.' }
  const companyId = await linkPostingToCompany(companyName)
  const same = await findSamePublicJob({ companyId, companyName, title, city }).catch(() => null)
  if (same) {
    captureServerEvent(ctx.userId, 'group_job_duplicate_linked', { institutionId: ctx.institution.id, existingPostingId: same.id, isPublic })
    return { ok: true, existingId: same.id, message: `${title} at ${companyName} is already on the public board, so we did not add a second copy. Feature it and your group sees it first.` }
  }
  const p = await prisma.exclusiveJobPosting.create({
    data: orgJobData(ctx.institution.id, ctx.email ?? 'institution', { title, companyName, companyId, city, state, remote, url: link.url, contactEmail: link.contactEmail, description, salaryMin, salaryMax, employmentType }, isPublic),
    select: { id: true },
  })
  const scam = screenPosting(ctx.userId, p.id, { title, companyName, url: link.url, contactEmail: link.contactEmail, description, salaryMax }, 'institution')
  captureServerEvent(ctx.userId, 'group_job_added', { institutionId: ctx.institution.id, postingId: p.id, hasPay: salaryMin !== null || salaryMax !== null, isPublic, employmentType, applyBy: link.contactEmail ? 'email' : 'link', remote, scamLevel: scam })
  revalidatePath(`/i/${slug}`, 'layout')
  const where = city ? `${city}’s jobs page` : 'the job board'
  return { ok: true, message: isPublic ? `Sent for review. Once NextChapter approves it, it is on the public board and ${where}, marked “Posted through ${ctx.institution.name}”.` : 'Added. A NextChapter admin reviews it before your group sees it.' }
}

// The organization's default for new jobs: on the public board, or for the group only.
export async function setPublicJobsDefault(slug: string, _prev: HubResult, f: FormData): Promise<HubResult> {
  const ctx = await hub(slug)
  const on = str(f, 'on') === '1'
  const inst = await prisma.institution.findUniqueOrThrow({ where: { id: ctx.institution.id }, select: { enabledFeatures: true } })
  const features = { ...((inst.enabledFeatures as Record<string, unknown> | null) ?? {}), publicJobsDefault: on }
  await prisma.institution.update({ where: { id: ctx.institution.id }, data: { enabledFeatures: features }, select: { id: true } })
  captureServerEvent(ctx.userId, 'public_jobs_default_set', { institutionId: ctx.institution.id, on })
  revalidatePath(`/i/${slug}`, 'layout')
  return { ok: true, message: on ? 'New jobs go on the public board unless you untick it.' : 'New jobs stay with your group unless you tick “Show on the public board”.' }
}

// "Still open": another 30 days on the public board, confirmed now.
export async function confirmJobOpen(slug: string, _prev: HubResult, f: FormData): Promise<HubResult> {
  const ctx = await hub(slug)
  const id = str(f, 'id')
  const ok = await confirmOrgJobOpen(ctx.institution.id, id)
  if (!ok) return { error: 'That job is not live any more. Add it again if it is still open.' }
  captureServerEvent(ctx.userId, 'public_job_confirmed_open', { institutionId: ctx.institution.id, postingId: id })
  revalidatePath(`/i/${slug}`, 'layout')
  return { ok: true, message: 'Confirmed. It stays on the public board for another 30 days.' }
}

// Add many jobs from a pasted list: title, company, location, link.
export async function importGroupJobs(slug: string, _prev: HubResult, f: FormData): Promise<HubResult> {
  const ctx = await hub(slug)
  const { rows, errors, truncated } = parseJobRows(str(f, 'rows').slice(0, 60_000))
  if (rows.length === 0) return { error: errors[0] ? `Line ${errors[0].line}: ${errors[0].reason}` : 'Paste at least one job: title, company, location, link.' }
  const existing = new Set((await prisma.exclusiveJobPosting.findMany({ where: { url: { in: rows.map((r) => r.url) } }, select: { url: true } })).map((r) => r.url))
  const fresh = rows.filter((r) => !existing.has(r.url))
  const links = new Map<string, string | null>()
  for (const name of new Set(fresh.map((r) => fixAllCapsCompanyName(r.company)))) links.set(name, await linkPostingToCompany(name))
  if (fresh.length > 0) {
    await prisma.exclusiveJobPosting.createMany({
      data: fresh.map((r) => {
        const name = fixAllCapsCompanyName(r.company)
        return groupPostingData(ctx.institution.id, ctx.email ?? 'institution', { title: r.title, companyName: name, companyId: links.get(name) ?? null, location: r.location, url: r.url })
      }),
      skipDuplicates: true,
    })
  }
  captureServerEvent(ctx.userId, 'group_jobs_imported', { institutionId: ctx.institution.id, added: fresh.length, alreadyThere: existing.size, refused: errors.length, truncated })
  revalidatePath(`/i/${slug}`, 'layout')
  const notes = [existing.size ? `${existing.size} already on NextChapter` : null, errors.length ? `${errors.length} line${errors.length === 1 ? '' : 's'} skipped (first: line ${errors[0].line}, ${errors[0].reason.toLowerCase()})` : null, truncated ? 'only the first 100 were read' : null].filter(Boolean)
  return { ok: true, message: `Added ${fresh.length} job${fresh.length === 1 ? '' : 's'} for review.${notes.length ? ` ${notes.join('; ')}.` : ''}` }
}

// Take one of the group's jobs down.
export async function archiveGroupJob(slug: string, _prev: HubResult, f: FormData): Promise<HubResult> {
  const ctx = await hub(slug)
  const id = str(f, 'id')
  const r = await prisma.exclusiveJobPosting.updateMany({ where: { id, archivedAt: null, OR: [{ institutionScopeId: ctx.institution.id }, { postedThroughInstitutionId: ctx.institution.id }] }, data: { archivedAt: new Date() } })
  if (r.count === 0) return { error: 'That job was not found.' }
  captureServerEvent(ctx.userId, 'group_job_archived', { institutionId: ctx.institution.id, postingId: id })
  revalidatePath(`/i/${slug}`, 'layout')
  return { ok: true }
}

// ── Phase 7: featured jobs ──────────────────────────────────────────────────

// Feature a job: the group's people see it first. Only an open-board job or one of the organization's own live group listings.
export async function featureJob(slug: string, _prev: HubResult, f: FormData): Promise<HubResult> {
  const ctx = await hub(slug)
  const postingId = str(f, 'postingId')
  const posting = await prisma.exclusiveJobPosting.findFirst({
    where: {
      id: postingId,
      status: 'approved',
      archivedAt: null,
      OR: [{ institutionScopeId: null }, { institutionScopeId: ctx.institution.id }],
    },
    select: { id: true, institutionScopeId: true },
  })
  if (!posting) return { error: 'That job is not open any more, so it cannot be featured.' }
  const [count, existing] = await Promise.all([
    prisma.featuredJob.count({ where: { institutionId: ctx.institution.id } }),
    prisma.featuredJob.findUnique({ where: { institutionId_postingId: { institutionId: ctx.institution.id, postingId } }, select: { id: true } }),
  ])
  const blocked = featureBlocked(count, !!existing)
  if (blocked) return { error: blocked }
  await prisma.featuredJob.create({ data: { institutionId: ctx.institution.id, postingId, note: cleanNote(str(f, 'note')), createdBy: ctx.userId } })
  captureServerEvent(ctx.userId, 'job_featured', { institutionId: ctx.institution.id, postingId, source: posting.institutionScopeId ? 'group' : 'region', featuredCount: count + 1 })
  revalidatePath(`/i/${slug}`, 'layout')
  return { ok: true, message: 'Featured. Your group sees it first.' }
}

export async function unfeatureJob(slug: string, _prev: HubResult, f: FormData): Promise<HubResult> {
  const ctx = await hub(slug)
  const postingId = str(f, 'postingId')
  const r = await prisma.featuredJob.deleteMany({ where: { institutionId: ctx.institution.id, postingId } })
  if (r.count === 0) return { error: 'That job was not featured.' }
  captureServerEvent(ctx.userId, 'job_unfeatured', { institutionId: ctx.institution.id, postingId })
  revalidatePath(`/i/${slug}`, 'layout')
  return { ok: true }
}

// ── Phase 8: connected employer job boards ─────────────────────────────────

const feedMessage = (r: Awaited<ReturnType<typeof syncFeed>>) =>
  r.ok
    ? `${r.matched} job${r.matched === 1 ? '' : 's'} near you on the board. ${r.added} added for review${r.removed ? `, ${r.removed} taken down because they left the board` : ''}${r.alreadyElsewhere ? `, ${r.alreadyElsewhere} already on NextChapter` : ''}.`
    : r.error

// Connect an employer's Greenhouse, Lever or Ashby board: read it once now, then it refreshes daily.
export async function connectFeed(slug: string, _prev: HubResult, f: FormData): Promise<HubResult> {
  const ctx = await hub(slug)
  const parsed = parseBoardLink(str(f, 'link'))
  if ('error' in parsed) return { error: parsed.error }
  const companyName = fixAllCapsCompanyName(str(f, 'companyName')).slice(0, 160)
  if (!companyName) return { error: 'Add the employer’s name.' }
  const locationFilter = str(f, 'locationFilter').slice(0, 80) || null
  const includeRemote = f.get('includeRemote') === 'on'
  if ((await prisma.groupJobFeed.count({ where: { institutionId: ctx.institution.id } })) >= MAX_FEEDS) return { error: `You can connect ${MAX_FEEDS} boards. Disconnect one first.` }
  if (await prisma.groupJobFeed.findUnique({ where: { institutionId_provider_token: { institutionId: ctx.institution.id, provider: parsed.provider, token: parsed.token } }, select: { id: true } })) return { error: 'That board is already connected.' }
  // Read it before saving anything, so a wrong link never leaves a broken connection behind.
  if (!(await fetchBoard(parsed.provider, parsed.token))) return { error: 'We could not read that board. Check the link: it should look like boards.greenhouse.io/acme.' }
  const feed = await prisma.groupJobFeed.create({ data: { institutionId: ctx.institution.id, provider: parsed.provider, token: parsed.token, companyName, locationFilter, includeRemote, createdBy: ctx.userId }, select: { id: true } })
  const r = await syncFeed(feed.id)
  captureServerEvent(ctx.userId, 'job_feed_connected', { institutionId: ctx.institution.id, feedId: feed.id, provider: parsed.provider, hasLocationFilter: !!locationFilter, includeRemote, matched: r.ok ? r.matched : 0, added: r.ok ? r.added : 0 })
  revalidatePath(`/i/${slug}`, 'layout')
  return { ok: r.ok, message: feedMessage(r), error: r.ok ? undefined : r.error }
}

export async function refreshFeed(slug: string, _prev: HubResult, f: FormData): Promise<HubResult> {
  const ctx = await hub(slug)
  const feed = await prisma.groupJobFeed.findFirst({ where: { id: str(f, 'id'), institutionId: ctx.institution.id }, select: { id: true, provider: true } })
  if (!feed) return { error: 'That board is not connected.' }
  const r = await syncFeed(feed.id)
  captureServerEvent(ctx.userId, 'job_feed_refreshed', { institutionId: ctx.institution.id, feedId: feed.id, provider: feed.provider, ok: r.ok, added: r.ok ? r.added : 0, removed: r.ok ? r.removed : 0 })
  revalidatePath(`/i/${slug}`, 'layout')
  return { ok: r.ok, message: feedMessage(r), error: r.ok ? undefined : r.error }
}

// Disconnect: stop refreshing and take down the listings that board brought in.
export async function disconnectFeed(slug: string, _prev: HubResult, f: FormData): Promise<HubResult> {
  const ctx = await hub(slug)
  const feed = await prisma.groupJobFeed.findFirst({ where: { id: str(f, 'id'), institutionId: ctx.institution.id }, select: { id: true, provider: true } })
  if (!feed) return { error: 'That board is not connected.' }
  const down = await prisma.exclusiveJobPosting.updateMany({ where: { institutionScopeId: ctx.institution.id, addedBy: feedTag(feed.id), archivedAt: null }, data: { archivedAt: new Date() } })
  await prisma.groupJobFeed.delete({ where: { id: feed.id } })
  captureServerEvent(ctx.userId, 'job_feed_disconnected', { institutionId: ctx.institution.id, feedId: feed.id, provider: feed.provider, takenDown: down.count })
  revalidatePath(`/i/${slug}`, 'layout')
  return { ok: true }
}

// ── Phase 9: employers' jobs ────────────────────────────────────────────────

// The organization looks at a job an approved employer posted. Approve passes it to NextChapter's review; decline sends it back with a reason.
async function decideEmployerJob(slug: string, f: FormData, decision: 'approve' | 'decline'): Promise<HubResult> {
  const ctx = await hub(slug)
  const reason = cleanReason(str(f, 'reason'))
  if (decision === 'decline') {
    const blocked = declineBlocked(reason)
    if (blocked) return { error: blocked }
  }
  const job = await prisma.exclusiveJobPosting.findFirst({
    where: { id: str(f, 'id'), status: ORG_PENDING, archivedAt: null, addedBy: { startsWith: 'employer:' }, OR: [{ institutionScopeId: ctx.institution.id }, { postedThroughInstitutionId: ctx.institution.id }] },
    select: { id: true, addedBy: true, createdAt: true, institutionScopeId: true },
  })
  if (!job) return { error: 'That job is no longer waiting for your review.' }
  // The status is part of the condition, so two people deciding at once cannot both win.
  const r = await prisma.exclusiveJobPosting.updateMany({
    where: { id: job.id, status: ORG_PENDING },
    data: decision === 'approve' ? { status: 'pending' } : { status: 'rejected', rejectionReason: reason },
  })
  if (r.count === 0) return { error: 'Someone else already decided that job.' }
  captureServerEvent(ctx.userId, decision === 'approve' ? 'employer_job_approved' : 'employer_job_declined', { institutionId: ctx.institution.id, postingId: job.id, employerProfileId: job.addedBy.slice('employer:'.length), hoursWaited: hoursWaiting(job.createdAt), isPublic: !job.institutionScopeId, ...(decision === 'decline' ? { hasReason: true } : {}) })
  revalidatePath(`/i/${slug}`, 'layout')
  return { ok: true, message: decision === 'approve' ? (job.institutionScopeId ? 'Approved. NextChapter reviews it next, then your group sees it.' : 'Approved. NextChapter reviews it next, then it goes on the public board.') : 'Declined. The employer sees your reason.' }
}

export async function approveEmployerJob(slug: string, _prev: HubResult, f: FormData): Promise<HubResult> {
  return decideEmployerJob(slug, f, 'approve')
}

export async function declineEmployerJob(slug: string, _prev: HubResult, f: FormData): Promise<HubResult> {
  return decideEmployerJob(slug, f, 'decline')
}

// ── Phase 11: partner accounts ──────────────────────────────────────────────

// Give a confirmed partner's contact their own page. A real organization emails a one-time sign-in link to the address the steward
// names; a demo never emails, so the link comes back to copy.
export async function giveEcosystemAccess(slug: string, _prev: HubResult, f: FormData): Promise<HubResult> {
  const ctx = await hub(slug)
  const partnerId = str(f, 'partnerId')
  const r = await giveAccess({ institutionId: ctx.institution.id, partnerId, email: str(f, 'email'), by: ctx.userId })
  if ('error' in r) return { error: r.error }
  captureServerEvent(ctx.userId, 'partner_access_given', { institutionId: ctx.institution.id, partnerId, sent: r.sent, alreadyHadAccess: r.already })
  revalidatePath(`/i/${slug}`, 'layout')
  if (r.already) return { ok: true, message: 'They already have access.' }
  if (r.sent) return { ok: true, message: 'Sent. They get a one-time sign-in link at that address.' }
  return { ok: true, message: `Demo: nothing is emailed. Copy this link and send it yourself: ${orgCallbackOrigin('workforce')}${r.path}` }
}

export async function removeEcosystemAccess(slug: string, _prev: HubResult, f: FormData): Promise<HubResult> {
  const ctx = await hub(slug)
  const r = await removeAccess(ctx.institution.id, str(f, 'id'))
  if ('error' in r) return { error: r.error }
  captureServerEvent(ctx.userId, 'partner_access_removed', { institutionId: ctx.institution.id, contactId: str(f, 'id') })
  revalidatePath(`/i/${slug}`, 'layout')
  return { ok: true }
}

// ── Phase 5: partner views ──────────────────────────────────────────────────

// Make a read-only view of the organization's regional data for one partner, opened by an unlisted link.
export async function createPartnerView(slug: string, _prev: HubResult, f: FormData): Promise<HubResult & { token?: string }> {
  const ctx = await hub(slug)
  if (!institutionEntitlements({ plan: ctx.institution.plan }).partnerViews) return { error: lockedReason('partnerViews') }
  const partnerName = str(f, 'partnerName').slice(0, 120)
  if (!partnerName) return { error: 'Add the name of the college, employer or group this is for.' }
  const kind = str(f, 'partnerKind') || 'OTHER'
  if (!PARTNER_KIND_KEYS.includes(kind)) return { error: 'Pick who this is for.' }
  const scopes = normalizeScopes(f.getAll('scopes').map(String))
  if (scopes.length === 0) return { error: 'Pick at least one thing to include.' }
  const days = Number(str(f, 'days')) === 90 ? 90 : 30
  // For a confirmed partner with its own page: the view also shows on that partner's page (Shared with you).
  const ecoId = str(f, 'ecosystemPartnerId')
  if (ecoId && !(await prisma.ecosystemPartner.findFirst({ where: { id: ecoId, institutionId: ctx.institution.id, status: 'CONFIRMED' }, select: { id: true } }))) return { error: 'That partner is no longer confirmed.' }
  const token = randomBytes(24).toString('base64url')
  const v = await prisma.partnerView.create({
    data: { institutionId: ctx.institution.id, token, partnerName, partnerKind: kind, scopes, note: str(f, 'note').slice(0, 500) || null, ecosystemPartnerId: ecoId || null, expiresAt: new Date(Date.now() + days * 86_400_000), createdBy: ctx.userId },
    select: { id: true },
  })
  captureServerEvent(ctx.userId, 'partner_view_created', { institutionId: ctx.institution.id, viewId: v.id, partnerKind: kind, scopes, days, forPartnerWithPage: !!ecoId })
  revalidatePath(`/i/${slug}`, 'layout')
  return { ok: true, message: `Made. Copy the link from the list below and send it to ${partnerName}.`, token }
}

// Switch a partner view off. The link stops working at once.
export async function revokePartnerView(slug: string, _prev: HubResult, f: FormData): Promise<HubResult> {
  const ctx = await hub(slug)
  const id = str(f, 'id')
  const r = await prisma.partnerView.updateMany({ where: { id, institutionId: ctx.institution.id, revokedAt: null }, data: { revokedAt: new Date() } })
  if (r.count === 0) return { error: 'That view was not found, or is already switched off.' }
  captureServerEvent(ctx.userId, 'partner_view_revoked', { institutionId: ctx.institution.id, viewId: id })
  revalidatePath(`/i/${slug}`, 'layout')
  return { ok: true }
}

// ── Phase 6: the ecosystem directory, invitations and claims ────────────────

const eco = (ctx: { institution: { id: string } }, id: string) => prisma.ecosystemPartner.findFirst({ where: { id, institutionId: ctx.institution.id } })

// Add an organization to the directory by hand.
export async function addEcosystemPartner(slug: string, _prev: HubResult, f: FormData): Promise<HubResult> {
  const ctx = await hub(slug)
  const name = str(f, 'name').slice(0, 160)
  if (!name) return { error: 'Add the organization’s name.' }
  const kind = ECO_KIND_KEYS.includes(str(f, 'kind')) ? str(f, 'kind') : 'OTHER'
  const website = str(f, 'website').slice(0, 200) || null
  const p = await prisma.ecosystemPartner.create({ data: { institutionId: ctx.institution.id, name, kind, website, source: 'MANUAL', createdBy: ctx.userId }, select: { id: true } })
  captureServerEvent(ctx.userId, 'ecosystem_partner_added', { institutionId: ctx.institution.id, partnerId: p.id, kind, how: 'manual' })
  revalidatePath(`/i/${slug}`, 'layout')
  return { ok: true, message: 'Added to the directory.' }
}

// Fill the directory from data we already have: the colleges in your region (federal data) and your member companies.
export async function seedEcosystem(slug: string, _prev: HubResult, _f: FormData): Promise<HubResult> {
  const ctx = await hub(slug)
  const id = ctx.institution.id
  const [colleges, companies] = await Promise.all([nearbyColleges(id).catch(() => []), prisma.memberCompany.findMany({ where: { institutionId: id }, take: 200, select: { id: true, name: true } })])
  const data = [
    ...colleges.map((c) => ({ institutionId: id, name: c.name, kind: 'COLLEGE', website: c.website ?? null, source: 'COLLEGE_DATA', refId: c.unitid, createdBy: ctx.userId })),
    ...companies.map((c) => ({ institutionId: id, name: c.name, kind: 'EMPLOYER', website: null, source: 'MEMBER_COMPANY', refId: c.id, createdBy: ctx.userId })),
  ]
  const r = data.length ? await prisma.ecosystemPartner.createMany({ data, skipDuplicates: true }) : { count: 0 }
  captureServerEvent(ctx.userId, 'ecosystem_seeded', { institutionId: id, added: r.count, colleges: colleges.length, companies: companies.length })
  revalidatePath(`/i/${slug}`, 'layout')
  return { ok: true, message: r.count ? `Added ${r.count} organizations from public data and your member companies.` : 'Nothing new to add: they are all in the directory.' }
}

// Make (or remake) the invitation link for one partner.
export async function createInvite(slug: string, _prev: HubResult, f: FormData): Promise<HubResult> {
  const ctx = await hub(slug)
  const p = await eco(ctx, str(f, 'id'))
  if (!p) return { error: 'That organization was not found.' }
  if (!canInvite(p.status)) return { error: 'This organization is already confirmed.' }
  await prisma.ecosystemPartner.update({ where: { id: p.id }, data: { inviteToken: p.inviteToken ?? randomBytes(24).toString('base64url'), status: 'INVITED', invitedAt: new Date() } })
  captureServerEvent(ctx.userId, 'ecosystem_invite_created', { institutionId: ctx.institution.id, partnerId: p.id, kind: p.kind })
  revalidatePath(`/i/${slug}`, 'layout')
  return { ok: true, message: 'Link made. Copy the message or the link below and send it yourself.' }
}

// Confirm or decline a partner that asked to join.
export async function decideClaim(slug: string, _prev: HubResult, f: FormData): Promise<HubResult> {
  const ctx = await hub(slug)
  const p = await eco(ctx, str(f, 'id'))
  if (!p) return { error: 'That organization was not found.' }
  if (!canDecide(p.status)) return { error: 'Nothing to decide here.' }
  const confirm = str(f, 'decision') === 'confirm'
  await prisma.ecosystemPartner.update({ where: { id: p.id }, data: { status: confirm ? 'CONFIRMED' : 'DECLINED', decidedAt: new Date(), decidedBy: ctx.userId } })
  captureServerEvent(ctx.userId, confirm ? 'ecosystem_claim_confirmed' : 'ecosystem_claim_declined', { institutionId: ctx.institution.id, partnerId: p.id, kind: p.kind, commitments: p.commitments, domainMatch: p.emailDomainMatch })
  revalidatePath(`/i/${slug}`, 'layout')
  return { ok: true }
}

// Remove an organization from the directory.
export async function removeEcosystemPartner(slug: string, _prev: HubResult, f: FormData): Promise<HubResult> {
  const ctx = await hub(slug)
  const r = await prisma.ecosystemPartner.deleteMany({ where: { id: str(f, 'id'), institutionId: ctx.institution.id } })
  if (r.count === 0) return { error: 'That organization was not found.' }
  captureServerEvent(ctx.userId, 'ecosystem_partner_removed', { institutionId: ctx.institution.id })
  revalidatePath(`/i/${slug}`, 'layout')
  return { ok: true }
}

// ── Job approval settings ───────────────────────────────────────────────────

/** Talent Hub › Jobs › Employer jobs: let current member companies' jobs skip the organization's review (off by default). */
export async function saveJobApprovalSetting(slug: string, autoApproveMembers: boolean): Promise<HubResult> {
  const ctx = await hub(slug)
  const inst = await prisma.institution.findUniqueOrThrow({ where: { id: ctx.institution.id }, select: { enabledFeatures: true } })
  const features = { ...((inst.enabledFeatures as Record<string, unknown> | null) ?? {}), jobApproval: { autoApproveMembers } }
  await prisma.institution.update({ where: { id: ctx.institution.id }, data: { enabledFeatures: features as Prisma.InputJsonValue } })
  captureServerEvent(ctx.userId, 'job_approval_setting_saved', { institutionId: ctx.institution.id, autoApproveMembers })
  revalidatePath(`/i/${slug}`, 'layout')
  return { ok: true, message: autoApproveMembers ? 'Saved. Jobs from current member companies now skip your review.' : 'Saved. You review every employer’s job first.' }
}
