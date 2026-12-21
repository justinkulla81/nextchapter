-- NEN phase 4: industry tracks, the real-data dataset, and the scenario library's answers and status. Additive only.
ALTER TABLE "CrucibleSession" ADD COLUMN IF NOT EXISTS "industry" TEXT;
ALTER TABLE "CrucibleSession" ADD COLUMN IF NOT EXISTS "datasetTaskId" TEXT;

CREATE TABLE IF NOT EXISTS "CrucibleScenarioAnswer" (
  "id" TEXT NOT NULL,
  "scenarioId" TEXT NOT NULL,
  "sessionId" TEXT,
  "source" TEXT NOT NULL,
  "tier" "CrucibleTier" NOT NULL,
  "caughtDefect" BOOLEAN NOT NULL,
  "passed" BOOLEAN NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CrucibleScenarioAnswer_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "CrucibleScenarioAnswer_scenarioId_createdAt_idx" ON "CrucibleScenarioAnswer"("scenarioId", "createdAt");
CREATE INDEX IF NOT EXISTS "CrucibleScenarioAnswer_createdAt_idx" ON "CrucibleScenarioAnswer"("createdAt");

CREATE TABLE IF NOT EXISTS "CrucibleScenarioStatus" (
  "scenarioId" TEXT NOT NULL,
  "answers" INTEGER NOT NULL DEFAULT 0,
  "solveRate" INTEGER,
  "recentAnswers" INTEGER NOT NULL DEFAULT 0,
  "recentSolveRate" INTEGER,
  "retiredAt" TIMESTAMP(3),
  "retiredReason" TEXT,
  "measuredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CrucibleScenarioStatus_pkey" PRIMARY KEY ("scenarioId")
);
