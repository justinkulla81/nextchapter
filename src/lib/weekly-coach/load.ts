import 'server-only'
import { cache } from 'react'
import { prisma } from '@/lib/prisma'
import { dedupeByThread } from '@/lib/email-tracking/dedupe-by-thread'
import { diagnoseSearch } from '@/lib/reports/search-diagnosis'
import { orgNamesMatch } from '@/lib/text/org-name-match'
import { contactIdsAtCompanies } from '@/lib/network/contacts-at-companies'
import { formatDisplayName } from '@/lib/format-name'
import { edgesFor } from '@/lib/pivots/onet'
import { pivotJobsHref, roleForTitle, ROLES } from '@/lib/pivots/pivot-map'
import { openByMetro, searchRole } from '@/lib/relocate/planner-server'
import { metroTown } from '@/lib/relocate/planner'
import { METROS } from '@/lib/jobs/metro-region'
import { getMondayOfWeek } from '@/lib/weekly/sprint'
import { buildCoach, COACH_KINDS, type CoachFacts, type CoachKind, type CoachPerson, type CoachPick, type CoachView } from './coach'
import type { SentMessage } from './noticed'

// The reads behind the weekly coach. Everything is one member's own rows, filtered by date and bounded: typically under 10 KB a load.
// No AI call, no Google call.

const DAY = 86_400_000
/** Networking mail that starts or continues a conversation. A thank-you follows a meeting, so it is not counted as reaching out. */
const REACH_OUT_TYPES = ['FOLLOW_UP', 'CHECK_IN', 'INTRO_REQUEST', 'NETWORKING_OUTREACH'] as const

const PROFILE = {
  firstName: true, registrationCompletedAt: true, applicationVolumeGoal: true, targetRoleType: true, targetFunction: true, levelRankScore: true,
  remotePreference: true, openToRelocation: true, currentCity: true, currentState: true, resumeLatestJobTitle: true, primaryFunction: true,
  highestLevelReached: true,
} as const

export interface LoadedCoach {
  view: CoachView
  weekStart: Date
  /** They already did this week's fix. */
  acted: boolean
  /** What is already saved for this week, so showing it again writes nothing. */
  savedKind: string | null
  /** The member's messages in the last 90 days, for "best time to write". */
  sent: SentMessage[]
  outreach28: number
}

interface Message { /** The latest message of the conversation. */ at: Date; /** The first one: what an interview is compared with. */ firstAt: Date; company: string | null; thread: string | null; replied: boolean; hour: number | null; askClear: boolean | null }

async function loadMessages(candidateId: string, since: Date, gmail: boolean): Promise<Message[]> {
  const [mail, logs] = await Promise.all([
    gmail
      ? prisma.trackedEmailActivity.findMany({
          where: { candidateId, direction: 'OUTBOUND', dismissedAt: null, confidence: 'high', activityType: { in: [...REACH_OUT_TYPES] }, detectedAt: { gte: since } },
          orderBy: { detectedAt: 'desc' },
          take: 400,
          select: { id: true, threadId: true, detectedAt: true, companyName: true, askClear: true, sentHour: true },
        })
      : Promise.resolve([]),
    // With Gmail connected, an email is already in the list above, so its log would count it twice. A meeting is not a message.
    prisma.outreachLog.findMany({
      where: { candidateId, loggedAt: { gte: since }, channel: { notIn: gmail ? ['MEETING', 'EMAIL'] : ['MEETING'] } },
      orderBy: { loggedAt: 'desc' },
      take: 400,
      select: { loggedAt: true, companyName: true, contact: { select: { company: true, inferredCompany: true } } },
    }),
  ])
  const threads = [...new Set(mail.map((m) => m.threadId).filter((t): t is string => !!t))]
  const answers = threads.length
    ? await prisma.trackedEmailActivity.findMany({
        where: { candidateId, direction: 'INBOUND', threadId: { in: threads }, detectedAt: { gte: since } },
        select: { threadId: true, detectedAt: true },
        take: 1000,
      })
    : []
  const lastAnswer = new Map<string, number>()
  for (const a of answers) lastAnswer.set(a.threadId!, Math.max(lastAnswer.get(a.threadId!) ?? 0, a.detectedAt.getTime()))
  const latest = new Map(dedupeByThread(mail).map((m) => [m.threadId ?? m.id, m.detectedAt]))
  return [
    // One row per conversation, read from its first message: the ask, the hour, and whether anything came back after it.
    ...dedupeByThread([...mail].reverse()).map((m) => ({
      at: latest.get(m.threadId ?? m.id) ?? m.detectedAt, firstAt: m.detectedAt, company: m.companyName, thread: m.threadId, hour: m.sentHour, askClear: m.askClear,
      replied: !!m.threadId && (lastAnswer.get(m.threadId) ?? 0) > m.detectedAt.getTime(),
    })),
    ...logs.map((l) => ({ at: l.loggedAt, firstAt: l.loggedAt, company: l.companyName ?? l.contact?.company ?? l.contact?.inferredCompany ?? null, thread: null, hour: null, askClear: null, replied: false })),
  ]
}

async function findInsider(candidateId: string, apps: { title: string | null; companyName: string | null }[], quietSince: Date): Promise<CoachFacts['insider']> {
  const companies = [...new Set(apps.map((a) => a.companyName).filter((c): c is string => !!c))].slice(0, 25)
  const ids = (await contactIdsAtCompanies(candidateId, companies, { strict: true })).slice(0, 40)
  if (!ids.length) return null
  const rows = await prisma.supportNetworkContact.findMany({
    where: { id: { in: ids }, candidateId, removedAt: null, outreachLogs: { none: { loggedAt: { gte: quietSince } } } },
    select: { id: true, name: true, email: true, company: true, inferredCompany: true, isPriority: true, warmth: true },
  })
  const rank = (c: (typeof rows)[number]) => (c.isPriority ? 4 : 0) + (c.warmth === 'HOT' ? 2 : c.warmth === 'WARM' ? 1 : 0)
  for (const c of rows.sort((a, b) => rank(b) - rank(a))) {
    const job = apps.find((a) => a.companyName && [c.company, c.inferredCompany].some((n) => n && orgNamesMatch(n, a.companyName!)))
    if (job && isName(c.name)) return { id: c.id, name: formatDisplayName(c.name), company: c.company, email: c.email, jobTitle: job.title, jobCompany: job.companyName! }
  }
  return null
}

/** A person's name, not a mailbox or a bare handle. */
const isName = (n: string) => /^[\p{L}'’.-]+(\s+[\p{L}'’.-]+)+$/u.test(n.trim())

async function findPeople(candidateId: string, quietSince: Date): Promise<CoachPerson[]> {
  const rows = await prisma.supportNetworkContact.findMany({
    where: { candidateId, removedAt: null, warmth: { in: ['HOT', 'WARM'] }, OR: [{ email: { not: null } }, { linkedinUrl: { not: null } }], outreachLogs: { none: { loggedAt: { gte: quietSince } } } },
    orderBy: [{ isPriority: 'desc' }, { createdAt: 'desc' }],
    take: 12,
    select: { id: true, name: true, company: true, email: true },
  })
  return rows.filter((r) => isName(r.name)).slice(0, 3).map((r) => ({ ...r, name: formatDisplayName(r.name) }))
}

type CoachProfile = Pick<NonNullable<Awaited<ReturnType<typeof prisma.candidateProfile.findUnique>>>, keyof typeof PROFILE>

async function widenPicks(p: CoachProfile): Promise<CoachPick[]> {
  const role = searchRole(p)
  if (!role) return []
  const roles: CoachPick[] = edgesFor(role.roleKey)
    .filter((e) => e.fit !== 'stretch' && e.time !== 'longer' && ROLES.has(e.to))
    .slice(0, 2)
    .map((e) => ({ name: `A nearby job: ${ROLES.get(e.to)!.label}`, fact: e.brings.length ? `Uses what you already do: ${e.brings.slice(0, 2).join(' and ')}.` : e.why, href: pivotJobsHref(e.to) }))
  if (!p.openToRelocation) {
    return p.remotePreference === 'remote' ? roles : [...roles, { name: 'Remote jobs, or a wider area', fact: 'Change where you’re looking in your search details.', href: '/dashboard/search-strategy' }]
  }
  const open = await openByMetro(role.roleKey, role.bands).catch(() => ({}) as Record<string, number>)
  const best = METROS.filter((m) => (open[m.cbsa] ?? 0) >= 10 && !(p.currentCity && m.name.includes(p.currentCity))).sort((a, b) => open[b.cbsa] - open[a.cbsa])[0]
  if (!best) return roles
  const town = metroTown(best.name)
  return [...roles, { name: `Another place: ${town.city}, ${town.st}`, fact: `${open[best.cbsa].toLocaleString('en-US')} open jobs for your kind of work. You said you’d consider moving.`, href: '/dashboard/relocate' }]
}

/** What the member applies to most: the job title group, and the place when most of that group is in one. */
export function concentration(apps: { title: string | null; location: string | null; interview: boolean }[]) {
  const titled = apps.filter((a) => a.title)
  const groups = new Map<string, typeof titled>()
  for (const a of titled) {
    const key = roleForTitle(a.title!) ?? a.title!.toLowerCase().trim()
    groups.set(key, [...(groups.get(key) ?? []), a])
  }
  const top = [...groups.values()].sort((a, b) => b.length - a.length)[0] ?? []
  const names = new Map<string, number>()
  for (const a of top) names.set(a.title!.trim(), (names.get(a.title!.trim()) ?? 0) + 1)
  const places = new Map<string, number>()
  for (const a of top) { const p = a.location?.split(',')[0].trim(); if (p) places.set(p, (places.get(p) ?? 0) + 1) }
  const place = [...places.entries()].sort((a, b) => b[1] - a[1])[0]
  return {
    titled: titled.length,
    topTitle: [...names.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null,
    topPlace: place && place[1] === top.length ? place[0] : null,
    topCount: top.length,
    topInterviews: top.filter((a) => a.interview).length,
  }
}

/** Splits interviews by what came first: a message to someone there, or only an application. One we cannot place counts for applications. */
export function splitInterviews(interviews: { company: string | null; at: Date }[], messages: { company: string | null; firstAt: Date }[]) {
  let fromMessages = 0
  let fromApplications = 0
  const seen: string[] = []
  for (const i of [...interviews].sort((a, b) => a.at.getTime() - b.at.getTime())) {
    if (i.company) {
      if (seen.some((s) => orgNamesMatch(s, i.company!))) continue
      seen.push(i.company)
    }
    if (i.company && messages.some((m) => m.company && m.firstAt < i.at && orgNamesMatch(m.company, i.company!))) fromMessages++
    else fromApplications++
  }
  return { fromMessages, fromApplications }
}

export const loadCoach = cache(async function loadCoach(candidateId: string): Promise<LoadedCoach> {
  const now = new Date()
  const ago = (days: number) => new Date(now.getTime() - days * DAY)
  const weekStart = getMondayOfWeek(now)
  const lastMonday = new Date(weekStart.getTime() - 7 * DAY)
  const [profile, gmail, weeks] = await Promise.all([
    prisma.candidateProfile.findUniqueOrThrow({ where: { id: candidateId }, select: PROFILE }),
    prisma.emailConnection.count({ where: { candidateId, disconnectedAt: null } }).then((n) => n > 0),
    prisma.coachWeek.findMany({ where: { candidateId, weekStart: { gte: lastMonday } }, select: { weekStart: true, kind: true, actedAt: true }, take: 2 }),
  ])
  const [apps, invites, messages, insiderApps, people, saved] = await Promise.all([
    prisma.jobPosting.findMany({
      where: { candidateId, appliedAt: { gte: ago(28), lte: now } },
      select: { title: true, companyName: true, location: true, channel: true, appliedAt: true, interviewLandedAt: true, declinedAt: true, declinedBy: true },
      take: 500,
    }),
    // Interviews in the last 4 weeks, whenever the application went out: from email, and the ones they marked.
    Promise.all([
      prisma.trackedEmailActivity.findMany({
        where: { candidateId, direction: 'INBOUND', dismissedAt: null, confidence: 'high', activityType: 'INTERVIEW_INVITE', detectedAt: { gte: ago(28) } },
        select: { id: true, threadId: true, companyName: true, detectedAt: true },
        take: 100,
      }),
      prisma.jobPosting.findMany({ where: { candidateId, interviewLandedAt: { gte: ago(28) } }, select: { companyName: true, interviewLandedAt: true }, take: 100 }),
    ]).then(([mail, marked]) => [
      ...dedupeByThread(mail).map((m) => ({ company: m.companyName, at: m.detectedAt })),
      ...marked.map((m) => ({ company: m.companyName, at: m.interviewLandedAt! })),
    ]),
    loadMessages(candidateId, ago(90), gmail),
    prisma.jobPosting.findMany({
      where: { candidateId, appliedAt: { gte: ago(28) }, companyName: { not: null }, declinedAt: null, offerReceivedAt: null },
      orderBy: { appliedAt: 'desc' }, select: { title: true, companyName: true }, take: 25,
    }),
    findPeople(candidateId, ago(14)),
    prisma.jobPosting.findMany({
      where: { candidateId, appliedAt: null, declinedAt: null, title: { not: null }, companyName: { not: null }, createdAt: { gte: ago(45) } },
      orderBy: [{ fitScore: { sort: 'desc', nulls: 'last' } }, { createdAt: 'desc' }], select: { title: true, companyName: true, location: true, createdAt: true }, take: 3,
    }),
  ])

  const recent = messages.filter((m) => m.at >= ago(28))
  const { fromMessages, fromApplications } = splitInterviews(invites, messages)
  const landed = (company: string | null) => !!company && invites.some((i) => i.company && orgNamesMatch(i.company, company))
  const rows = apps.map((a) => ({ ...a, interview: !!a.interviewLandedAt || landed(a.companyName) }))
  const shape = concentration(rows)
  const checks = diagnoseSearch({
    now,
    applications: rows.map((a) => ({
      title: a.title, companyName: a.companyName, location: a.location, channel: a.channel, appliedAt: a.appliedAt!,
      interviewAt: a.interviewLandedAt ?? (a.interview ? now : null), rejectedAt: a.declinedBy === 'CANDIDATE' ? null : a.declinedAt,
    })),
    events: [], outreachLast28: recent.length, outreachPrior28: 0, weeklyGoal: profile.applicationVolumeGoal, targetRole: profile.targetRoleType,
    targetFunction: profile.targetFunction, levelRankScore: profile.levelRankScore, remotePreference: profile.remotePreference,
    openToRelocation: profile.openToRelocation, homeMetro: null,
  }).checks
  const acts = (key: string) => checks.find((c) => c.key === key)?.verdict === 'act'
  const asks = recent.filter((m) => m.askClear !== null)
  const lastRow = weeks.find((w) => w.weekStart.getTime() === lastMonday.getTime())
  const lastSent = messages.filter((m) => m.at >= lastMonday && m.at < weekStart)
  const thisRow = weeks.find((w) => w.weekStart.getTime() === weekStart.getTime())
  const [insider, widen] = await Promise.all([
    findInsider(candidateId, insiderApps, ago(14)),
    shape.titled >= 8 ? widenPicks(profile) : Promise.resolve([]),
  ])

  const facts: CoachFacts = {
    firstName: profile.firstName,
    daysIn: profile.registrationCompletedAt ? Math.floor((now.getTime() - profile.registrationCompletedAt.getTime()) / DAY) : 0,
    weeklyGoal: Math.max(1, profile.applicationVolumeGoal ?? 5),
    applications: apps.length,
    applicationInterviews: fromApplications,
    messages: recent.length,
    messageInterviews: fromMessages,
    replies: gmail ? recent.filter((m) => m.replied).length : null,
    asksChecked: asks.length,
    asksClear: asks.filter((m) => m.askClear).length,
    ...shape,
    tooWide: acts('breadth'),
    tooHigh: acts('level'),
    insider,
    people,
    savedJobs: saved.map((s) => ({ name: `${s.title}, ${s.companyName}`, fact: [s.location, `Saved ${s.createdAt.toLocaleDateString('en-US', { month: 'long', day: 'numeric' })}`].filter(Boolean).join(' · '), href: '/dashboard/find-my-job' })),
    widen,
    lastWeek: lastRow ? { acted: !!lastRow.actedAt, messages: lastSent.length, replies: gmail ? lastSent.filter((m) => m.replied).length : null } : null,
  }
  const held = COACH_KINDS.find((k) => k === thisRow?.kind) ?? null
  return {
    view: buildCoach(facts, held as CoachKind | null),
    weekStart,
    acted: !!thisRow?.actedAt,
    savedKind: thisRow?.kind ?? null,
    sent: messages.filter((m) => m.thread).map((m) => ({ hour: m.hour, replied: m.replied })),
    outreach28: recent.length,
  }
})

/** Keeps this week's fix the same until Monday. Written when it is shown; a changed choice (the starter step giving way) is saved over. */
export async function commitCoachShown(candidateId: string, c: Pick<LoadedCoach, 'weekStart' | 'view' | 'savedKind'>): Promise<void> {
  if (c.savedKind === c.view.kind) return
  await prisma.coachWeek.upsert({
    where: { candidateId_weekStart: { candidateId, weekStart: c.weekStart } },
    create: { candidateId, weekStart: c.weekStart, kind: c.view.kind },
    update: { kind: c.view.kind },
  })
}
