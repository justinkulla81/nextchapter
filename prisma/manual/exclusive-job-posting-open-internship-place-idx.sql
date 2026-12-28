-- Open internships by place, for the One Louisville demo snapshot (src/lib/demo/louisville-talent-data.ts, buildSnapshot). The public-job
-- indexes leave internships out, so this read averaged 103 s and hit its 120 s limit, failing board-figures-roles (2026-12-22 to 12-28).
-- The WHERE must stay identical to OPEN_INTERNSHIP_SQL there, or the planner will not use it.
-- Applied to production 2026-12-28. Prisma cannot express a partial index, so it is not in schema.prisma.
CREATE INDEX CONCURRENTLY IF NOT EXISTS "ExclusiveJobPosting_open_internship_place_idx"
  ON public."ExclusiveJobPosting" ("locationState", lower("locationCity"), "createdAt" DESC)
  WHERE status = 'approved' AND "archivedAt" IS NULL
    AND ("employmentType" IN ('internship', 'co_op', 'coop') OR title ~* '\m(intern|interns|internships?|co-?op|student trainee)\M');
