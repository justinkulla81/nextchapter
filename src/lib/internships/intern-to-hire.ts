import 'server-only'
import { prisma } from '@/lib/prisma'
import { liveBoardWhere } from '@/lib/jobs/board-shortlist'

// Intern-to-hire (docs/internship-journey.md): when an internship ends, the entry-level roles open at the same employer, then
// in the intern's state. Reads at most 2 x TAKE narrow rows (~250 B each, ~3 KB a call) from the mid-career board's live rows
// (liveBoardWhere, so no internship comes back), on demand only: no cron, no page render reads it.

const TAKE = 5
const ENTRY_LEVELS = ['ENTRY_IC', 'EARLY_IC']

export interface HireRole { id: string; title: string; companyName: string; location: string | null; sameEmployer: boolean }

export async function internToHireRoles(input: { employer: string; state: string | null }): Promise<HireRole[]> {
  const select = { id: true, title: true, companyName: true, location: true } as const
  const [same, region] = await Promise.all([
    prisma.exclusiveJobPosting.findMany({
      where: liveBoardWhere({ level: { in: ENTRY_LEVELS }, companyName: { equals: input.employer.trim(), mode: 'insensitive' } }),
      orderBy: { createdAt: 'desc' },
      take: TAKE,
      select,
    }),
    input.state
      ? prisma.exclusiveJobPosting.findMany({
          where: liveBoardWhere({ level: { in: ENTRY_LEVELS }, locationState: input.state, NOT: { companyName: { equals: input.employer.trim(), mode: 'insensitive' } } }),
          orderBy: { createdAt: 'desc' },
          take: TAKE,
          select,
        })
      : Promise.resolve([]),
  ])
  return [...same.map((r) => ({ ...r, sameEmployer: true })), ...region.map((r) => ({ ...r, sameEmployer: false }))]
}
