import 'server-only'
import { prisma } from '@/lib/prisma'
import { memoTtl } from '@/lib/db/heavy'
import { aggregateRelocation, relocationForOrg, relocationIntentOf, type Household, type Intent, type RelocationAggregate, type RelocationIntent, type Timing } from './relocation-intent'

// What a region's organization sees of the "Moving to <region>?" answers. Not wired into a portal page yet: the org portal reads
// these two functions.
//
// Data use: the aggregate is one grouped query returning at most 3 x 5 x 4 = 60 tiny rows (the profile scan stays in the database),
// held ten minutes per instance. The per-person list reads the organization's members (bounded by `take`) and three JSON fields each.

/** Counts for one region, each withheld below MIN_CELL (aggregateRelocation). */
export const loadRelocationAggregate = memoTtl(10 * 60_000, (region: string) => region, async (region: string): Promise<RelocationAggregate> => {
  const rows = await prisma.$queryRaw<{ intent: string; timing: string | null; household: string | null; n: number }[]>`
    SELECT "journeyDetails"->'relocationIntent'->>'intent' AS intent,
           "journeyDetails"->'relocationIntent'->>'timing' AS timing,
           "journeyDetails"->'relocationIntent'->>'household' AS household,
           count(*)::int AS n
    FROM "CandidateProfile"
    WHERE "journeyDetails"->'relocationIntent'->>'region' = ${region}
    GROUP BY 1, 2, 3`
  const expanded = rows.flatMap((r) => {
    const one = relocationIntentOf({ relocationIntent: { region, intent: r.intent, timing: r.timing, household: r.household } })
    return one ? Array.from({ length: r.n }, () => ({ intent: one.intent as Intent, timing: one.timing as Timing | null, household: one.household as Household | null })) : []
  })
  return aggregateRelocation(expanded)
})

/**
 * The members of one organization (Institution) who answered for this region and turned on SHARE_NEEDS for it, with their answer.
 * Everyone else is left out, not listed as "not shared": the organization sees their answers only in the counts.
 */
export async function loadConsentedRelocation(institutionId: string, region: string, take = 300): Promise<{ memberId: string; name: string; answer: RelocationIntent }[]> {
  const members = await prisma.institutionMember.findMany({
    where: { institutionId, candidateId: { not: null }, candidate: { journeyDetails: { path: ['relocationIntent', 'region'], equals: region } } },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      email: true,
      consents: { where: { scope: 'SHARE_NEEDS' }, orderBy: { changedAt: 'desc' }, take: 1, select: { granted: true } },
      candidate: { select: { journeyDetails: true } },
    },
    take,
  })
  return members.flatMap((m) => {
    const answer = relocationForOrg(relocationIntentOf(m.candidate?.journeyDetails), m.consents[0]?.granted ?? false)
    return answer ? [{ memberId: m.id, name: [m.firstName, m.lastName].filter(Boolean).join(' ') || m.email, answer }] : []
  })
}
