import 'server-only'
import type { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { captureServerEvent } from '@/lib/posthog/server'
import { signLink, verifyLink } from '@/lib/email/signed-links'
import { createResend } from '@/lib/email/resend-client'
import { isRoleAddress } from '@/lib/email/generic-address'
import { NOT_DELIVERABLE } from '@/lib/mailing/address-check'
import { emailSettingsFrom, sendCampaign } from '@/lib/higher-ed/outreach'
import { readProfile, regionAreas } from '@/lib/higher-ed/profile'
import { countyOfProgram } from '@/lib/relocate/match'
import { loadCountyContext } from '@/lib/workforce/county-context-data'
import { REGIONS } from '@/lib/regions/regions'
import { normalizeOrgName } from '@/lib/text/org-name-match'
import { countyKey } from '@/lib/warn/region-export-rules'
import { notifyMoveEvent } from './move-notify'
import { remoteWorkerMemberIds } from '@/lib/newcomers/store'
import { remoteCountsAsRecruited } from '@/lib/newcomers/core'
import {
  EMPLOYER_LINK_PURPOSE, MOVER_FRESH_DAYS, MOVER_LINK_PURPOSE, MOVER_STEPS,
  AUTO_SENDER, RESEND_PREFIX, addressInRegion, cleanStartMonth, cleanZip, countMoves, isRecruited, employerAskBlock, employerResendBlock, employerConfirmUrl, employerEmail, employerStatusOf,
  isJobAnswer, isMovedAnswer, livesInRegion, monthLabel, moveSettingsFrom, moverAnswerUrl, moverEmail, moverStatus, stepsToSchedule, stopReason,
  type EmployerAnswer, type MoveCounts, type MoveRegion, type MoveSettings, type MoverRow, type MoverStatus,
} from './move-verification'

// Reads and writes for mover check-ins (rules in move-verification.ts). Fail-soft until prisma/manual/2026-12-21_mover_checkin.sql
// is applied: a missing table reads as no check-ins and the cron does nothing.
//
// Data use, per run of the daily cron (bundle-afternoon), per organization with check-ins on (a handful):
//   - members who signed up in the last 201 days with no check-in yet: at most 2,000 × ~150 B, plus one narrow JSON field each
//   - due check-ins by (institutionId, status) with the person's other check-ins: at most 500 × ~200 B
// One Louisville (210 members): ~60 KB a day. The staff list and report read one organization's check-ins (at most 3,000 × ~250 B),
// held by the report's 10-minute cache. Well under 0.01 GB a day in all.

const DAY = 86_400_000
const appUrl = () => process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'
/** Reports › Movers, where a feed item about a move opens. */
const moversHref = (slug: string) => `/i/${slug}/workforce-hub/board?r=movers`

export function isMissingTable(e: unknown): boolean {
  const err = e as { code?: string; message?: string } | null
  return err?.code === 'P2021' || err?.code === 'P2022' || /MoverCheckIn/.test(String(err?.message ?? ''))
}

async function failSoft<T>(label: string, fallback: T, run: () => Promise<T>): Promise<T> {
  try {
    return await run()
  } catch (e) {
    if (isMissingTable(e)) return fallback
    console.error(`[move-verification] ${label}`, e)
    throw e
  }
}

type InstBasics = { id: string; slug: string; name: string; programBrandName: string | null; orgType: string | null; enabledFeatures: unknown; profile: unknown; isDemo: boolean }

/** The region a move must land in: the organization's own region list (src/lib/regions/regions.ts) when it has one, else its profile region. */
export function moveRegionFor(inst: { name: string; profile: unknown }): MoveRegion {
  const cfg = REGIONS.find((r) => r.orgName.toLowerCase() === inst.name.trim().toLowerCase())
  if (cfg) return { name: cfg.name, states: cfg.states, counties: cfg.counties.map((c) => ({ state: c.state, key: countyKey(c.name), name: c.name, fips: c.fips })) }
  const region = readProfile(inst.profile).region
  const areas = regionAreas(region)
  const title = (s: string) => s.replace(/\b\w/g, (x) => x.toUpperCase())
  return {
    name: region?.name?.replace(/^the\s+/i, '') || 'your region',
    states: areas.map((a) => a.state),
    counties: areas.flatMap((a) => a.counties.map((c) => ({ state: a.state, key: countyKey(c), name: `${title(c)} County` }))),
  }
}

// ── The daily run ───────────────────────────────────────────────────────

/** Creates the check-ins for people who just became eligible. Returns how many were created. */
async function scheduleFor(inst: InstBasics, region: MoveRegion, now: Date): Promise<number> {
  const since = new Date(now.getTime() - (MOVER_STEPS.at(-1)! + MOVER_FRESH_DAYS) * DAY)
  const members = await prisma.institutionMember.findMany({
    where: {
      institutionId: inst.id, candidateId: { not: null }, status: { not: 'OPTED_OUT' }, doNotContact: false, emailSuppressedAt: null, isSampleData: false,
      OR: [{ claimedAt: { gte: since } }, { claimedAt: null, createdAt: { gte: since } }],
      moverCheckIns: { none: {} },
    },
    take: 2000,
    select: { id: true, createdAt: true, claimedAt: true, candidateId: true, candidate: { select: { currentCity: true, currentState: true, openToRelocation: true } } },
  })
  if (!members.length) return 0
  const ids = members.map((m) => m.candidateId!)
  const intents = new Map<string, string | null>()
  const plans = await prisma.$queryRaw<{ id: string; intent: string | null }[]>`
    select id, "journeyDetails"->'relocationIntent'->>'intent' as intent from "CandidateProfile" where id = any(${ids}::text[])`.catch(() => [])
  for (const p of plans) intents.set(p.id, p.intent)
  const { placeCounty } = await loadCountyContext()
  const rows: Prisma.MoverCheckInCreateManyInput[] = []
  for (const m of members) {
    const c = m.candidate
    const intent = intents.get(m.candidateId!) ?? null
    const plans = intent === 'yes' || intent === 'maybe' || (intent === null && !!c?.openToRelocation)
    if (!plans) continue
    const fips = c?.currentCity && c.currentState ? countyOfProgram({ st: c.currentState.toUpperCase(), city: c.currentCity.toLowerCase(), fips: undefined }, placeCounty) : null
    if (livesInRegion(region, { state: c?.currentState, fips }) !== false) continue
    const signup = m.claimedAt ?? m.createdAt
    for (const s of stepsToSchedule(signup, now)) {
      rows.push({ institutionId: inst.id, memberId: m.id, step: s.step, dueAt: s.dueAt, fromMarket: fips ?? c?.currentState?.toUpperCase() ?? null })
    }
  }
  return rows.length ? (await prisma.moverCheckIn.createMany({ data: rows, skipDuplicates: true })).count : 0
}

/** Sends what is due, after the stop rules. */
async function sendFor(inst: InstBasics, region: MoveRegion, now: Date): Promise<{ sent: number; stopped: number }> {
  const due = await prisma.moverCheckIn.findMany({
    where: { institutionId: inst.id, status: 'SCHEDULED', dueAt: { lte: now } },
    take: 500,
    orderBy: { dueAt: 'asc' },
    select: { id: true, memberId: true, step: true, dueAt: true },
  })
  if (!due.length) return { sent: 0, stopped: 0 }
  const others = await prisma.moverCheckIn.findMany({
    where: { memberId: { in: [...new Set(due.map((d) => d.memberId))] } },
    take: 2000,
    select: { id: true, memberId: true, step: true, status: true, sentAt: true, answeredAt: true, moved: true },
  })
  let stopped = 0
  const go: typeof due = []
  for (const d of due) {
    const why = stopReason(d, others.filter((o) => o.memberId === d.memberId && o.id !== d.id), now)
    if (why) {
      await prisma.moverCheckIn.update({ where: { id: d.id }, data: { status: why === 'stale' ? 'SKIPPED' : 'STOPPED' } })
      stopped++
    } else go.push(d)
  }
  let sent = 0
  for (const step of [...new Set(go.map((d) => d.step))]) {
    const batch = go.filter((d) => d.step === step)
    const rowOf = new Map(batch.map((d) => [d.memberId, d.id]))
    const { subject, body } = moverEmail(step, region.name)
    const result = await sendCampaign({
      institutionId: inst.id,
      type: 'CHECK_IN',
      subject,
      body,
      createdBy: 'system:mover-checkins',
      recipients: batch.map((d) => ({ memberId: d.memberId })),
      linkFor: (m) => {
        const id = rowOf.get(m.id)!
        return moverAnswerUrl(appUrl(), inst.slug, id, signLink(MOVER_LINK_PURPOSE, id))
      },
    })
    const sentIds = batch.filter((d) => result.sendIds.has(d.memberId)).map((d) => d.id)
    const skipped = batch.filter((d) => !result.sendIds.has(d.memberId)).map((d) => d.id)
    if (sentIds.length) await prisma.moverCheckIn.updateMany({ where: { id: { in: sentIds } }, data: { status: 'SENT', sentAt: now } })
    if (skipped.length) await prisma.moverCheckIn.updateMany({ where: { id: { in: skipped } }, data: { status: 'SKIPPED' } })
    for (const id of sentIds) captureServerEvent(`org:${inst.id}`, 'mover_checkin_sent', { institutionId: inst.id, checkInId: id, step, demo: result.demo })
    sent += sentIds.length
  }
  return { sent, stopped }
}

/** The daily job: for each organization with check-ins on and a region, schedule who just became eligible and send what is due. */
export async function runMoverCheckIns(now = new Date()) {
  const orgs = await prisma.institution.findMany({
    where: { orgType: { not: 'COLLEGE' } },
    take: 500,
    select: { id: true, slug: true, name: true, programBrandName: true, orgType: true, enabledFeatures: true, profile: true, isDemo: true },
  })
  const out = { orgs: 0, scheduled: 0, sent: 0, stopped: 0, tableMissing: false }
  for (const inst of orgs) {
    if (!moveSettingsFrom(inst.enabledFeatures, inst.orgType).on) continue
    const region = moveRegionFor(inst)
    if (!region.states.length) continue
    try {
      out.scheduled += await scheduleFor(inst, region, now)
      const r = await sendFor(inst, region, now)
      out.sent += r.sent
      out.stopped += r.stopped
      out.orgs++
    } catch (e) {
      if (isMissingTable(e)) return { ...out, tableMissing: true }
      console.error('[mover-checkins]', inst.slug, e)
    }
  }
  return out
}

// ── The person's answer page ────────────────────────────────────────────

const ANSWER_SELECT = {
  id: true, institutionId: true, step: true, status: true, moved: true, job: true, employer: true, memberCompanyId: true, startMonth: true,
  newZip: true, newState: true, newCounty: true, addressInRegion: true, employerConsent: true, employerStatus: true, employerEmail: true, history: true,
  member: { select: { id: true, firstName: true, candidateId: true, institution: { select: { id: true, slug: true, name: true, programBrandName: true, profile: true } } } },
} satisfies Prisma.MoverCheckInSelect

/** The check-in behind an answer link, when the signature and the organization match; else null. */
export async function findMoverForAnswer(slug: string, id: string, sig: string | null | undefined) {
  if (!verifyLink(sig, MOVER_LINK_PURPOSE, id)) return null
  const row = await failSoft('find', null, () => prisma.moverCheckIn.findUnique({ where: { id }, select: ANSWER_SELECT }))
  if (!row || row.member.institution.slug !== slug) return null
  return row
}

export interface MoverAnswerInput {
  moved: string | null
  job: string | null
  zip?: string | null
  county?: string | null
  employer?: string | null
  startMonth?: string | null
  employerConsent?: boolean
}

export type MoverAnswerResult = { ok: true; addressConfirmed: boolean } | { ok: false; error: string }

/** Records (or changes) an answer. The link's signature was checked by the caller; nothing is recorded on page load. */
export async function answerMover(slug: string, id: string, sig: string, input: MoverAnswerInput, now = new Date()): Promise<MoverAnswerResult> {
  const row = await findMoverForAnswer(slug, id, sig)
  if (!row) return { ok: false, error: 'This check-in link isn’t valid any more. Reply to the email and the team will send a new one.' }
  const moved = isMovedAnswer(input.moved) ? input.moved : null
  const job = isJobAnswer(input.job) ? input.job : null
  if (!moved && !job) return { ok: false, error: 'Pick an answer to at least one question.' }
  const region = moveRegionFor(row.member.institution)
  const zip = moved === 'yes' ? cleanZip(input.zip) : null
  if (moved === 'yes' && input.zip && !zip) return { ok: false, error: 'Enter a five-digit ZIP code, like 40202.' }
  const [st, ck] = moved === 'yes' && input.county && input.county !== 'other' ? input.county.split(':') : [null, null]
  const inRegion = moved === 'yes' ? addressInRegion(region, { zip, state: st, county: ck }) : null
  const hasJob = job === 'region' || job === 'elsewhere'
  const employer = hasJob ? input.employer?.trim().slice(0, 120) || null : null
  const startMonth = hasJob ? cleanStartMonth(input.startMonth, now) : null
  const consent = job === 'region' && !!employer && !!input.employerConsent
  let memberCompanyId: string | null = null
  if (employer && job === 'region') {
    const companies = await prisma.memberCompany.findMany({ where: { institutionId: row.institutionId }, take: 500, select: { id: true, name: true } })
    const want = normalizeOrgName(employer)
    memberCompanyId = companies.find((c) => normalizeOrgName(c.name) === want)?.id ?? null
  }
  // A changed job or employer clears an employer confirmation that was about the old one.
  const jobChanged = row.job !== job || row.employer !== employer
  const prev = { moved: row.moved, job: row.job, employer: row.employer, newZip: row.newZip, newCounty: row.newCounty, at: now.toISOString() }
  const history = row.status === 'ANSWERED' ? [...((row.history as unknown[] | null) ?? []), prev].slice(-10) : row.history ?? undefined
  await prisma.moverCheckIn.update({
    where: { id },
    data: {
      status: 'ANSWERED', answeredAt: now, countConsentAt: now, moved, job, employer, startMonth, memberCompanyId, employerConsent: consent,
      newZip: zip, newState: st, newCounty: ck, addressInRegion: inRegion,
      ...(jobChanged || !consent ? { employerStatus: null, employerEmail: null, employerRequestedAt: null, employerRequestedBy: null, employerAnsweredAt: null } : {}),
      history: history as Prisma.InputJsonValue | undefined,
    },
  })
  captureServerEvent(row.member.candidateId ?? `member:${row.member.id}`, 'mover_checkin_answered', {
    institutionId: row.institutionId, checkInId: id, step: row.step, moved, job, addressConfirmed: !!inRegion, employerNamed: !!employer,
    employerConsent: consent, memberCompany: !!memberCompanyId, changed: row.status === 'ANSWERED',
  })
  // A college's Come home alum who moved: the college's first one goes in the feed (src/lib/alumni/come-home-server.ts).
  if (moved === 'yes') await import('@/lib/alumni/come-home-server').then((m) => m.notifyIfAlumMoved(row.institutionId, row.member.candidateId ?? null)).catch((e) => console.error('[move-verification] alumni feed', e))
  // The employer confirmation goes out by itself, once, when they took a job at a member company and agreed (owner, 2026-12-21).
  // A refusal (no contact, a shared mailbox, a suppressed or risky address) leaves the hire at its self-reported level.
  if (consent && memberCompanyId) {
    await sendEmployerConfirmation({ institutionId: row.institutionId, memberId: row.member.id, mode: 'auto', requestedBy: AUTO_SENDER, distinctId: `org:${row.institutionId}` })
      .catch((e) => console.error('[move-verification] auto employer confirmation', e))
  }
  if (inRegion) {
    const earlier = await prisma.moverCheckIn.count({ where: { institutionId: row.institutionId, addressInRegion: true, id: { not: id } } })
    if (!earlier) await notifyMoveEvent(row.institutionId, { kind: 'first_confirmed_move', checkInId: id, county: region.counties.find((c) => c.state === st && c.key === ck)?.name ?? null }, moversHref(slug))
  }
  return { ok: true, addressConfirmed: !!inRegion }
}

// ── Staff: the movers list and the employer ask ─────────────────────────

export interface MoverListItem {
  memberId: string
  name: string
  email: string
  status: MoverStatus
  company: { id: string; name: string; contactEmail: string | null } | null
  /** Why the staff "Resend" button cannot be used, or null. */
  askBlock: string | null
}

const ROW_SELECT = {
  id: true, memberId: true, step: true, status: true, dueAt: true, sentAt: true, answeredAt: true, moved: true, job: true, employer: true,
  memberCompanyId: true, startMonth: true, addressInRegion: true, employerConsent: true, employerStatus: true, employerRequestedBy: true,
} satisfies Prisma.MoverCheckInSelect

async function orgRows(institutionId: string) {
  return failSoft('rows', [] as (MoverRow & { memberId: string })[], () => prisma.moverCheckIn.findMany({ where: { institutionId }, take: 3000, orderBy: { dueAt: 'asc' }, select: ROW_SELECT }))
}

const byMember = <T extends { memberId: string }>(rows: T[]) => {
  const m = new Map<string, T[]>()
  for (const r of rows) m.set(r.memberId, [...(m.get(r.memberId) ?? []), r])
  return m
}

/** A member company's address for the confirmation: its main contact, else a hiring contact, else any contact. */
function companyContact(c: { contactEmail: string | null; contacts: { email: string; roles: string[] }[] }): string | null {
  return c.contactEmail?.trim() || c.contacts.find((x) => x.roles.includes('HIRING'))?.email || c.contacts[0]?.email || null
}

const STAGE_ORDER = ['hired', 'moved', 'confirmed', 'checked_in', 'asked', 'waiting', 'stopped', 'not_moving']

/** Every person with check-ins, for the organization's staff: names, status and what to follow up. Staff only. */
export async function loadMovers(institutionId: string): Promise<{ available: boolean; people: MoverListItem[] }> {
  const rows = await orgRows(institutionId).catch(() => null)
  if (!rows) return { available: false, people: [] }
  const groups = byMember(rows)
  const ids = [...groups.keys()]
  const [members, companies] = await Promise.all([
    ids.length ? prisma.institutionMember.findMany({ where: { id: { in: ids }, anonymous: false }, take: 3000, select: { id: true, firstName: true, lastName: true, email: true } }) : [],
    prisma.memberCompany.findMany({
      where: { institutionId, id: { in: [...new Set(rows.map((r) => r.memberCompanyId).filter((x): x is string => !!x))] } },
      take: 500,
      select: { id: true, name: true, contactEmail: true, contacts: { select: { email: true, roles: true }, take: 5 } },
    }),
  ])
  // A member missing from the read is anonymous (joined a chamber or EDO through a link, name not shared): counted, never listed.
  const people = ids.filter((memberId) => members.some((x) => x.id === memberId)).map((memberId) => {
    const m = members.find((x) => x.id === memberId)
    const status = moverStatus(groups.get(memberId)!)
    const c = companies.find((x) => x.id === status.memberCompanyId)
    const company = c ? { id: c.id, name: c.name, contactEmail: companyContact(c) } : null
    return {
      memberId,
      name: [m?.firstName, m?.lastName].filter(Boolean).join(' ') || m?.email || 'Unknown',
      email: m?.email ?? '',
      status,
      company,
      askBlock: employerResendBlock(status, company?.contactEmail ?? null),
    }
  })
  people.sort((a, b) => STAGE_ORDER.indexOf(a.status.stage) - STAGE_ORDER.indexOf(b.status.stage) || (b.status.answeredAt?.getTime() ?? 0) - (a.status.answeredAt?.getTime() ?? 0))
  return { available: true, people }
}

/** The counting levels for the reports: everyone with check-ins, or those whose latest answer falls in the period. */
export async function loadMoveCounts(institutionId: string, settings: MoveSettings, period?: { from: Date; to: Date }): Promise<{ available: boolean; counts: MoveCounts }> {
  const rows = await orgRows(institutionId).catch(() => null)
  const people = rows ? [...byMember(rows).entries()].map(([memberId, r]) => ({ memberId, status: moverStatus(r) })) : []
  const statuses = people.map((p) => p.status)
  const inPeriodPeople = period ? people.filter(({ status: s }) => !s.answeredAt || (s.answeredAt >= period.from && s.answeredAt < period.to)) : people
  const inPeriod = inPeriodPeople.map((p) => p.status)
  // Asked counts everyone sent a check-in; the outcome levels count only answers in the period.
  const counts = countMoves(inPeriod, settings.recruited)
  // Remote workers (newcomer welcome, "keeps their job") who moved count as recruited households without a job in the region.
  const remote = people.length ? await remoteWorkerMemberIds(institutionId).catch(() => new Set<string>()) : new Set<string>()
  const recruitedRemote = inPeriodPeople.filter((p) => remote.has(p.memberId) && !isRecruited(p.status, settings.recruited) && remoteCountsAsRecruited(p.status, settings.recruited)).length
  return { available: !!rows, counts: { ...counts, recruited: counts.recruited + recruitedRemote, recruitedRemote, asked: statuses.filter((s) => s.lastSentAt).length } }
}

export type EmployerAskResult = { ok: true; demo: boolean } | { ok: false; error: string }

/** One person's status and their employer's contact, for the confirmation email (reads only this person's check-ins). */
async function moverForAsk(institutionId: string, memberId: string) {
  const rows = await orgMemberRows(institutionId, memberId)
  if (!rows.length) return null
  const status = moverStatus(rows)
  const c = status.memberCompanyId
    ? await prisma.memberCompany.findFirst({
      where: { id: status.memberCompanyId, institutionId },
      select: { id: true, name: true, contactEmail: true, contacts: { select: { email: true, roles: true }, take: 5 } },
    })
    : null
  const requestedBy = rows.find((r) => r.id === status.jobRowId)?.employerRequestedBy ?? null
  return { status, requestedBy, company: c ? { id: c.id, name: c.name, contactEmail: companyContact(c) } : null }
}

async function orgMemberRows(institutionId: string, memberId: string) {
  return failSoft('member-rows', [] as (MoverRow & { memberId: string })[], () => prisma.moverCheckIn.findMany({ where: { institutionId, memberId }, take: 10, select: ROW_SELECT }))
}

/**
 * Sends the one employer confirmation email. `auto`: right after the person answered (took a job in the region, named a member
 * company, agreed to have it confirmed); it goes out once and never again on its own. `resend`: staff clicked "Resend", allowed once
 * while the employer has not answered. Shared mailboxes, suppressed addresses and addresses not confirmed deliverable are refused.
 * No answer from the employer leaves the hire at its self-reported or address-confirmed level.
 */
async function sendEmployerConfirmation(args: { institutionId: string; memberId: string; mode: 'auto' | 'resend'; requestedBy: string; distinctId: string }): Promise<EmployerAskResult> {
  const p = await moverForAsk(args.institutionId, args.memberId)
  if (!p || !p.status.jobRowId) return { ok: false, error: 'No reported job to confirm for this person.' }
  const contact = p.company?.contactEmail ?? null
  const block = args.mode === 'auto' ? employerAskBlock(p.status, contact) : employerResendBlock(p.status, contact)
  if (block) return { ok: false, error: block }
  const to = contact!.trim().toLowerCase()
  if (isRoleAddress(to)) return { ok: false, error: `${to} is a shared mailbox. Add a named contact for ${p.company!.name} in Companies, then ask again.` }
  const [suppressed, risky] = await Promise.all([
    prisma.mailingSuppression.findUnique({ where: { email: to }, select: { email: true } }),
    prisma.crmPerson.findFirst({ where: { email: { equals: to, mode: 'insensitive' }, emailVerifiedStatus: { in: [...NOT_DELIVERABLE] }, deletedAt: null }, select: { id: true } }),
  ])
  if (suppressed) return { ok: false, error: `${to} bounced or asked not to be emailed. Add another contact for ${p.company!.name} in Companies.` }
  if (risky) return { ok: false, error: `${to} could not be confirmed as deliverable, so it is not emailed. Add another contact for ${p.company!.name}.` }
  const id = p.status.jobRowId
  const resend = p.status.employerStatus === 'REQUESTED'
  // Claim the send first, so two answers (or an answer and a click) at once cannot both email the employer.
  const claimed = await prisma.moverCheckIn.updateMany({
    where: resend
      ? { id, employerStatus: 'REQUESTED', OR: [{ employerRequestedBy: null }, { NOT: { employerRequestedBy: { startsWith: RESEND_PREFIX } } }] }
      : { id, employerStatus: null },
    data: { employerStatus: 'REQUESTED', employerEmail: to, employerRequestedAt: new Date(), employerRequestedBy: resend ? `${RESEND_PREFIX}${args.requestedBy}` : args.requestedBy, employerAnsweredAt: null },
  })
  if (!claimed.count) return { ok: false, error: resend ? 'Already resent once. Waiting for the employer.' : 'Already asked. Waiting for the employer.' }
  const inst = await prisma.institution.findUniqueOrThrow({ where: { id: args.institutionId }, select: { slug: true, name: true, programBrandName: true, enabledFeatures: true, isDemo: true } })
  const member = await prisma.institutionMember.findUniqueOrThrow({ where: { id: args.memberId }, select: { firstName: true } })
  const link = employerConfirmUrl(appUrl(), inst.slug, id, signLink(EMPLOYER_LINK_PURPOSE, id, to))
  const org = inst.programBrandName ?? inst.name
  const mail = employerEmail({ org, firstName: member.firstName ?? 'your new hire', month: monthLabel(p.status.startMonth), link })
  if (!inst.isDemo && process.env.RESEND_API_KEY) {
    const sender = emailSettingsFrom(inst.enabledFeatures, inst)
    const res = await createResend(process.env.RESEND_API_KEY).emails.send({
      from: `${sender.fromName.replace(/["<>\r\n]/g, '').slice(0, 80)} <support@launchyournextchapter.com>`,
      to,
      ...(sender.replyTo ? { replyTo: sender.replyTo } : {}),
      subject: mail.subject,
      text: mail.text,
    }).catch((e: unknown) => ({ error: e }))
    if (res.error) {
      // Not sent: give the claim back, so staff can send it (or the resend is still there to use).
      await prisma.moverCheckIn.update({
        where: { id },
        data: resend ? { employerRequestedBy: p.requestedBy } : { employerStatus: null, employerEmail: null, employerRequestedAt: null, employerRequestedBy: null },
      }).catch(() => {})
      return { ok: false, error: 'The email could not be sent just now. Try again in a few minutes.' }
    }
  }
  captureServerEvent(args.distinctId, 'employer_confirmation_requested', { institutionId: args.institutionId, checkInId: id, memberCompanyId: p.company!.id, demo: inst.isDemo, mode: args.mode, resend })
  return { ok: true, demo: inst.isDemo }
}

/** Staff clicked "Resend" (Reports › Movers): once, while the employer has not answered; it also sends one the automatic send missed. */
export async function requestEmployerConfirmation(args: { institutionId: string; memberId: string; requestedBy: string; distinctId: string }): Promise<EmployerAskResult> {
  return sendEmployerConfirmation({ ...args, mode: 'resend' })
}

// ── The employer's answer page ──────────────────────────────────────────

/** The confirmation behind an employer's link: the signature binds it to the check-in and the address it was sent to. */
export async function findEmployerConfirmation(slug: string, id: string, sig: string | null | undefined) {
  const row = await failSoft('employer-find', null, () => prisma.moverCheckIn.findUnique({
    where: { id },
    select: { id: true, institutionId: true, employerEmail: true, employerStatus: true, startMonth: true, memberCompanyId: true, member: { select: { firstName: true, institution: { select: { slug: true, name: true, programBrandName: true, logoUrl: true } } } } },
  }))
  if (!row || !row.employerEmail || row.member.institution.slug !== slug) return null
  if (!verifyLink(sig, EMPLOYER_LINK_PURPOSE, id, row.employerEmail)) return null
  return row
}

export async function answerEmployerConfirmation(slug: string, id: string, sig: string, answer: EmployerAnswer): Promise<{ ok: true } | { ok: false; error: string }> {
  const row = await findEmployerConfirmation(slug, id, sig)
  if (!row) return { ok: false, error: 'This confirmation link isn’t valid any more.' }
  const status = employerStatusOf(answer)
  await prisma.moverCheckIn.update({ where: { id }, data: { employerStatus: status, employerAnsweredAt: new Date() } })
  captureServerEvent(`employer:${row.employerEmail}`, 'employer_confirmation_answered', { institutionId: row.institutionId, checkInId: id, answer, changed: row.employerStatus !== 'REQUESTED' })
  const company = row.memberCompanyId ? await prisma.memberCompany.findUnique({ where: { id: row.memberCompanyId }, select: { name: true } }) : null
  await notifyMoveEvent(row.institutionId, { kind: 'employer_confirmed', checkInId: id, company: company?.name ?? null, answer: status }, moversHref(slug))
  return { ok: true }
}

/** Staff turned check-ins on or off, or changed what counts as recruited (enabledFeatures.moveVerification). */
export async function saveMoveSettings(institutionId: string, patch: Partial<MoveSettings>): Promise<MoveSettings> {
  const inst = await prisma.institution.findUniqueOrThrow({ where: { id: institutionId }, select: { enabledFeatures: true, orgType: true } })
  const next = { ...moveSettingsFrom(inst.enabledFeatures, inst.orgType), ...patch }
  const features = { ...((inst.enabledFeatures as Record<string, unknown> | null) ?? {}), moveVerification: next }
  await prisma.institution.update({ where: { id: institutionId }, data: { enabledFeatures: features as Prisma.InputJsonValue } })
  return next
}
