-- NEN trust fixes: the first take on task 1, and AI-graded parts that could not be graded (left out of the score, graded
-- again after the test) instead of a neutral 50. Additive only.
ALTER TABLE "CrucibleSession" ADD COLUMN IF NOT EXISTS "qaFirstTake" TEXT;
ALTER TABLE "CrucibleSession" ADD COLUMN IF NOT EXISTS "qaFirstTakeMatch" BOOLEAN;
ALTER TABLE "CrucibleSession" ADD COLUMN IF NOT EXISTS "ungradedTasks" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
