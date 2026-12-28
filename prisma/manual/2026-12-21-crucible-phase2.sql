-- NEN phase 2: what employers get. Additive only.
ALTER TABLE "CrucibleSession" ADD COLUMN IF NOT EXISTS "workShareConsentAt" TIMESTAMP(3);
ALTER TABLE "CrucibleSession" ADD COLUMN IF NOT EXISTS "locationCity" TEXT;
ALTER TABLE "CrucibleSession" ADD COLUMN IF NOT EXISTS "locationState" TEXT;
ALTER TABLE "CrucibleSession" ADD COLUMN IF NOT EXISTS "gradYear" INTEGER;
ALTER TABLE "CrucibleSession" ADD COLUMN IF NOT EXISTS "availability" TEXT;

ALTER TABLE "CrucibleContest" ADD COLUMN IF NOT EXISTS "brief" JSONB;
ALTER TABLE "CrucibleContest" ADD COLUMN IF NOT EXISTS "briefApprovedAt" TIMESTAMP(3);
ALTER TABLE "CrucibleContest" ADD COLUMN IF NOT EXISTS "briefDraftCount" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "CrucibleContestEntry" ADD COLUMN IF NOT EXISTS "aiScore" INTEGER;
ALTER TABLE "CrucibleContestEntry" ADD COLUMN IF NOT EXISTS "aiGrade" JSONB;
ALTER TABLE "CrucibleContestEntry" ADD COLUMN IF NOT EXISTS "gradedAt" TIMESTAMP(3);
ALTER TABLE "CrucibleContestEntry" ADD COLUMN IF NOT EXISTS "gradeCount" INTEGER NOT NULL DEFAULT 0;

DO $$ BEGIN
  CREATE TYPE "CrucibleHiringOutcomeStatus" AS ENUM ('INTERVIEWED', 'HIRED', 'PERFORMING');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS "CrucibleHiringOutcome" (
  "id" TEXT NOT NULL,
  "employerId" TEXT NOT NULL,
  "sessionId" TEXT NOT NULL,
  "status" "CrucibleHiringOutcomeStatus" NOT NULL,
  "contestId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "CrucibleHiringOutcome_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "CrucibleHiringOutcome_employerId_fkey" FOREIGN KEY ("employerId") REFERENCES "CrucibleEmployerProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "CrucibleHiringOutcome_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "CrucibleSession"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "CrucibleHiringOutcome_employerId_sessionId_key" ON "CrucibleHiringOutcome"("employerId", "sessionId");
CREATE INDEX IF NOT EXISTS "CrucibleHiringOutcome_status_idx" ON "CrucibleHiringOutcome"("status");
