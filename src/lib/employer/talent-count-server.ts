import 'server-only'
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { listEmployerDossiers } from '@/lib/higher-ed/views'
import { visibleMemberSqlFor } from '@/lib/plans/visible-members'
import type { WorkspaceContext } from '@/lib/higher-ed/access'
import { inferFunctionFromTitle } from '@/lib/jobs/infer-job-function'
import { moveIntentsByMember } from '@/lib/workforce/relocation-network-server'
import { isCommittedMover } from '@/lib/workforce/relocation-network'
import { employerJobs } from './applicant-tracker-server'
import { matchingIds, type TalentCounts } from './talent-count'

// The counts a Free member employer sees in place of the people who share with hiring companies (talent-count.ts). The people are
// the same rows the Hiring list shows (listEmployerDossiers, the consent view); "moving" is the same yes-to-moving answer the list
// puts first (isCommittedMover). No names leave this file.
//
// Data use, per Hiring tab view on Free: the shared ids (~50 B each, a few hundred), their fields (~40 B), the company's own jobs
// (at most 200 narrow rows) and the move answers of the matching ids (~40 B). Tens of views a day: well under 0.01 GB a day.

const CAP = 5000

async function fieldsOf(institutionId: string, memberIds: string[]) {
  const rows = await prisma.institutionMember.findMany({
    where: { institutionId, id: { in: memberIds.slice(0, CAP) } },
    take: CAP,
    select: { id: true, candidate: { select: { targetFunction: true, primaryFunction: true } } },
  })
  return rows.map((r) => ({ memberId: r.id, field: r.candidate?.targetFunction || r.candidate?.primaryFunction || null }))
}

async function movingAmong(institutionId: string, ids: string[]): Promise<number> {
  const intents = await moveIntentsByMember(institutionId, ids).catch(() => new Map())
  return ids.filter((id) => isCommittedMover(intents.get(id))).length
}

/** For one member employer: people who share and match its open jobs, and how many of them plan to move here. */
export async function employerTalentCounts(ctx: WorkspaceContext, employerProfileId: string | null): Promise<TalentCounts> {
  const rows = await listEmployerDossiers(ctx)
  const jobs = employerProfileId ? (await employerJobs(ctx.institution.id, employerProfileId)).filter((j) => j.status !== 'rejected') : []
  const jobFields = [...new Set(jobs.map((j) => inferFunctionFromTitle(j.title)).filter((x): x is string => !!x))]
  const people = rows.length ? await fieldsOf(ctx.institution.id, rows.map((r) => r.memberId)) : []
  const ids = matchingIds(people, jobFields)
  return { matching: ids.length, moving: ids.length ? await movingAmong(ctx.institution.id, ids) : 0, hasJobs: jobFields.length > 0 }
}

/** For the organization's monthly note: everyone who shares with hiring companies, and how many plan to move here. */
export async function orgSharedCounts(institutionId: string): Promise<TalentCounts> {
  try {
    const rows = await prisma.$queryRaw<{ memberId: string }[]>(Prisma.sql`
      SELECT d."memberId" FROM private.v_employer_dossiers d
      WHERE d."institutionId" = ${institutionId} ${await visibleMemberSqlFor(institutionId, Prisma.sql`d."memberId"`)}
      LIMIT ${CAP}`)
    const ids = rows.map((r) => r.memberId)
    return { matching: ids.length, moving: ids.length ? await movingAmong(institutionId, ids) : 0, hasJobs: false }
  } catch {
    return { matching: 0, moving: 0, hasJobs: false }
  }
}
