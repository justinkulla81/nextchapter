import 'server-only'
// "Come home" alumni campaigns, the part that reads and writes (rules and copy in come-home.ts).
//
// No AI calls, no new table, no cron. The campaign is a campaign link in Institution.enabledFeatures; the invitations go through
// sendCampaign (the organization's sender, the college's name on the From line, the mailing rules); the tag that a member is a
// college's alum lives on their own profile (CandidateProfile.journeyDetails.comeHome), written only when they say yes.
//
// Data use: every read is one organization's rows for one college, bounded (at most 5,000 narrow member rows, ~100 B each; the
// check-ins of the college's tagged alumni, at most 3,000 × ~200 B). The partner space reads it on each open, a handful a day:
// well under 0.01 GB a day.

import type { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { selfJoinFields } from '@/lib/workforce/member-anonymity'
import { captureServerEvent } from '@/lib/posthog/server'
import { sendCampaign } from '@/lib/higher-ed/outreach'
import { readProfile } from '@/lib/higher-ed/profile'
import { readLocal } from '@/lib/workforce/local'
import { isRoleAddress } from '@/lib/email/generic-address'
import { NOT_DELIVERABLE } from '@/lib/mailing/address-check'
import { countyOfProgram } from '@/lib/relocate/match'
import { loadCountyContext } from '@/lib/workforce/county-context-data'
import { moveRegionFor } from '@/lib/workforce/move-verification-data'
import { livesInRegion, moverStatus, type MoverRow } from '@/lib/workforce/move-verification'
import { CAMPAIGN_LINK_LIMIT, readCampaignLinks, type CampaignLink } from '@/lib/workforce/edo-reports'
import { REGIONS } from '@/lib/regions/regions'
import type { Intent } from '@/lib/regions/relocation-intent'
import {
  COME_HOME_DETAILS_KEY, MAX_ALUMNI_PER_SEND, applyAlumniFacts, comeHomeLabel, comeHomeRelocation, comeHomeLinkFor, comeHomeLinkKey, comeHomePath, inviteAudience, inviteEmail,
  parseAlumniList, partnerOfAudience, reminderAudience, reminderDue, type AlumniRow, type ComeHomeCounts,
} from './come-home'

const SITE = 'https://launchyournextchapter.com'
const MAX_MEMBERS = 5000
const lower = (e: string) => e.trim().toLowerCase()

type Org = { id: string; slug: string; name: string; programBrandName: string | null; profile: unknown; enabledFeatures: unknown; isDemo: boolean }
const ORG_SELECT = { id: true, slug: true, name: true, programBrandName: true, profile: true, enabledFeatures: true, isDemo: true } as const

export const orgNameOf = (o: Pick<Org, 'name' | 'programBrandName'>) => o.programBrandName ?? o.name

/** The region's name as people say it: "Greater Louisville" for a region on the list, else the organization's own label. */
export function regionNameOf(o: Pick<Org, 'slug' | 'name' | 'profile' | 'enabledFeatures'>): string {
  const cfg = REGIONS.find((r) => r.ownerSlug === o.slug || r.orgName.toLowerCase() === o.name.trim().toLowerCase())
  if (cfg) return cfg.name
  const local = readLocal(o.enabledFeatures)
  return local?.anchorCity ?? readProfile(o.profile).region?.name?.replace(/^the\s+/i, '') ?? o.name
}
export const regionSlugOf = (o: Pick<Org, 'slug' | 'name'>) => REGIONS.find((r) => r.ownerSlug === o.slug || r.orgName.toLowerCase() === o.name.trim().toLowerCase())?.slug ?? null

async function partnerOf(institutionId: string, partnerId: string) {
  return prisma.ecosystemPartner.findFirst({ where: { id: partnerId, institutionId }, select: { id: true, name: true, kind: true, status: true, linkedInstitutionId: true } })
}

// ── The campaign link ─────────────────────────────────────────────────────

/**
 * The one click: the college's campaign link in the organization's program, landing on the Come home page. Written with one
 * jsonb_set, so the organization's other settings are not touched. Returns the existing link when there is one.
 */
export async function startComeHome(args: { institutionId: string; partnerId: string; userId: string }): Promise<{ error: string } | { link: CampaignLink; created: boolean }> {
  const [org, partner] = await Promise.all([prisma.institution.findUnique({ where: { id: args.institutionId }, select: ORG_SELECT }), partnerOf(args.institutionId, args.partnerId)])
  if (!org || !partner) return { error: 'We could not find your partner page. Reload the page.' }
  if (partner.kind !== 'COLLEGE') return { error: 'Come home campaigns are for partner colleges.' }
  const links = readCampaignLinks(org.enabledFeatures)
  const existing = comeHomeLinkFor(links, partner.id)
  if (existing) return { link: existing, created: false }
  if (links.length >= CAMPAIGN_LINK_LIMIT) return { error: `${orgNameOf(org)} has ${CAMPAIGN_LINK_LIMIT} campaign links, the most it can hold. Ask them to remove one they no longer use.` }
  const key = comeHomeLinkKey(partner.name, new Set(links.map((l) => l.key)))
  const link: CampaignLink = { key, label: comeHomeLabel(partner.name), market: null, target: comeHomePath(org.slug, key), partnerId: partner.id }
  const raw = (org.enabledFeatures as { campaignLinks?: unknown } | null)?.campaignLinks
  const next = [...(Array.isArray(raw) ? raw : []), link]
  await prisma.$executeRaw`
    UPDATE "Institution" SET "enabledFeatures" = jsonb_set(COALESCE("enabledFeatures"::jsonb, '{}'::jsonb), '{campaignLinks}', ${JSON.stringify(next)}::jsonb, true)
    WHERE id = ${org.id}`
  captureServerEvent(args.userId, 'come_home_campaign_started', { institutionId: org.id, partnerId: partner.id, campaignLink: key })
  return { link, created: true }
}

/** The page's link and college, for /i/<org>/come-home?c=<key>. Null for a link that is not a college's. */
export async function comeHomeFor(orgSlug: string, key: string | null | undefined) {
  if (!/^[a-z0-9-]{1,80}$/.test(orgSlug)) return null
  const org = await prisma.institution.findUnique({ where: { slug: orgSlug }, select: { ...ORG_SELECT, logoUrl: true, accentColor: true, orgType: true } }).catch(() => null)
  if (!org) return null
  const link = key && /^[a-z0-9-]{1,40}$/.test(key) ? readCampaignLinks(org.enabledFeatures).find((l) => l.key === key && l.partnerId) ?? null : null
  const partner = link?.partnerId ? await partnerOf(org.id, link.partnerId).catch(() => null) : null
  return { org, link: partner ? link : null, college: partner?.name ?? null }
}

// ── The alumni list ───────────────────────────────────────────────────────

/** Whether a place is in the organization's region: the same rule the mover check-ins use (county by city, in the region's states). */
async function regionTest(org: Pick<Org, 'name' | 'profile'>) {
  const region = moveRegionFor(org)
  const { placeCounty } = await loadCountyContext()
  return (r: Pick<AlumniRow, 'city' | 'state'>): boolean | null => {
    if (!r.state) return null
    const fips = r.city ? countyOfProgram({ st: r.state, city: r.city.toLowerCase(), fips: undefined }, placeCounty) : null
    return livesInRegion(region, { state: r.state, fips })
  }
}

/** Addresses already sent a Come home invitation by this organization, from any college: at most one invitation per person. */
async function alreadyInvited(institutionId: string, emails: string[]): Promise<Set<string>> {
  if (!emails.length) return new Set()
  const sends = await prisma.outreachSend.findMany({
    where: { email: { in: emails }, campaign: { institutionId, audience: { startsWith: 'comehome:' } } },
    select: { email: true },
    take: MAX_ALUMNI_PER_SEND * 2,
  })
  return new Set(sends.map((s) => lower(s.email)))
}

async function factsFor(org: Org, rows: AlumniRow[]) {
  const emails = [...new Set(rows.filter((r) => r.status === 'ok').map((r) => r.email))].slice(0, MAX_ALUMNI_PER_SEND * 2)
  const [inRegion, suppressedRows, risky, members, invited] = await Promise.all([
    regionTest(org),
    emails.length ? prisma.mailingSuppression.findMany({ where: { email: { in: emails } }, select: { email: true } }) : [],
    emails.length ? prisma.crmPerson.findMany({ where: { email: { in: emails, mode: 'insensitive' }, emailVerifiedStatus: { in: [...NOT_DELIVERABLE] }, deletedAt: null }, select: { email: true }, take: emails.length }) : [],
    emails.length ? prisma.institutionMember.findMany({ where: { institutionId: org.id, email: { in: emails } }, select: { email: true, candidateId: true, status: true, doNotContact: true, emailSuppressedAt: true } }) : [],
    alreadyInvited(org.id, emails),
  ])
  const suppressed = new Set(suppressedRows.map((s) => lower(s.email)))
  const joined = new Set<string>()
  for (const m of members) {
    if (m.doNotContact || m.emailSuppressedAt || m.status === 'OPTED_OUT') suppressed.add(lower(m.email))
    else if (m.candidateId && (m.status === 'CLAIMED' || m.status === 'ACTIVE')) joined.add(lower(m.email))
  }
  return { inRegion, suppressed, risky: new Set(risky.map((r) => lower(r.email ?? ''))), invited, joined }
}

async function orgAndCollege(institutionId: string, partnerId: string) {
  const [org, partner] = await Promise.all([prisma.institution.findUnique({ where: { id: institutionId }, select: ORG_SELECT }), partnerOf(institutionId, partnerId)])
  return org && partner && partner.kind === 'COLLEGE' ? { org, partner } : null
}

/** The preview: every row with why it is kept or skipped, before anything is sent. */
export async function previewAlumni(args: { institutionId: string; partnerId: string; text: string }): Promise<{ rows: AlumniRow[]; error?: string }> {
  const c = await orgAndCollege(args.institutionId, args.partnerId)
  if (!c) return { rows: [], error: 'We could not find your partner page. Reload the page.' }
  const parsed = parseAlumniList(args.text)
  return { rows: applyAlumniFacts(parsed, await factsFor(c.org, parsed)) }
}

/**
 * After the college presses Send: the list checked again, each alum living outside the region added to the organization's list,
 * and one invitation each in the college's name (replies go to the person who sent it). Alumni in the region are not stored.
 */
export async function inviteAlumni(args: { institutionId: string; partnerId: string; text?: string; rows?: AlumniRow[]; userId: string; replyTo: string | null; source: 'csv' | 'college_list' }): Promise<{ error?: string; sent: number; skipped: number; demo: boolean }> {
  const c = await orgAndCollege(args.institutionId, args.partnerId)
  if (!c) return { error: 'We could not find your partner page. Reload the page.', sent: 0, skipped: 0, demo: false }
  const link = comeHomeLinkFor(readCampaignLinks(c.org.enabledFeatures), c.partner.id)
  if (!link) return { error: 'Start the Come home campaign first.', sent: 0, skipped: 0, demo: c.org.isDemo }
  const parsed = args.rows ?? parseAlumniList(args.text ?? '')
  const ready = parsed.filter((r) => r.status === 'ok')
  if (ready.length > MAX_ALUMNI_PER_SEND) return { error: `Send up to ${MAX_ALUMNI_PER_SEND} alumni at a time. Split the list and send the rest next.`, sent: 0, skipped: 0, demo: c.org.isDemo }
  const go = applyAlumniFacts(parsed, await factsFor(c.org, parsed)).filter((r) => r.status === 'ok')
  if (!go.length) return { error: 'No one in the list can be invited. The preview says why for each row.', sent: 0, skipped: parsed.length, demo: c.org.isDemo }

  const existing = await prisma.institutionMember.findMany({ where: { institutionId: c.org.id, email: { in: go.map((r) => r.email) } }, select: { id: true, email: true } })
  const byEmail = new Map(existing.map((m) => [lower(m.email), m.id]))
  const memberIds: string[] = []
  for (const r of go) {
    const known = byEmail.get(r.email)
    if (known) {
      memberIds.push(known)
      continue
    }
    const m = await prisma.institutionMember.create({
      data: { institutionId: c.org.id, email: r.email, firstName: r.firstName, lastName: r.lastName, classYear: r.gradYear, affiliation: 'PARTICIPANT', matchMethod: 'MANUAL', isSampleData: c.org.isDemo },
      select: { id: true },
    })
    memberIds.push(m.id)
  }
  const sent = await sendInvites(c.org, c.partner, memberIds, args.userId, args.replyTo, 'invite')
  captureServerEvent(args.userId, 'come_home_alumni_invited', { institutionId: c.org.id, partnerId: c.partner.id, campaignLink: link.key, rows: parsed.length, sent, skipped: parsed.length - sent, source: args.source, demo: c.org.isDemo })
  return { sent, skipped: parsed.length - sent, demo: c.org.isDemo }
}

async function sendInvites(org: Org, partner: { id: string; name: string }, memberIds: string[], userId: string, replyTo: string | null, kind: 'invite' | 'reminder') {
  if (!memberIds.length) return 0
  const copy = inviteEmail({ college: partner.name, region: regionNameOf(org), org: orgNameOf(org) }, kind)
  const res = await sendCampaign({
    institutionId: org.id, type: 'WELCOME', subject: copy.subject, body: copy.body, createdBy: userId, recipients: memberIds.map((memberId) => ({ memberId })),
    audience: kind === 'invite' ? inviteAudience(partner.id) : reminderAudience(partner.id), fromName: partner.name, ...(replyTo ? { replyTo } : {}),
  })
  const sentIds = [...res.sendIds.keys()]
  if (sentIds.length) await prisma.institutionMember.updateMany({ where: { id: { in: sentIds }, status: 'IMPORTED' }, data: { status: 'INVITED' } })
  return res.sent
}

/**
 * The college's NextChapter alumni list (when it runs our college product and the person sending is on its staff): its alumni
 * whose profile puts them outside the region, as rows for the same checks and send as a CSV. Alumni with no city on file are left out.
 */
export async function collegeListRows(args: { institutionId: string; partnerId: string; userId: string }): Promise<{ available: false; reason: string } | { available: true; rows: AlumniRow[]; collegeTotal: number }> {
  const c = await orgAndCollege(args.institutionId, args.partnerId)
  if (!c?.partner.linkedInstitutionId) return { available: false, reason: 'Your college is not on NextChapter’s college product.' }
  const college = await prisma.institution.findUnique({ where: { id: c.partner.linkedInstitutionId }, select: { id: true, orgType: true } })
  if (!college || college.orgType !== 'COLLEGE') return { available: false, reason: 'Your college is not on NextChapter’s college product.' }
  const staff = await prisma.institutionUser.findFirst({ where: { institutionId: college.id, userId: args.userId }, select: { id: true } })
  if (!staff) return { available: false, reason: 'Only your college’s own NextChapter staff can use its alumni list.' }
  const members = await prisma.institutionMember.findMany({
    where: { institutionId: college.id, affiliation: { in: ['ALUM', 'STAFF_ALUM'] }, status: { not: 'OPTED_OUT' }, doNotContact: false, emailSuppressedAt: null, candidate: { currentState: { not: null } } },
    select: { email: true, firstName: true, lastName: true, classYear: true, candidate: { select: { currentCity: true, currentState: true } } },
    take: MAX_MEMBERS,
  })
  const rows: AlumniRow[] = members.map((m, i) => {
    const state = m.candidate?.currentState?.trim().toUpperCase().slice(0, 2) || null
    const city = m.candidate?.currentCity?.trim() || null
    const email = lower(m.email)
    return {
      line: i + 1, name: [m.firstName, m.lastName].filter(Boolean).join(' ') || null, firstName: m.firstName, lastName: m.lastName, email,
      title: [city && state ? `${city}, ${state}` : state, m.classYear ? `Class of ${m.classYear}` : null].filter(Boolean).join(' · ') || null,
      gradYear: m.classYear, city, state, status: isRoleAddress(email) ? 'role_mailbox' : 'ok',
    }
  })
  const checked = applyAlumniFacts(rows, await factsFor(c.org, rows))
  return { available: true, rows: checked, collegeTotal: members.length }
}

/** One reminder, at most, to alumni invited a week or more ago who have not joined. */
export async function remindAlumni(args: { institutionId: string; partnerId: string; userId: string; replyTo: string | null; now?: Date }): Promise<{ error?: string; sent: number }> {
  const c = await orgAndCollege(args.institutionId, args.partnerId)
  if (!c) return { error: 'We could not find your partner page. Reload the page.', sent: 0 }
  const due = await remindable(c.org.id, c.partner.id, args.now ?? new Date())
  if (!due.length) return { error: 'No one is due a reminder: each alum gets one, a week or more after their invitation, and only if they have not joined.', sent: 0 }
  const sent = await sendInvites(c.org, c.partner, due.slice(0, MAX_ALUMNI_PER_SEND), args.userId, args.replyTo, 'reminder')
  captureServerEvent(args.userId, 'come_home_reminder_sent', { institutionId: c.org.id, partnerId: c.partner.id, sent, due: due.length, demo: c.org.isDemo })
  return { sent }
}

/** Members invited for this college who have not joined, are not suppressed, were never reminded, and were invited a week or more ago. */
async function remindable(institutionId: string, partnerId: string, now: Date): Promise<string[]> {
  const sends = await prisma.outreachSend.findMany({
    where: { campaign: { institutionId, audience: { in: [inviteAudience(partnerId), reminderAudience(partnerId)] } }, memberId: { not: null } },
    select: { memberId: true, sentAt: true, campaign: { select: { audience: true } }, member: { select: { candidateId: true, doNotContact: true, emailSuppressedAt: true, status: true, email: true } } },
    take: MAX_MEMBERS,
  })
  const by = new Map<string, { invitedAt: Date | null; reminded: boolean; ok: boolean; email: string }>()
  for (const s of sends) {
    const m = s.member
    if (!s.memberId || !m) continue
    const cur = by.get(s.memberId) ?? { invitedAt: null, reminded: false, ok: !m.candidateId && !m.doNotContact && !m.emailSuppressedAt && m.status !== 'OPTED_OUT', email: lower(m.email) }
    if (s.campaign.audience === reminderAudience(partnerId)) cur.reminded = true
    else if (s.sentAt && (!cur.invitedAt || s.sentAt < cur.invitedAt)) cur.invitedAt = s.sentAt
    by.set(s.memberId, cur)
  }
  const candidates = [...by.entries()].filter(([, v]) => v.ok && reminderDue(v.invitedAt, v.reminded, now))
  if (!candidates.length) return []
  const suppressed = new Set((await prisma.mailingSuppression.findMany({ where: { email: { in: candidates.map(([, v]) => v.email) } }, select: { email: true } })).map((s) => lower(s.email)))
  return candidates.filter(([, v]) => !suppressed.has(v.email)).map(([id]) => id)
}

// ── What the college sees ─────────────────────────────────────────────────

const MOVER_SELECT = {
  id: true, memberId: true, step: true, status: true, dueAt: true, sentAt: true, answeredAt: true, moved: true, job: true, employer: true,
  memberCompanyId: true, startMonth: true, addressInRegion: true, employerConsent: true, employerStatus: true,
} satisfies Prisma.MoverCheckInSelect

/** The college's members on the organization's list who said yes to being counted (journeyDetails.comeHome). */
async function taggedMembers(institutionId: string, partnerId: string): Promise<string[]> {
  const rows = await prisma.institutionMember.findMany({
    where: { institutionId, candidate: { journeyDetails: { path: [COME_HOME_DETAILS_KEY, 'partnerId'], equals: partnerId } } },
    select: { id: true },
    take: MAX_MEMBERS,
  })
  return rows.map((r) => r.id)
}

export interface ComeHomeStatus {
  link: CampaignLink | null
  url: string | null
  counts: ComeHomeCounts
  /** Alumni due their one reminder now. */
  remindable: number
  region: string
  org: string
}

export async function loadComeHomeStatus(institutionId: string, partnerId: string, now = new Date()): Promise<ComeHomeStatus | null> {
  const c = await orgAndCollege(institutionId, partnerId)
  if (!c) return null
  const link = comeHomeLinkFor(readCampaignLinks(c.org.enabledFeatures), partnerId)
  const empty: ComeHomeCounts = { invited: 0, signedUp: 0, moved: 0, hired: 0 }
  const base = { link, url: link ? `${SITE}/i/${c.org.slug}/c/${link.key}` : null, region: regionNameOf(c.org), org: orgNameOf(c.org) }
  if (!link) return { ...base, counts: empty, remindable: 0 }
  const [invitedRows, tagged, due] = await Promise.all([
    prisma.outreachSend.findMany({ where: { campaign: { institutionId, audience: inviteAudience(partnerId) }, sentAt: { not: null } }, select: { memberId: true }, distinct: ['memberId'], take: MAX_MEMBERS }),
    taggedMembers(institutionId, partnerId),
    remindable(institutionId, partnerId, now),
  ])
  let moved = 0
  let hired = 0
  if (tagged.length) {
    const rows = await prisma.moverCheckIn.findMany({ where: { institutionId, memberId: { in: tagged } }, select: MOVER_SELECT, take: 3000 }).catch(() => [] as (MoverRow & { memberId: string })[])
    const by = new Map<string, MoverRow[]>()
    for (const r of rows) by.set(r.memberId, [...(by.get(r.memberId) ?? []), r])
    for (const list of by.values()) {
      const s = moverStatus(list)
      if (s.moved === 'yes') moved++
      if (s.job === 'region' && s.employerStatus !== 'NO') hired++
    }
  }
  return { ...base, counts: { invited: invitedRows.length, signedUp: tagged.length, moved, hired }, remindable: due.length }
}

// ── The public sign-up and the welcome step ───────────────────────────────

export type ComeHomeSignUp = { ok: true; emailed: boolean; welcome?: string } | { ok: false; error: string; signIn?: string }

/**
 * "Send me my link" on the Come home page: the person goes on the organization's list and is emailed their personal join link (the
 * address must be proven before an account opens). Signed in as that address already: straight to the welcome step, nothing sent.
 */
export async function signUpComeHome(args: { orgSlug: string; key: string; firstName: string; lastName: string; email: string; signedInEmail: string | null }): Promise<ComeHomeSignUp> {
  const found = await comeHomeFor(args.orgSlug, args.key)
  if (!found?.link?.partnerId) return { ok: false, error: 'This page is no longer open. Ask your college for its current link.' }
  const { org, link } = found
  const email = lower(args.email)
  const welcome = `/i/${org.slug}/welcome`
  let m = await prisma.institutionMember.findFirst({ where: { institutionId: org.id, email }, select: { id: true, candidateId: true, status: true, doNotContact: true, emailSuppressedAt: true } })
  if (m?.candidateId && (m.status === 'CLAIMED' || m.status === 'ACTIVE')) return { ok: false, error: `You are already on ${orgNameOf(org)}’s list. Sign in to open your account.`, signIn: `/auth/login?next=${encodeURIComponent(`/i/${org.slug}/candidate`)}` }
  if (m?.status === 'OPTED_OUT') return { ok: false, error: `This address asked not to hear from ${orgNameOf(org)}. Use another address.` }
  if (!m) {
    m = await prisma.institutionMember.create({
      data: { institutionId: org.id, email, firstName: args.firstName || null, lastName: args.lastName || null, affiliation: 'PARTICIPANT', matchMethod: 'MANUAL', isSampleData: org.isDemo, ...selfJoinFields(org.orgType, 'come_home') },
      select: { id: true, candidateId: true, status: true, doNotContact: true, emailSuppressedAt: true },
    })
  }
  if (args.signedInEmail && lower(args.signedInEmail) === email) return { ok: true, emailed: false, welcome }
  const [suppressed, risky] = await Promise.all([
    prisma.mailingSuppression.findUnique({ where: { email }, select: { email: true } }),
    prisma.crmPerson.findFirst({ where: { email: { equals: email, mode: 'insensitive' }, emailVerifiedStatus: { in: [...NOT_DELIVERABLE] }, deletedAt: null }, select: { id: true } }),
  ])
  if (isRoleAddress(email) || suppressed || risky || m.doNotContact || m.emailSuppressedAt) return { ok: false, error: 'We can’t send to that address. Use a personal email you read.' }
  const partner = await partnerOf(org.id, link.partnerId!)
  const copy = inviteEmail({ college: partner?.name ?? 'Your college', region: regionNameOf(org), org: orgNameOf(org) }, 'signup')
  const res = await sendCampaign({ institutionId: org.id, type: 'WELCOME', subject: copy.subject, body: copy.body, createdBy: `comehome:${link.key}`, recipients: [{ memberId: m.id }], audience: inviteAudience(link.partnerId!) })
  if (res.sent && m.status === 'IMPORTED') await prisma.institutionMember.update({ where: { id: m.id }, data: { status: 'INVITED' } })
  return { ok: true, emailed: res.sent > 0 || res.demo }
}

/**
 * Which college's Come home campaign brought this member, if any: the campaign link they came through (the cookie), else their
 * Come home invitation or sign-up link. Read by the welcome step to ask whether the college may count them.
 */
export async function cameHomeVia(institutionId: string, memberId: string, cookieLink: string | null): Promise<{ partnerId: string; college: string; key: string } | null> {
  const org = await prisma.institution.findUnique({ where: { id: institutionId }, select: { enabledFeatures: true } })
  const links = readCampaignLinks(org?.enabledFeatures)
  let partnerId = cookieLink ? links.find((l) => l.key === cookieLink)?.partnerId ?? null : null
  if (!partnerId) {
    const send = await prisma.outreachSend.findFirst({ where: { memberId, campaign: { institutionId, audience: { startsWith: 'comehome' } } }, orderBy: { createdAt: 'desc' }, select: { campaign: { select: { audience: true } } } })
    partnerId = partnerOfAudience(send?.campaign.audience)
  }
  if (!partnerId) return null
  const [partner, link] = [await partnerOf(institutionId, partnerId), comeHomeLinkFor(links, partnerId)]
  return partner && link ? { partnerId, college: partner.name, key: link.key } : null
}

/**
 * The welcome step's answers for a Come home arrival: the college may count them (only on yes), and whether they are thinking of
 * moving back (the region's relocation question, so the mover check-ins follow up). One statement on their own profile.
 */
export async function saveComeHomeAnswers(args: { candidateId: string; institutionId: string; orgSlug: string; orgName: string; partnerId: string; count: boolean; intent: Intent | null; now?: Date }) {
  const at = (args.now ?? new Date()).toISOString()
  const region = regionSlugOf({ slug: args.orgSlug, name: args.orgName })
  const tag = args.count ? JSON.stringify({ institutionId: args.institutionId, partnerId: args.partnerId, at }) : null
  const intent = args.intent && region ? JSON.stringify(comeHomeRelocation(region, args.intent, at)) : null
  if (tag) {
    await prisma.$executeRaw`UPDATE "CandidateProfile" SET "journeyDetails" = jsonb_set(COALESCE("journeyDetails", '{}'::jsonb), '{comeHome}', ${tag}::jsonb, true) WHERE id = ${args.candidateId}`
  }
  if (intent) {
    await prisma.$executeRaw`UPDATE "CandidateProfile" SET "journeyDetails" = jsonb_set(COALESCE("journeyDetails", '{}'::jsonb), '{relocationIntent}', ${intent}::jsonb, true) WHERE id = ${args.candidateId}`
  }
}

/** The partner's first alum who moved home goes in the organization's feed once. Called after a mover says they moved. */
export async function notifyIfAlumMoved(institutionId: string, candidateId: string | null): Promise<void> {
  if (!candidateId) return
  const c = await prisma.candidateProfile.findUnique({ where: { id: candidateId }, select: { journeyDetails: true } })
  const tag = (c?.journeyDetails as Record<string, unknown> | null)?.[COME_HOME_DETAILS_KEY] as { institutionId?: string; partnerId?: string } | undefined
  if (!tag?.partnerId || tag.institutionId !== institutionId) return
  const partner = await partnerOf(institutionId, tag.partnerId)
  if (!partner) return
  const { notifyOrg } = await import('@/lib/notifications/org-notifications')
  await notifyOrg(institutionId, {
    kind: 'alumni_moved',
    title: `First ${partner.name} alum moved home`,
    body: `An alum who came in through ${partner.name}’s Come home campaign says they moved to the region.`,
    href: '/workforce-hub/board?r=movers',
    dedupeKey: `alumni_moved:${partner.id}`,
    meta: { partnerId: partner.id },
  })
}

/** The college's first counted alum who signed up goes in the organization's feed once. */
export async function notifyAlumSignedUp(institutionId: string, partnerId: string, college: string): Promise<void> {
  const { notifyOrg } = await import('@/lib/notifications/org-notifications')
  await notifyOrg(institutionId, {
    kind: 'alumni_signup',
    title: `First ${college} alum signed up`,
    body: `An alum living outside the region joined through ${college}’s Come home campaign.`,
    href: '/workforce-hub/board?r=campaign',
    dedupeKey: `alumni_signup:${partnerId}`,
    meta: { partnerId },
  })
}
