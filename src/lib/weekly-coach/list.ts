import 'server-only'
import { cache } from 'react'
import { prisma } from '@/lib/prisma'
import { getNeedsFollowUpList } from '@/lib/network/needs-follow-up'
import { getPlatformActivity } from '@/lib/platforms/candidate-view'
import { composeList, type CoachList } from './list-compose'

const DAY = 86_400_000

/** Events ahead for a member whose calendar is still connected. */
export const loadUpcoming = cache(async function loadUpcoming(candidateId: string) {
  return prisma.upcomingCalendarEvent.findMany({
    where: { candidateId, startTime: { gte: new Date() }, connection: { disconnectedAt: null }, OR: [{ answer: null }, { answer: { not: 'no' } }] },
    orderBy: { startTime: 'asc' },
    take: 20,
    select: { id: true, title: true, startTime: true, startLocal: true, eventType: true, confidence: true, companyName: true, counterpartName: true, answer: true },
  })
})

export const loadPlatformFacts = cache(async (candidateId: string) =>
  (await getPlatformActivity(candidateId))
    .filter((r) => !r.dismissed)
    .map((r) => ({ key: r.platformKey, kind: r.kind, name: r.name, stage: r.stage as string, courseTitle: r.courseTitle, quiet: r.healthLabel === 'Gone quiet' || r.healthLabel === 'Not accepted' })))

export async function loadCoachList(candidateId: string): Promise<CoachList> {
  const now = new Date()
  const [upcoming, followUps, waiting, platforms, weeks] = await Promise.all([
    loadUpcoming(candidateId),
    getNeedsFollowUpList(candidateId),
    prisma.jobPosting.findMany({
      where: { candidateId, appliedAt: { gte: new Date(now.getTime() - 21 * DAY) }, companyName: { not: null }, interviewLandedAt: null, declinedAt: null, offerReceivedAt: null },
      orderBy: { appliedAt: 'desc' },
      take: 30,
      select: { id: true, title: true, companyName: true, appliedAt: true },
    }),
    loadPlatformFacts(candidateId),
    // What they ticked off in the last three weeks stays off the list.
    prisma.coachWeek.findMany({ where: { candidateId, weekStart: { gte: new Date(now.getTime() - 21 * DAY) } }, select: { doneKeys: true }, take: 4 }),
  ])
  return composeList({ now, upcoming, followUps, waiting: waiting.map((w) => ({ ...w, appliedAt: w.appliedAt! })), platforms, done: new Set(weeks.flatMap((w) => w.doneKeys)) })
}
