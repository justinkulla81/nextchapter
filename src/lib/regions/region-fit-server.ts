import 'server-only'
import { prisma } from '@/lib/prisma'
import { createClient } from '@/lib/supabase/server'
import { boardListingFitBucketScorer, FIT_CANDIDATE_SELECT } from '@/lib/jobs/job-fit-bucket'
import { sortByFit, type BoardFit, type RegionJob } from './region-board'

// "Best fit for me" on the region board: the signed-in member's fit score (job-fit-bucket.ts, the same score the member board uses)
// over the region's snapshot, with no AI call and no read of the jobs: one read of the member's profile, then the scoring in memory.

type FitPosting = Parameters<ReturnType<typeof boardListingFitBucketScorer>>[0]

// The scorer keeps each posting's own side per posting object, so each snapshot row gets one posting object for as long as the
// snapshot lives (a new snapshot is a new array, and its map goes with the old one).
const postings = new WeakMap<RegionJob[], Map<string, FitPosting>>()

function postingFor(snapshot: RegionJob[], j: RegionJob): FitPosting {
  let byId = postings.get(snapshot)
  if (!byId) postings.set(snapshot, (byId = new Map()))
  let p = byId.get(j.id)
  if (!p) {
    p = {
      title: j.title,
      location: j.fit?.loc ?? `${j.city}, ${j.state}`,
      salaryMin: j.payLow ?? null,
      salaryMax: j.payTop ?? null,
      targetFunction: j.fit?.tf ?? null,
      targetLevel: j.fit?.tl ?? null,
      targetRemotePolicy: j.fit?.trp ?? (j.work === 'remote' ? 'remote' : null),
      targetLocation: j.fit?.tloc ?? null,
      level: j.fit?.lv ?? null,
    }
    byId.set(j.id, p)
  }
  return p
}

/** The signed-in member's fit profile, or null for a visitor who is not signed in (or has no profile yet). */
export async function signedInFitProfile() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user || user.is_anonymous) return null
  return prisma.candidateProfile.findUnique({ where: { userId: user.id }, select: { id: true, ...FIT_CANDIDATE_SELECT } })
}

/** The filtered jobs strongest fit first for this member. */
export function rankForMember(
  snapshot: RegionJob[],
  jobs: RegionJob[],
  profile: NonNullable<Awaited<ReturnType<typeof signedInFitProfile>>>,
): { job: RegionJob; fit: BoardFit }[] {
  const score = boardListingFitBucketScorer(profile)
  return sortByFit(jobs, (j) => score(postingFor(snapshot, j)))
}
