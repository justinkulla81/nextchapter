-- The organization a job was posted through (src/lib/workforce/public-org-jobs.ts): its staff's own jobs and its member employers'
-- jobs, group-only or sent to the public board. Additive; safe to re-run. Adding a nullable column with no default is a catalog-only
-- change (no table rewrite). The index is partial (only rows that have it, a few hundred), so it is built in well under a second;
-- CONCURRENTLY keeps writes to ExclusiveJobPosting going meanwhile. Run the two statements separately (CONCURRENTLY cannot run in a
-- transaction).
ALTER TABLE "ExclusiveJobPosting" ADD COLUMN IF NOT EXISTS "postedThroughInstitutionId" TEXT;

CREATE INDEX CONCURRENTLY IF NOT EXISTS "ExclusiveJobPosting_postedThroughInstitutionId_idx"
  ON "ExclusiveJobPosting" ("postedThroughInstitutionId") WHERE "postedThroughInstitutionId" IS NOT NULL;
