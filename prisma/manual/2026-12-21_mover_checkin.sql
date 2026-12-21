-- Mover check-ins and move verification (src/lib/workforce/move-verification.ts): one row per person per step (30, 90 and 180
-- days after sign-up) for people who lived outside a talent-attraction organization's region at sign-up and planned to move.
-- Additive (a new table, empty); safe to re-run. The code reads it fail-soft until this is applied.
CREATE TABLE IF NOT EXISTS "MoverCheckIn" (
  "id" TEXT NOT NULL,
  "institutionId" TEXT NOT NULL,
  "memberId" TEXT NOT NULL,
  "step" INTEGER NOT NULL,
  "dueAt" TIMESTAMP(3) NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'SCHEDULED',
  "fromMarket" TEXT,
  "sentAt" TIMESTAMP(3),
  "answeredAt" TIMESTAMP(3),
  "moved" TEXT,
  "job" TEXT,
  "employer" TEXT,
  "memberCompanyId" TEXT,
  "startMonth" TEXT,
  "newZip" TEXT,
  "newState" TEXT,
  "newCounty" TEXT,
  "addressInRegion" BOOLEAN,
  "countConsentAt" TIMESTAMP(3),
  "employerConsent" BOOLEAN NOT NULL DEFAULT false,
  "employerStatus" TEXT,
  "employerEmail" TEXT,
  "employerRequestedAt" TIMESTAMP(3),
  "employerRequestedBy" TEXT,
  "employerAnsweredAt" TIMESTAMP(3),
  "history" JSONB,
  "isSampleData" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "MoverCheckIn_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "MoverCheckIn_memberId_step_key" ON "MoverCheckIn" ("memberId", "step");
CREATE INDEX IF NOT EXISTS "MoverCheckIn_status_dueAt_idx" ON "MoverCheckIn" ("status", "dueAt");
CREATE INDEX IF NOT EXISTS "MoverCheckIn_institutionId_status_idx" ON "MoverCheckIn" ("institutionId", "status");

DO $$ BEGIN
  ALTER TABLE "MoverCheckIn" ADD CONSTRAINT "MoverCheckIn_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "InstitutionMember"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
