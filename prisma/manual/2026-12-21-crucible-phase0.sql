-- NEN phase 0: scenario pool id, the candidate's one-line verdict reason,
-- and a count of AI-graded parts that fell back to the neutral score.
-- Additive only.
ALTER TABLE "CrucibleSession" ADD COLUMN IF NOT EXISTS "qaScenarioId" TEXT;
ALTER TABLE "CrucibleSession" ADD COLUMN IF NOT EXISTS "qaReason" TEXT;
ALTER TABLE "CrucibleSession" ADD COLUMN IF NOT EXISTS "aiGradeFallbackCount" INTEGER NOT NULL DEFAULT 0;
