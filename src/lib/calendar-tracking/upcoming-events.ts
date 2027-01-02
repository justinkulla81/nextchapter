import 'server-only'
import { prisma } from '@/lib/prisma'
import { orgNamesMatch } from '@/lib/text/org-name-match'
import { inferOrgFromEmailDomain } from '@/lib/text/email-domain'

// Interviews and networking calls still ahead, at most two weeks out. The rest of a member's future calendar is read and dropped: only
// an event that looks like an interview or a networking call, or names a company they applied to, is kept.

export const UPCOMING_DAYS = 14

export interface UpcomingCandidate {
  externalEventId: string
  title: string
  startTime: Date
  startLocal: string
  eventType: 'INTERVIEW' | 'NETWORKING_CALL' | 'LEARNING' | 'NOT_JOB_SEARCH' | 'NEEDS_REVIEW'
  confidence: 'high' | 'low'
  counterpartName: string | null
  counterpartEmail: string | null
}

/** The applied-to company an event names, in its title or by the other person's email domain. Short names are left out: they match by chance. */
export function namedCompany(e: Pick<UpcomingCandidate, 'title' | 'counterpartEmail'>, applied: string[]): string | null {
  const title = ` ${e.title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ')} `
  const orgName = e.counterpartEmail ? inferOrgFromEmailDomain(e.counterpartEmail).inferredCompany : null
  return (
    applied.find((c) => {
      const name = c.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
      return (name.length >= 4 && title.includes(` ${name} `)) || (!!orgName && orgNamesMatch(orgName, c))
    }) ?? null
  )
}

/** Which future events are worth keeping. */
export function keepUpcoming(events: UpcomingCandidate[], applied: string[]): (UpcomingCandidate & { companyName: string | null })[] {
  return events
    .map((e) => ({ ...e, companyName: e.eventType === 'NOT_JOB_SEARCH' || e.eventType === 'LEARNING' ? null : namedCompany(e, applied) }))
    .filter((e) => e.eventType === 'INTERVIEW' || (e.eventType === 'NETWORKING_CALL' && e.confidence === 'high') || !!e.companyName)
}

/** Rewrites one member's upcoming events from the calendar as it stands now: moved events move, cancelled and past ones go, answers stay. */
export async function saveUpcoming(connection: { id: string; candidateId: string }, events: UpcomingCandidate[]): Promise<void> {
  const applied = events.length
    ? await prisma.jobPosting.findMany({
        where: { candidateId: connection.candidateId, appliedAt: { gte: new Date(Date.now() - 120 * 86_400_000) }, companyName: { not: null }, declinedAt: null },
        select: { companyName: true },
        take: 300,
      })
    : []
  const keep = keepUpcoming(events, [...new Set(applied.map((a) => a.companyName!))]).slice(0, 30)
  await prisma.$transaction([
    prisma.upcomingCalendarEvent.deleteMany({ where: { connectionId: connection.id, externalEventId: { notIn: keep.map((e) => e.externalEventId) } } }),
    ...keep.map((e) =>
      prisma.upcomingCalendarEvent.upsert({
        where: { connectionId_externalEventId: { connectionId: connection.id, externalEventId: e.externalEventId } },
        create: { ...e, candidateId: connection.candidateId, connectionId: connection.id },
        update: { title: e.title, startTime: e.startTime, startLocal: e.startLocal, eventType: e.eventType, confidence: e.confidence, companyName: e.companyName, counterpartName: e.counterpartName, counterpartEmail: e.counterpartEmail },
      }),
    ),
  ])
}
