import 'server-only'
import type { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { memoTtl } from '@/lib/db/heavy'
import { INTERNSHIP_EMPLOYMENT_TYPES } from './exclude'
import { internshipField, internshipTerm, INTERNSHIP_FIELDS, INTERNSHIP_TERMS, type InternshipField, type InternshipTerm } from './fields'
import { mergeBoardRows, type StudentInternship } from './board-rows'

// The student internship board (/jobs/internships, docs/internship-journey.md). Two sources, one list:
// - InternshipPosting: the ncrawl internship stream (field, term and deadline already read), rows open to every college
//   (institutionId null; a college's own listings stay in its portal).
// - ExclusiveJobPosting rows with employmentType 'internship': professional internships the national and regional imports
//   keep (src/lib/internships/professional.ts). Read here with a narrow select; never on the mid-career board.
// Internships are not public job pages (PUBLIC_JOB_STATIC_SQL and its partial index leave them out, PR #2069), so each row
// links to the employer's own posting.
//
// Data: one render reads at most BOARD_TAKE + EJP_TAKE narrow rows (~300 B each, ~80 KB), held per filter set for
// 10 minutes per instance (memoTtl) and cached at the CDN for 6 hours (next.config.ts). No count(*) and no groupBy.

export const BOARD_TAKE = 80
const EJP_TAKE = 200

export interface StudentBoardFilters {
  field?: InternshipField
  term?: InternshipTerm
  state?: string
  paid?: boolean
}

export function parseStudentBoardFilters(sp: Record<string, string | string[] | undefined>): StudentBoardFilters {
  const one = (k: string) => {
    const v = sp[k]
    return (Array.isArray(v) ? v[0] : v)?.trim() || undefined
  }
  const field = one('field')
  const term = one('term')
  const state = one('state')?.toUpperCase()
  return {
    field: field && (INTERNSHIP_FIELDS as readonly string[]).includes(field) ? (field as InternshipField) : undefined,
    term: term && (INTERNSHIP_TERMS as readonly string[]).includes(term) ? (term as InternshipTerm) : undefined,
    state: state && /^[A-Z]{2}$/.test(state) ? state : undefined,
    paid: one('paid') === '1' ? true : undefined,
  }
}

const hasFilters = (f: StudentBoardFilters) => !!(f.field || f.term || f.state || f.paid)
export { hasFilters as studentBoardHasFilters }

async function load(f: StudentBoardFilters): Promise<StudentInternship[]> {
  const now = new Date()
  const listWhere: Prisma.InternshipPostingWhereInput = {
    archivedAt: null,
    institutionId: null,
    AND: [
      { OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
      { OR: [{ deadline: null }, { deadline: { gte: now } }] },
    ],
    ...(f.field ? { field: f.field } : {}),
    ...(f.term ? { term: f.term } : {}),
    ...(f.state ? { locationState: f.state } : {}),
    ...(f.paid ? { salaryMin: { not: null } } : {}),
  }
  const boardWhere: Prisma.ExclusiveJobPostingWhereInput = {
    employmentType: { in: [...INTERNSHIP_EMPLOYMENT_TYPES] },
    status: 'approved',
    archivedAt: null,
    institutionScopeId: null,
    orgScopeId: null,
    distribution: { not: 'EXCLUDED' },
    disclosure: 'OPEN',
    AND: [{ OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] }],
    ...(f.state ? { locationState: f.state } : {}),
    ...(f.paid ? { salaryMin: { not: null } } : {}),
  }
  const [list, board] = await Promise.all([
    prisma.internshipPosting.findMany({
      where: listWhere,
      orderBy: [{ deadline: { sort: 'asc', nulls: 'last' } }, { postedAt: { sort: 'desc', nulls: 'last' } }],
      take: BOARD_TAKE,
      select: {
        id: true, title: true, companyName: true, location: true, remote: true, field: true, term: true, termYear: true, deadline: true,
        url: true, salaryMin: true, salaryMax: true, payPeriod: true, postedAt: true, sourceName: true,
      },
    }),
    prisma.exclusiveJobPosting.findMany({
      where: boardWhere,
      orderBy: { createdAt: 'desc' },
      take: EJP_TAKE,
      select: { id: true, title: true, companyName: true, location: true, url: true, salaryMin: true, salaryMax: true, payPeriod: true, postedAt: true, sourceName: true },
    }),
  ])
  const boardRows = board.map((j) => {
    const t = internshipTerm(j.title)
    return {
      ...j, remote: /\bremote\b/i.test(j.location ?? ''), field: internshipField(j.title), term: t.term, termYear: t.year, deadline: null,
    }
  })
  return mergeBoardRows(list, boardRows, f, BOARD_TAKE)
}

const keyOf = (f: StudentBoardFilters) => JSON.stringify([f.field ?? '', f.term ?? '', f.state ?? '', f.paid ? 1 : 0])

/** The board for one filter set, held 10 minutes per server instance. */
export const studentInternshipBoard = memoTtl(10 * 60_000, keyOf, load)
