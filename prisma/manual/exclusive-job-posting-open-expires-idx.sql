-- expire-job-postings cron: find open postings past expiresAt without scanning the ~2M-row table.
-- Applied to production 2026-12-17. Prisma cannot express a partial index, so it is not in schema.prisma.
CREATE INDEX CONCURRENTLY IF NOT EXISTS "ExclusiveJobPosting_open_expiresAt_idx"
  ON public."ExclusiveJobPosting" ("expiresAt")
  WHERE "archivedAt" IS NULL AND "expiresAt" IS NOT NULL;
