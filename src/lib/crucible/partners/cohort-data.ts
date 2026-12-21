import 'server-only'
import { prisma } from '@/lib/prisma'
import { groupPeople, summarizeCohort, type CohortPerson, type CohortSessionRow, type CohortSummary } from './cohort-report'

// The most attempts one organization's dashboard reads. A narrow row is ~600 B, so the bound is ~3 MB a view at worst.
export const COHORT_SESSION_LIMIT = 5000

export interface NenCohortListItem {
  id: string
  name: string
  code: string
  createdAt: Date
  archivedAt: Date | null
}

export interface NenPartnerData {
  cohorts: NenCohortListItem[]
  people: CohortPerson[]
  summary: CohortSummary
  // True when the bound cut the read short.
  truncated: boolean
}

export async function listNenCohorts(institutionId: string): Promise<NenCohortListItem[]> {
  return prisma.crucibleCohort.findMany({
    where: { institutionId },
    select: { id: true, name: true, code: true, createdAt: true, archivedAt: true },
    orderBy: { createdAt: 'desc' },
    take: 200,
  })
}

// An organization's groups and their participants' results. cohortId narrows to one group (it must be the organization's own).
export async function loadNenPartnerData(institutionId: string, cohortId?: string | null): Promise<NenPartnerData> {
  const cohorts = await listNenCohorts(institutionId)
  const ids = cohortId ? cohorts.filter((c) => c.id === cohortId).map((c) => c.id) : cohorts.map((c) => c.id)
  if (!ids.length) return { cohorts, people: [], summary: summarizeCohort([]), truncated: false }
  const rows = await prisma.crucibleSession.findMany({
    where: { cohortId: { in: ids } },
    select: {
      id: true,
      cohortId: true,
      retryOfId: true,
      email: true,
      leaderboardDisplayName: true,
      startedAt: true,
      completedAt: true,
      score: true,
      variant: true,
      qaTier: true,
      qaScenarioId: true,
      selectedOptionIds: true,
      verdict: true,
      qaReason: true,
      promptScore: true,
      promptTier: true,
      datasetScore: true,
      datasetTier: true,
      resultsScore: true,
      fluencyScore: true,
      aiTools: true,
      aiChatCount: true,
      clarityScores: true,
      lessonCompletedAt: true,
      employedReportedAt: true,
      hiringOutcomes: { select: { status: true } },
    },
    orderBy: { startedAt: 'desc' },
    take: COHORT_SESSION_LIMIT,
  })
  const mapped: CohortSessionRow[] = rows.map(({ hiringOutcomes, ...r }) => ({ ...r, outcomes: hiringOutcomes.map((o) => o.status) }))
  const people = groupPeople(mapped).sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime())
  return { cohorts, people, summary: summarizeCohort(people), truncated: rows.length >= COHORT_SESSION_LIMIT }
}

// A participant's invite code, checked: the group exists and is open.
export async function findOpenCohort(code: string | null | undefined) {
  const c = (code ?? '').trim().toUpperCase()
  if (!/^[A-Z0-9]{6,12}$/.test(c)) return null
  const cohort = await prisma.crucibleCohort.findUnique({
    where: { code: c },
    select: { id: true, name: true, archivedAt: true, institution: { select: { name: true, programBrandName: true } } },
  })
  if (!cohort || cohort.archivedAt) return null
  return { id: cohort.id, name: cohort.name, orgName: cohort.institution.programBrandName ?? cohort.institution.name }
}
