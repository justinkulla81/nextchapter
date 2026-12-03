import 'server-only'
import { prisma } from '@/lib/prisma'
import { emailCountsFor } from '@/lib/crm/email-counts'
import { pendingClaims } from '@/lib/org-claims/approval'
import { classifyReply } from '@/lib/outreach/reply-class'
import { isBulkSubject, isCalendarResponseSubject } from '@/lib/network/needs-follow-up'
import { OLD_DAYS, type CheckLink, type TodayGroup, type TodayItem } from '@/lib/crm/today'

// Loads the CRM Today list (src/lib/crm/today.ts). Data: at most 300 unanswered replies, 400 due to-dos, 300 people and 200 deals
// past their follow-up date (production on 2026-12-03: 105, 197, 108, 22), narrow rows, plus one grouped email-count query for the
// people on the list: well under 1 MB a load, a few loads a day (admin only), so under 0.01 GB a day.

const DAY = 86_400_000
const REPLY_WINDOW_DAYS = 60

const personHref = (id: string) => `/support/admin/crm/people/${id}`
const orgHref = (id: string) => `/support/admin/crm/organizations/${id}`

/** The people queue's rule: a row snoozed there after its date stays hidden until a newer date arrives. */
/** Mail logged as "inbound" that nobody is waiting on an answer to: our own product emails, DMARC reports, booking notices. */
const SYSTEM_SUBJECT = /^\s*(your application:|saved:|three more like|\d+ new jobs?:|what the market sees|heard back about your application|two minutes to a job search|appointment (booked|rescheduled|cancell?ed)|\[preview\] report domain|report domain:)/i
const OWN_DOMAIN = /@launchyournextchapter\.com$/i

/** A reply worth answering: written by a person, not an automatic reply, a calendar notice, a newsletter or a "take me off". */
export function needsAnswer(r: { subject: string | null; body: string | null; outcome: string | null; email: string | null }): boolean {
  if (r.email && OWN_DOMAIN.test(r.email.trim())) return false
  if (SYSTEM_SUBJECT.test(r.subject ?? '') || isCalendarResponseSubject(r.subject) || isBulkSubject(r.subject)) return false
  if (/^Reply: (auto|no)/.test(r.outcome ?? '')) return false
  const c = classifyReply(r.subject, r.body)
  return c !== 'auto' && c !== 'no'
}

const snoozedAfter = (snoozedAt: Date | null, at: Date | null) => !!snoozedAt && (!at || snoozedAt >= at)

export async function loadToday(now = new Date()): Promise<{ items: TodayItem[]; checks: CheckLink[] }> {
  const endOfToday = new Date(now)
  endOfToday.setHours(23, 59, 59, 999)
  const replySince = new Date(now.getTime() - REPLY_WINDOW_DAYS * DAY)
  const personSel = {
    id: true, fullName: true, lastTouchedAt: true, priorityScore: true, priorityWhy: true,
    affiliations: { orderBy: [{ isPrimary: 'desc' as const }, { isCurrent: 'desc' as const }], take: 1, select: { org: { select: { name: true } } } },
  }

  const [replies, tasks, people, opps, needsReview, contact, possibleSignups, claims] = await Promise.all([
    // Their last email came after anything we sent them, within two months, and was not closed or snoozed here.
    prisma.$queryRaw<{ id: string; personId: string; occurredAt: Date; subject: string | null; body: string | null; outcome: string | null; email: string | null }[]>`
      SELECT a.id, a."personId", a."occurredAt", a.subject, a.body, a.outcome, p.email FROM (
        SELECT DISTINCT ON ("personId") id, "personId", "occurredAt", subject, left(body, 2000) AS body, outcome FROM "CrmActivity"
        WHERE type = 'EMAIL' AND direction = 'INBOUND' AND "personId" IS NOT NULL AND "occurredAt" > ${replySince}
        ORDER BY "personId", "occurredAt" DESC
      ) a
      JOIN "CrmPerson" p ON p.id = a."personId" AND p."deletedAt" IS NULL
      WHERE NOT EXISTS (SELECT 1 FROM "CrmActivity" b WHERE b."personId" = a."personId" AND b.type = 'EMAIL' AND b.direction = 'OUTBOUND' AND b."occurredAt" > a."occurredAt")
        AND NOT EXISTS (SELECT 1 FROM "CrmTodayDismissal" d WHERE d.key = 'reply:' || a.id AND (d.until IS NULL OR d.until > ${now}))
      ORDER BY a."occurredAt" DESC
      LIMIT 300`,
    prisma.crmTask.findMany({
      where: { status: 'OPEN', dueAt: { lte: endOfToday } },
      orderBy: { dueAt: 'asc' },
      take: 400,
      select: {
        id: true, title: true, dueAt: true, notes: true,
        person: { select: { ...personSel, deletedAt: true } },
        org: { select: { id: true, name: true, priorityScore: true } },
        opportunity: { select: { id: true, title: true, orgId: true, priorityScore: true, priorityWhy: true } },
      },
    }),
    prisma.crmPerson.findMany({
      where: { deletedAt: null, nextFollowUpAt: { lt: now } },
      orderBy: { nextFollowUpAt: 'asc' },
      take: 300,
      select: { ...personSel, nextFollowUpAt: true, nextFollowUpNote: true, queueSnoozedAt: true },
    }),
    prisma.crmOpportunity.findMany({
      where: { outcome: 'OPEN', OR: [{ committedFollowUpAt: { lt: now } }, { nextStepDueAt: { lt: now } }] },
      take: 200,
      select: {
        id: true, title: true, orgId: true, nextStep: true, nextStepDueAt: true, committedFollowUpAt: true, committedTo: true,
        priorityScore: true, priorityWhy: true,
        org: { select: { name: true } },
        primaryPerson: { select: { id: true, fullName: true, lastTouchedAt: true } },
        activities: { orderBy: { occurredAt: 'desc' }, take: 1, select: { occurredAt: true } },
      },
    }),
    prisma.crmActivity.count({ where: { needsReview: true } }),
    prisma.contactSubmission.count({ where: { handledAt: null } }),
    prisma.candidateIdentityMatch.count({ where: { source: 'CRM_INVITE', status: 'PENDING' } }),
    pendingClaims().then((c) => c.length).catch(() => 0),
  ])

  const answerable = replies.filter(needsAnswer)
  const replyPeople = answerable.length
    ? await prisma.crmPerson.findMany({ where: { id: { in: answerable.map((r) => r.personId) } }, select: personSel })
    : []
  const replyPerson = new Map(replyPeople.map((p) => [p.id, p]))

  const ageGroup = (at: Date, fresh: TodayGroup): TodayGroup => (now.getTime() - at.getTime() > OLD_DAYS * DAY ? 'old' : fresh)
  const rank = (score: number | null | undefined, why: string | null | undefined) => (score == null ? null : { score, why: why ?? null })
  const items: (TodayItem & { personId?: string })[] = []

  for (const r of answerable) {
    const p = replyPerson.get(r.personId)
    if (!p) continue
    items.push({
      key: `reply:${r.id}`, kind: 'reply', id: r.id, group: 'reply', personId: p.id,
      who: { name: p.fullName, href: personHref(p.id), org: p.affiliations[0]?.org.name ?? null },
      why: `Replied: ${r.subject?.trim() ? `“${r.subject.trim()}”` : '(no subject)'}`,
      at: r.occurredAt, lastTouch: p.lastTouchedAt, rank: rank(p.priorityScore, p.priorityWhy),
    })
  }

  for (const t of tasks) {
    const person = t.person && !t.person.deletedAt ? t.person : null
    const who = person
      ? { name: person.fullName, href: personHref(person.id), org: person.affiliations[0]?.org.name ?? t.org?.name ?? null }
      : t.org
        ? { name: t.org.name, href: orgHref(t.org.id), org: t.opportunity?.title ?? null }
        : t.opportunity?.orgId
          ? { name: t.opportunity.title, href: orgHref(t.opportunity.orgId), org: null }
          : { name: 'To-do', href: '/support/admin/crm/todos', org: null }
    items.push({
      key: `task:${t.id}`, kind: 'task', id: t.id, group: ageGroup(t.dueAt!, 'due'), personId: person?.id,
      who, why: `To-do: ${t.title}`, at: t.dueAt!, lastTouch: person?.lastTouchedAt ?? null,
      rank: person ? rank(person.priorityScore, person.priorityWhy) : rank(t.opportunity?.priorityScore ?? t.org?.priorityScore, t.opportunity?.priorityWhy),
    })
  }

  for (const p of people) {
    if (snoozedAfter(p.queueSnoozedAt, p.nextFollowUpAt)) continue
    items.push({
      key: `person:${p.id}`, kind: 'person', id: p.id, group: ageGroup(p.nextFollowUpAt!, 'follow'), personId: p.id,
      who: { name: p.fullName, href: personHref(p.id), org: p.affiliations[0]?.org.name ?? null },
      why: p.nextFollowUpNote?.trim() ? `Follow up: ${p.nextFollowUpNote.trim()}` : 'Follow up (no note)',
      at: p.nextFollowUpAt!, lastTouch: p.lastTouchedAt, rank: rank(p.priorityScore, p.priorityWhy),
    })
  }

  for (const o of opps) {
    const promised = o.committedFollowUpAt && o.committedFollowUpAt < now
    const at = [o.committedFollowUpAt, o.nextStepDueAt].filter((d): d is Date => !!d && d < now).sort((a, b) => a.getTime() - b.getTime())[0]
    const name = o.org?.name ?? o.primaryPerson?.fullName ?? o.title
    items.push({
      key: `opportunity:${o.id}`, kind: 'opportunity', id: o.id, group: ageGroup(at, 'follow'), personId: o.primaryPerson?.id,
      who: { name, href: o.orgId ? orgHref(o.orgId) : o.primaryPerson ? personHref(o.primaryPerson.id) : '/support/admin/crm/pipelines', org: o.title !== name ? o.title : null },
      why: promised ? `You promised${o.committedTo ? `: “${o.committedTo.trim()}”` : ' a follow-up'}` : `Next step was due${o.nextStep ? `: ${o.nextStep.trim()}` : ''}`,
      at, lastTouch: o.activities[0]?.occurredAt ?? o.primaryPerson?.lastTouchedAt ?? null,
      rank: rank(o.priorityScore, o.priorityWhy), next: promised ? o.nextStep : null,
    })
  }

  const counts = await emailCountsFor([...new Set(items.map((i) => i.personId).filter((x): x is string => !!x))])
  for (const i of items) if (i.personId) i.emails = counts.get(i.personId) ?? { newsletters: 0, lastNewsletter: null, personal: 0, lastPersonal: null }

  // Within a group, highest rank first; the stale group oldest first, since that is the order to close it in.
  const score = (i: TodayItem) => i.rank?.score ?? -1
  items.sort((a, b) => (a.group === 'old' && b.group === 'old' ? a.at.getTime() - b.at.getTime() : score(b) - score(a) || b.at.getTime() - a.at.getTime()))

  const checks: CheckLink[] = [
    { label: 'emails to confirm as outreach', count: needsReview, href: '/support/admin/crm/needs-review' },
    { label: 'contact form messages', count: contact, href: '/support/admin/crm/contact-messages' },
    { label: 'sign-ups that may be people you invited', count: possibleSignups, href: '/support/admin/crm/needs-completion' },
    { label: 'page claims to approve', count: claims, href: '/support/admin/organizations/claims' },
  ]
  return { items: items.map(({ personId: _p, ...i }) => i), checks }
}
