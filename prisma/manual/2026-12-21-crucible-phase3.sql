-- NEN phase 3: partner cohorts and self-reported employment. Additive only.
CREATE TABLE IF NOT EXISTS "CrucibleCohort" (
  "id" TEXT NOT NULL,
  "institutionId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "code" TEXT NOT NULL,
  "createdBy" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "archivedAt" TIMESTAMP(3),
  CONSTRAINT "CrucibleCohort_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "CrucibleCohort_institutionId_fkey" FOREIGN KEY ("institutionId") REFERENCES "Institution"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "CrucibleCohort_code_key" ON "CrucibleCohort"("code");
CREATE INDEX IF NOT EXISTS "CrucibleCohort_institutionId_idx" ON "CrucibleCohort"("institutionId");

ALTER TABLE "CrucibleSession" ADD COLUMN IF NOT EXISTS "cohortId" TEXT;
ALTER TABLE "CrucibleSession" ADD COLUMN IF NOT EXISTS "employedReportedAt" TIMESTAMP(3);
DO $$ BEGIN
  ALTER TABLE "CrucibleSession" ADD CONSTRAINT "CrucibleSession_cohortId_fkey" FOREIGN KEY ("cohortId") REFERENCES "CrucibleCohort"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
CREATE INDEX IF NOT EXISTS "CrucibleSession_cohortId_idx" ON "CrucibleSession"("cohortId");
