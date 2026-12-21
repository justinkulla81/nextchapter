import type { Prisma } from '@prisma/client'

// Owner decision (2026-12-21, replacing "internships only appear in Higher Ed
// portals"): internships are a journey of the core product (docs/internship-journey.md).
// They are stored two ways: the ncrawl internship stream's own table
// (InternshipPosting, ./data.ts) and, since the national import keeps professional
// internships (./professional.ts), ExclusiveJobPosting rows with employmentType
// 'internship'. They show on the student internship board (./board.ts,
// /jobs/internships), in the Higher Ed portals and on org boards that opt in.
// Every mid-career read of ExclusiveJobPosting (the member board, alumni jobs,
// job-search emails, public job pages, counts) keeps them out: by type here, and by
// title in memory (isInternshipJob, work-type.ts).

/** ExclusiveJobPosting.employmentType values that mean an internship. */
export const INTERNSHIP_EMPLOYMENT_TYPES = ['internship', 'co_op', 'coop'] as const

/** Rows not typed as an internship (a NULL type is kept — NOT IN alone would drop it). */
export function notInternshipWhere(): Prisma.ExclusiveJobPostingWhereInput {
  return { OR: [{ employmentType: null }, { employmentType: { notIn: [...INTERNSHIP_EMPLOYMENT_TYPES] } }] }
}
