// Rapid response onboarding (owner brief, 2026-12-21): a layoff's people get NextChapter accounts tied to the organization.
//
// - A worker who signs up on the public rapid response page is emailed their personal join link from the organization (the
//   address has to be proven before an account opens; docs/onboarding-flow.md).
// - Staff paste or upload the roster the employer gave them; after an explicit Send each person gets one invitation from the
//   organization (sendCampaign: the org's name, its reply-to, an unsubscribe link). Shared inboxes, anyone suppressed
//   (MailingSuppression, or the member's own unsubscribe, bounce or complaint) and anyone already invited are skipped.
// - The join link signs them in as that address (join.ts) and, after the privacy choices, starts the question flow with the
//   layoff answered (rapidPrefill): résumé next, then aiming, where, coach, payoff, welcome. No step is added.
// - Staff see, per offer, who was invited, opened, signed up, uploaded a résumé, made a plan, applied and was hired, and can
//   remind anyone who has not started, once a week at most.
//
// Nothing here writes to a member's Google account. Data: every read is one offer's people (bounded by MAX_PEOPLE), and the
// progress view is held for PROGRESS_TTL_MS per instance.

import 'server-only'
import { prisma } from '@/lib/prisma'
import { sendCampaign } from '@/lib/higher-ed/outreach'
import { captureServerEvent } from '@/lib/posthog/server'
import { institutionEntitlements } from '@/lib/plans/entitlements'
import { engagedMemberCount } from '@/lib/plans/member-cap'
import { readProfile, regionAreas } from '@/lib/higher-ed/profile'
import { applyJourneyChange } from '@/lib/journey/apply'
import { saveSituation } from '@/lib/onboarding/save-situation'
import { whereYouAreWrites } from '@/lib/onboarding/answers'
import { isOnboardingBundlesOn } from '@/lib/onboarding/flag'
import { progressPatch } from '@/lib/onboarding/progress'
import { applyRosterFacts, MAX_ROSTER_PER_SEND, parseRosterList, type RosterFacts, type RosterRow } from './bulk-invite'
import { milestoneReached, RAPID_DETAILS_KEY, rapidOf, rapidPrefill, reminderDue, type ProgressPerson, type RapidContext } from './rapid-onboarding-shared'
import { notifyRapidFeed } from './rapid-feed-hook'
import { isRoleAddress } from '@/lib/email/generic-address'

/** The most people one offer's progress view reads. A layoff roster is a few hundred; the largest WARN filings are a few thousand. */
export const MAX_PEOPLE = 3000
export const PROGRESS_TTL_MS = 3 * 60_000

const lower = (e: string) => e.trim().toLowerCase()

async function loadRapid(institutionId: string, id: string) {
  return prisma.rapidResponse.findFirst({
    where: { id, institutionId },
    select: {
      id: true,
      title: true,
      employerName: true,
      seats: true,
      isActive: true,
      memberCompanyId: true,
      warnNoticeId: true,
      createdAt: true,
      warnNotice: { select: { noticeDate: true, effectiveDate: true, state: true, county: true } },
      institution: { select: { id: true, slug: true, name: true, programBrandName: true, plan: true, profile: true, orgType: true, isDemo: true } },
      _count: { select: { participants: true } },
    },
  })
}
type Rapid = NonNullable<Awaited<ReturnType<typeof loadRapid>>>

export const rapidOrgName = (r: Pick<Rapid, 'institution'>) => r.institution.programBrandName ?? r.institution.name

/** The layoff, as the onboarding pre-fill needs it. The state is the notice's, else the organization's region's first state. */
function contextOf(r: Rapid): RapidContext {
  const region = regionAreas(readProfile(r.institution.profile).region)
  return {
    rapidResponseId: r.id,
    institutionId: r.institution.id,
    slug: r.institution.slug,
    orgName: rapidOrgName(r),
    employer: r.employerName,
    warnNoticeId: r.warnNoticeId,
    noticeDate: r.warnNotice?.noticeDate ?? null,
    effectiveDate: r.warnNotice?.effectiveDate ?? null,
    state: r.warnNotice?.state ?? region[0]?.state ?? null,
    county: r.warnNotice?.county ?? null,
  }
}

// ── Roster ─────────────────────────────────────────────────────────────────

/** What the server knows about a roster's addresses: suppressions, who is already on this offer or joined, and the room left. */
export async function rosterFacts(r: Rapid, emails: string[]): Promise<RosterFacts> {
  const list = [...new Set(emails.map(lower))].slice(0, MAX_ROSTER_PER_SEND * 2)
  const [suppressedRows, members, engaged] = await Promise.all([
    list.length ? prisma.mailingSuppression.findMany({ where: { email: { in: list } }, select: { email: true } }) : [],
    list.length
      ? prisma.institutionMember.findMany({
          where: { institutionId: r.institution.id, email: { in: list } },
          select: { email: true, rapidResponseId: true, candidateId: true, status: true, doNotContact: true, emailSuppressedAt: true },
        })
      : [],
    institutionEntitlements({ plan: r.institution.plan }).memberCap === null ? Promise.resolve(0) : engagedMemberCount(r.institution.id),
  ])
  const suppressed = new Set(suppressedRows.map((s) => lower(s.email)))
  const invited = new Set<string>()
  const joined = new Set<string>()
  for (const m of members) {
    const e = lower(m.email)
    if (m.doNotContact || m.emailSuppressedAt || m.status === 'OPTED_OUT') suppressed.add(e)
    else if (m.candidateId && (m.status === 'CLAIMED' || m.status === 'ACTIVE')) joined.add(e)
    else if (m.rapidResponseId === r.id) invited.add(e)
  }
  const cap = institutionEntitlements({ plan: r.institution.plan }).memberCap
  const capLeft = cap === null ? null : Math.max(0, cap - engaged)
  const seatsLeft = r.seats ? Math.max(0, r.seats - r._count.participants) : null
  const room = capLeft === null ? seatsLeft : seatsLeft === null ? capLeft : Math.min(capLeft, seatsLeft)
  return { suppressed, invited, joined, room }
}

/** The preview: the parsed roster with the server's checks, so every skipped row says why before anything is sent. */
export async function previewRoster(institutionId: string, id: string, text: string): Promise<{ rows: RosterRow[]; error?: string }> {
  const r = await loadRapid(institutionId, id)
  if (!r) return { rows: [], error: 'That offer is gone. Reload the page.' }
  const parsed = parseRosterList(text)
  const facts = await rosterFacts(r, parsed.filter((x) => x.status === 'ok').map((x) => x.email))
  return { rows: applyRosterFacts(parsed, facts) }
}

/**
 * The send, after staff press Send: the roster parsed and checked again (the preview and the send never disagree), each person
 * added to the organization's list on this offer, and one invitation each from the organization.
 */
export async function inviteRoster(args: { institutionId: string; id: string; text: string; createdBy: string }): Promise<{ error?: string; sent: number; skipped: number; demo: boolean; rows: number }> {
  const r = await loadRapid(args.institutionId, args.id)
  if (!r) return { error: 'That offer is gone. Reload the page.', sent: 0, skipped: 0, demo: false, rows: 0 }
  const parsed = parseRosterList(args.text)
  const ready = parsed.filter((x) => x.status === 'ok')
  if (ready.length > MAX_ROSTER_PER_SEND) return { error: `Send up to ${MAX_ROSTER_PER_SEND} people at a time. Split the list and send the rest next.`, sent: 0, skipped: 0, demo: r.institution.isDemo, rows: parsed.length }
  const checked = applyRosterFacts(parsed, await rosterFacts(r, ready.map((x) => x.email)))
  const go = checked.filter((x) => x.status === 'ok')
  if (!go.length) return { error: 'No one in the list can be invited. The preview says why for each row.', sent: 0, skipped: parsed.length, demo: r.institution.isDemo, rows: parsed.length }

  // Each person on the organization's list, on this offer. Someone already listed (an alum, a past participant) keeps their row.
  const existing = await prisma.institutionMember.findMany({ where: { institutionId: r.institution.id, email: { in: go.map((x) => x.email) } }, select: { id: true, email: true } })
  const byEmail = new Map(existing.map((m) => [lower(m.email), m.id]))
  const memberIds: string[] = []
  for (const row of go) {
    const known = byEmail.get(row.email)
    if (known) {
      await prisma.institutionMember.update({ where: { id: known }, data: { rapidResponseId: r.id, ...(r.memberCompanyId ? { memberCompanyId: r.memberCompanyId } : {}), lastKnownEmployer: r.employerName, ...(row.title ? { lastKnownTitle: row.title } : {}) } })
      memberIds.push(known)
    } else {
      const m = await prisma.institutionMember.create({
        data: {
          institutionId: r.institution.id,
          email: row.email,
          firstName: row.firstName,
          lastName: row.lastName,
          affiliation: 'PARTICIPANT',
          matchMethod: 'MANUAL',
          lastKnownEmployer: r.employerName,
          lastKnownTitle: row.title,
          memberCompanyId: r.memberCompanyId,
          rapidResponseId: r.id,
        },
        select: { id: true },
      })
      memberIds.push(m.id)
    }
  }
  const sent = await sendRapidInvites(r, memberIds, args.createdBy, 'invite')
  return { sent, skipped: parsed.length - sent, demo: r.institution.isDemo, rows: parsed.length }
}

function inviteCopy(r: Rapid, kind: 'invite' | 'reminder' | 'signup') {
  const org = rapidOrgName(r)
  const employer = r.employerName
  if (kind === 'reminder')
    return {
      subject: `Your free job search help from ${org} is still waiting`,
      body: `Hi {{firstName}},

A reminder from ${org}: your free NextChapter account for people affected by the ${employer} layoff is ready. Your résumé read, a plan for each week, jobs near you that fit, and the unemployment benefits for your state.

Your personal link: {{link}}

${org}`,
    }
  if (kind === 'signup')
    return {
      subject: `Your link to start with ${org}`,
      body: `Hi {{firstName}},

You signed up for help after the ${employer} layoff. This link opens your free NextChapter account with ${org}; the layoff is already filled in:

{{link}}

${org}`,
    }
  return {
    subject: `Free job search help after the ${employer} layoff`,
    body: `Hi {{firstName}},

${org} is working with people affected by the ${employer} layoff, and has a free NextChapter account ready for you: your résumé read and scored, a plan for each week, jobs near you that fit it, the unemployment benefits and programs for your state, and a weekly email with new jobs.

Your personal link starts you with the layoff already filled in: {{link}}

What you do there stays yours: ${org} sees that you joined, and only what you choose to share.

${org}`,
  }
}

/** One email each through the organization's sender; invited members move from IMPORTED to INVITED. Returns how many went. */
async function sendRapidInvites(r: Rapid, memberIds: string[], createdBy: string, kind: 'invite' | 'reminder' | 'signup'): Promise<number> {
  if (!memberIds.length) return 0
  const copy = inviteCopy(r, kind)
  const res = await sendCampaign({ institutionId: r.institution.id, type: 'WELCOME', subject: copy.subject, body: copy.body, createdBy, recipients: memberIds.map((memberId) => ({ memberId })) })
  const sentIds = [...res.sendIds.keys()]
  if (sentIds.length) await prisma.institutionMember.updateMany({ where: { id: { in: sentIds }, status: 'IMPORTED' }, data: { status: 'INVITED' } })
  forgetProgress(r.id)
  return res.sent
}

// ── Public sign-up: the personal link ──────────────────────────────────────

/**
 * After someone signs up on the public page: their personal join link, emailed from the organization. Not sent to a
 * suppressed address, a shared inbox, or someone who already joined (they sign in instead).
 */
export async function sendSignUpLink(args: { institutionId: string; rapidResponseId: string; email: string }): Promise<{ sent: boolean; joined: boolean }> {
  const r = await loadRapid(args.institutionId, args.rapidResponseId)
  if (!r) return { sent: false, joined: false }
  const email = lower(args.email)
  const m = await prisma.institutionMember.findFirst({ where: { institutionId: r.institution.id, email }, select: { id: true, candidateId: true, status: true } })
  if (!m) return { sent: false, joined: false }
  if (m.candidateId && (m.status === 'CLAIMED' || m.status === 'ACTIVE')) return { sent: false, joined: true }
  if (isRoleAddress(email) || (await rosterFacts(r, [email])).suppressed.has(email)) return { sent: false, joined: false }
  const sent = await sendRapidInvites(r, [m.id], `rapid:${r.id}`, 'signup')
  return { sent: sent > 0, joined: false }
}

// ── Reminders ──────────────────────────────────────────────────────────────

/** A reminder to everyone given (or everyone on the offer) who has not started, skipping anyone emailed in the last 7 days. */
export async function sendReminders(args: { institutionId: string; id: string; memberIds?: string[]; createdBy: string; now?: Date }): Promise<{ error?: string; sent: number; throttled: number }> {
  const r = await loadRapid(args.institutionId, args.id)
  if (!r) return { error: 'That offer is gone. Reload the page.', sent: 0, throttled: 0 }
  const now = args.now ?? new Date()
  const people = await prisma.institutionMember.findMany({
    where: {
      institutionId: r.institution.id,
      rapidResponseId: r.id,
      candidateId: null,
      doNotContact: false,
      emailSuppressedAt: null,
      status: { in: ['IMPORTED', 'INVITED'] },
      ...(args.memberIds ? { id: { in: args.memberIds.slice(0, MAX_ROSTER_PER_SEND) } } : {}),
    },
    take: MAX_ROSTER_PER_SEND,
    select: { id: true, email: true, outreachSends: { where: { sentAt: { not: null } }, orderBy: { sentAt: 'desc' }, take: 1, select: { sentAt: true } } },
  })
  const suppressed = new Set((people.length ? await prisma.mailingSuppression.findMany({ where: { email: { in: people.map((p) => lower(p.email)) } }, select: { email: true } }) : []).map((s) => lower(s.email)))
  const due = people.filter((p) => !suppressed.has(lower(p.email)) && reminderDue(p.outreachSends[0]?.sentAt ?? null, now))
  const sent = await sendRapidInvites(r, due.map((p) => p.id), args.createdBy, 'reminder')
  return { sent, throttled: people.length - due.length }
}

// ── Starting onboarding with the layoff filled in ──────────────────────────

/**
 * Called when a rapid response member finishes the join's privacy choices. Answers "Where you are" with the layoff (the same
 * writes as the first onboarding step: saveSituation and whereYouAreWrites), keeps the layoff and its place on the profile, and
 * marks the account a light account so registration waits for the remaining questions (sync-registration.ts), exactly as an
 * account opened from an email does. Returns the offer id, or null when the member did not come through one.
 */
export async function startRapidOnboarding(args: { candidateId: string; memberId: string; email: string | null }): Promise<string | null> {
  const m = await prisma.institutionMember.findUnique({
    where: { id: args.memberId },
    select: { firstName: true, lastName: true, email: true, rapidResponseId: true, institutionId: true, enrollments: { where: { rapidResponseId: { not: null } }, orderBy: { appliedAt: 'desc' }, take: 1, select: { rapidResponseId: true } } },
  })
  const rapidId = m?.rapidResponseId ?? m?.enrollments[0]?.rapidResponseId ?? null
  if (!m || !rapidId) return null
  const r = await loadRapid(m.institutionId, rapidId)
  if (!r) return null
  const profile = await prisma.candidateProfile.findUnique({ where: { id: args.candidateId }, select: { desireComplete: true, journeyDetails: true, currentState: true, firstName: true, lastName: true, email: true, lightAccountAt: true, registrationCompletedAt: true } })
  if (!profile) return null
  const pre = rapidPrefill(contextOf(r))
  // A member who already answered the questions keeps their answers; only the layoff is recorded.
  if (!profile.desireComplete) {
    const saved = await saveSituation(args.candidateId, pre.situation)
    if (saved.ok) {
      const writes = whereYouAreWrites('LAID_OFF', pre.answers)
      const bundles = isOnboardingBundlesOn(args.email ?? m.email)
      await applyJourneyChange(args.candidateId, {
        stage: writes.stage,
        details: { ...writes.details, ...pre.details, ...(bundles ? progressPatch(profile.journeyDetails, { completed: 'where_you_are' }) : {}) },
        source: 'ONBOARDING',
      })
      await prisma.candidateProfile.update({
        where: { id: args.candidateId },
        data: {
          ...writes.profile,
          ...(!profile.currentState && pre.profile.currentState ? { currentState: pre.profile.currentState } : {}),
          ...(!profile.firstName && m.firstName ? { firstName: m.firstName } : {}),
          ...(!profile.lastName && m.lastName ? { lastName: m.lastName } : {}),
          ...(!profile.email ? { email: m.email } : {}),
          ...(!profile.registrationCompletedAt && !profile.lightAccountAt ? { lightAccountAt: new Date() } : {}),
        },
      })
    }
  } else {
    await applyJourneyChange(args.candidateId, { details: { [RAPID_DETAILS_KEY]: pre.details[RAPID_DETAILS_KEY] }, source: 'ONBOARDING' })
  }
  // The first person to join from an offer is news for the organization's feed.
  const joined = await prisma.institutionMember.count({ where: { rapidResponseId: r.id, candidateId: { not: null } } })
  if (milestoneReached('signed_up', joined - 1, joined)) await notifyRapidFeed({ kind: 'rapid_first_signup', institutionId: r.institution.id, rapidResponseId: r.id, employer: r.employerName, count: 1 })
  forgetProgress(r.id)
  return r.id
}

/** When a rapid response member commits to their first week (onboarding's last step): the event and the org feed's milestones. */
export async function noteRapidOnboardingCompleted(candidateId: string): Promise<void> {
  const p = await prisma.candidateProfile.findUnique({ where: { id: candidateId }, select: { journeyDetails: true, _count: { select: { resumes: true } } } })
  const rapid = rapidOf(p?.journeyDetails)
  if (!p || !rapid) return
  const hasResume = p._count.resumes > 0
  captureServerEvent(candidateId, 'rapid_onboarding_completed', { rapidResponseId: rapid.id, institutionId: rapid.institutionId, hasResume })
  const done = await prisma.institutionMember.count({ where: { rapidResponseId: rapid.id, candidate: { introCommittedAt: { not: null } } } })
  const mark = milestoneReached('onboarded', done - 1, done)
  if (mark) await notifyRapidFeed({ kind: 'rapid_onboarded_milestone', institutionId: rapid.institutionId, rapidResponseId: rapid.id, employer: rapid.employer, count: mark })
  forgetProgress(rapid.id)
}

// ── Progress ───────────────────────────────────────────────────────────────

const progressCache = new Map<string, { at: number; value: Promise<ProgressPerson[]> }>()
function forgetProgress(id: string) {
  for (const k of progressCache.keys()) if (k.endsWith(`:${id}`)) progressCache.delete(k)
}

async function loadProgress(institutionId: string, id: string): Promise<ProgressPerson[]> {
  const rows = await prisma.institutionMember.findMany({
    where: { institutionId, rapidResponseId: id },
    orderBy: { createdAt: 'asc' },
    take: MAX_PEOPLE,
    select: {
      id: true,
      email: true,
      firstName: true,
      lastName: true,
      lastKnownTitle: true,
      status: true,
      candidateId: true,
      doNotContact: true,
      emailSuppressedAt: true,
      outreachSends: { orderBy: { createdAt: 'desc' }, take: 5, select: { sentAt: true, openedAt: true, clickedAt: true, claimedAt: true } },
      consents: { where: { scope: { in: ['SHARE_SEARCH_DETAIL_WITH_CAREER', 'SHARE_OUTCOME'] } }, orderBy: { changedAt: 'desc' }, take: 6, select: { scope: true, granted: true } },
      candidate: {
        select: {
          introCommittedAt: true,
          journeyStage: true,
          _count: { select: { resumes: true, trackedJobs: { where: { OR: [{ appliedVia: { not: null } }, { promptAnswer: 'applied' }] } } } },
        },
      },
    },
  })
  return rows.map((m) => {
    const sends = m.outreachSends
    const sent = sends.filter((s) => s.sentAt)
    const invitedAt = sent.length ? sent[sent.length - 1].sentAt : null
    const opened = sends.map((s) => s.openedAt ?? s.clickedAt ?? s.claimedAt).filter((d): d is Date => !!d)
    const latest = (scope: string) => m.consents.find((c) => c.scope === scope)?.granted === true
    const signedUp = !!m.candidateId && (m.status === 'CLAIMED' || m.status === 'ACTIVE')
    const sharesSearch = signedUp && latest('SHARE_SEARCH_DETAIL_WITH_CAREER')
    const c = m.candidate
    return {
      memberId: m.id,
      name: [m.firstName, m.lastName].filter(Boolean).join(' ') || m.email,
      email: m.email,
      title: m.lastKnownTitle,
      invitedAt,
      openedAt: opened.length ? opened.sort((a, b) => a.getTime() - b.getTime())[0] : signedUp ? invitedAt : null,
      lastEmailAt: sent[0]?.sentAt ?? null,
      signedUp,
      sharesSearch,
      resume: sharesSearch && (c?._count.resumes ?? 0) > 0,
      plan: sharesSearch && !!c?.introCommittedAt,
      applied: sharesSearch && (c?._count.trackedJobs ?? 0) > 0,
      hired: signedUp && latest('SHARE_OUTCOME') && c?.journeyStage === 'LANDED',
      suppressed: m.doNotContact || !!m.emailSuppressedAt || m.status === 'OPTED_OUT',
    }
  })
}

/** One offer's people and how far each has got, held for a few minutes per instance (a staff page, opened a few times a day). */
export function rapidProgress(institutionId: string, id: string): Promise<ProgressPerson[]> {
  const key = `${institutionId}:${id}`
  const hit = progressCache.get(key)
  if (hit && Date.now() - hit.at < PROGRESS_TTL_MS) return hit.value
  const value = loadProgress(institutionId, id)
  progressCache.set(key, { at: Date.now(), value })
  value.catch(() => progressCache.delete(key))
  if (progressCache.size > 200) progressCache.delete(progressCache.keys().next().value!)
  return value
}

/** The offer for the staff page header. */
export async function rapidSummary(institutionId: string, id: string) {
  const r = await loadRapid(institutionId, id)
  return r ? { id: r.id, title: r.title, employer: r.employerName, seats: r.seats, isActive: r.isActive, signedUpCount: r._count.participants, orgName: rapidOrgName(r), slug: r.institution.slug, isDemo: r.institution.isDemo, noticeDate: r.warnNotice?.noticeDate ?? null, createdAt: r.createdAt } : null
}

/**
 * The join page opened from a rapid response invitation: the layoff for the page's copy, the send's first click recorded (the
 * staff view's "Opened"), and rapid_invite_opened. Null for any other join link.
 */
export async function rapidInviteOpened(sendId: string, slug: string): Promise<{ rapidResponseId: string; employer: string } | null> {
  const s = await prisma.outreachSend.findUnique({ where: { id: sendId }, select: { clickedAt: true, openedAt: true, member: { select: { rapidResponse: { select: { id: true, employerName: true } } } } } })
  const rr = s?.member?.rapidResponse
  if (!s || !rr) return null
  if (!s.clickedAt) {
    const now = new Date()
    await prisma.outreachSend.update({ where: { id: sendId }, data: { clickedAt: now, openedAt: s.openedAt ?? now } }).catch(() => null)
    captureServerEvent(`rapid:${rr.id}`, 'rapid_invite_opened', { rapidResponseId: rr.id, slug, sendId })
    forgetProgress(rr.id)
  }
  return { rapidResponseId: rr.id, employer: rr.employerName }
}
