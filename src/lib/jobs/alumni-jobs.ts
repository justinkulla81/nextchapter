import 'server-only'
import { isInternshipJob } from '@/lib/jobs/work-type'
import { prisma } from '@/lib/prisma'
import { featuredFirst } from '@/lib/workforce/featured-jobs'
import { isMover, openToRelocatorIds, tagsForPostings } from '@/lib/workforce/relocation-network-server'
import { primaryTag, relocatorsFirst, tagLabel, type JobTagRow } from '@/lib/workforce/relocation-network'

// Jobs an employer posted for one college's alumni only (ExclusiveJobPosting.institutionScopeId).
// Visible to a member only through a claimed InstitutionMember row of that institution,
// and kept out of every open-board query (see institutionScopeId: null in liveBoardWhere
// and the other board readers).
export async function listAlumniJobs(candidateId: string) {
  const memberships = await prisma.institutionMember.findMany({
    where: { candidateId, status: { in: ['CLAIMED', 'ACTIVE'] } },
    select: { institutionId: true, institution: { select: { name: true, programBrandName: true } } },
  })
  if (memberships.length === 0) return []
  const names = new Map(memberships.map((m) => [m.institutionId, m.institution.programBrandName ?? m.institution.name]))

  const now = new Date()
  const live = { status: 'approved', archivedAt: null, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] }
  const select = { id: true, title: true, companyName: true, location: true, url: true, institutionScopeId: true, postedThroughInstitutionId: true, createdAt: true, employmentType: true } as const
  // Jobs the organization featured (at most 10 each): the open-board job or its own group listing.
  const featuredRows = await prisma.featuredJob.findMany({ where: { institutionId: { in: [...names.keys()] } }, orderBy: { createdAt: 'desc' }, take: 50, select: { institutionId: true, postingId: true, note: true, createdAt: true } }).catch(() => [])
  const [scoped, featuredPostings] = await Promise.all([
    // The group's own listings and the ones its organization sent to the public board (src/lib/workforce/public-org-jobs.ts).
    prisma.exclusiveJobPosting.findMany({ where: { AND: [{ OR: [{ institutionScopeId: { in: [...names.keys()] } }, { postedThroughInstitutionId: { in: [...names.keys()] } }] }, live] }, orderBy: { createdAt: 'desc' }, take: 100, select }),
    featuredRows.length ? prisma.exclusiveJobPosting.findMany({ where: { id: { in: featuredRows.map((f) => f.postingId) }, ...live }, select }) : Promise.resolve([]),
  ])
  const feat = new Map<string, (typeof featuredRows)[number]>()
  for (const f of featuredRows) if (!feat.has(f.postingId)) feat.set(f.postingId, f)
  const byId = new Map([...scoped, ...featuredPostings].map((p) => [p.id, p]))
  const rows = [...byId.values()].map((p) => {
    const f = feat.get(p.id)
    return { ...p, institutionName: names.get(p.institutionScopeId ?? p.postedThroughInstitutionId ?? f?.institutionId ?? '') ?? '', featuredAt: f?.createdAt ?? null, featuredBy: f ? (names.get(f.institutionId) ?? null) : null, featuredNote: f?.note ?? null }
  })
  // Internships are shown only in the college's Higher Ed portal, never on the member dashboard.
  const listed = featuredFirst(rows.filter((p) => !isInternshipJob(p)))
  // A member planning or considering a move sees jobs open to relocators first (relocation-network.ts), with the tag's words.
  const [tags, open, mover] = await Promise.all([
    tagsForPostings(listed.map((j) => j.id)).catch(() => new Map<string, JobTagRow[]>()),
    openToRelocatorIds().catch(() => [] as string[]),
    isMover(candidateId).catch(() => false),
  ])
  const openIds = new Set([...listed.filter((j) => tags.has(j.id)).map((j) => j.id), ...open.filter((id) => byId.has(id))])
  return relocatorsFirst(
    listed.map((j) => {
      const t = primaryTag(tags.get(j.id) ?? [])
      return { ...j, relocation: t ? tagLabel(t) : openIds.has(j.id) ? 'Employer considers relocating candidates' : null }
    }),
    openIds,
    mover,
  )
}
