-- Region coverage meter (2026-12-21): the regional employer feed records, per board, the jobs the employer's own site lists in the
-- region and our open rows from that site located there (src/lib/jobs/region-coverage.ts). Additive; national rows keep these null.
ALTER TABLE "EmployerCoverage" ADD COLUMN IF NOT EXISTS "region" TEXT;
ALTER TABLE "EmployerCoverage" ADD COLUMN IF NOT EXISTS "regionSiteJobs" INTEGER;
ALTER TABLE "EmployerCoverage" ADD COLUMN IF NOT EXISTS "regionHeld" INTEGER;
CREATE INDEX IF NOT EXISTS "EmployerCoverage_region_idx" ON "EmployerCoverage" ("region");
