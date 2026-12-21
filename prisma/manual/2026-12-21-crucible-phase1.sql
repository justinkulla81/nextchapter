-- NEN phase 1: proof page, lesson, weekly challenge, built-in AI workspace,
-- clarity scores. Additive only.
ALTER TABLE "CrucibleSession" ADD COLUMN IF NOT EXISTS "aiChatCount" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "CrucibleSession" ADD COLUMN IF NOT EXISTS "clarityScores" JSONB;
ALTER TABLE "CrucibleSession" ADD COLUMN IF NOT EXISTS "proofSlug" TEXT;
ALTER TABLE "CrucibleSession" ADD COLUMN IF NOT EXISTS "proofPublishedAt" TIMESTAMP(3);
ALTER TABLE "CrucibleSession" ADD COLUMN IF NOT EXISTS "lessonStartedAt" TIMESTAMP(3);
ALTER TABLE "CrucibleSession" ADD COLUMN IF NOT EXISTS "lessonCompletedAt" TIMESTAMP(3);
ALTER TABLE "CrucibleSession" ADD COLUMN IF NOT EXISTS "weeklyOptInAt" TIMESTAMP(3);
ALTER TABLE "CrucibleSession" ADD COLUMN IF NOT EXISTS "weeklyOptOutAt" TIMESTAMP(3);
CREATE UNIQUE INDEX IF NOT EXISTS "CrucibleSession_proofSlug_key" ON "CrucibleSession"("proofSlug");

CREATE TABLE IF NOT EXISTS "CrucibleAiMessage" (
  "id" TEXT NOT NULL,
  "sessionId" TEXT NOT NULL,
  "task" TEXT NOT NULL,
  "role" TEXT NOT NULL,
  "content" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CrucibleAiMessage_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "CrucibleAiMessage_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "CrucibleSession"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "CrucibleAiMessage_sessionId_task_createdAt_idx" ON "CrucibleAiMessage"("sessionId", "task", "createdAt");

CREATE TABLE IF NOT EXISTS "CrucibleWeeklyAttempt" (
  "id" TEXT NOT NULL,
  "sessionId" TEXT NOT NULL,
  "weekKey" TEXT NOT NULL,
  "scenarioId" TEXT NOT NULL,
  "selectedOptionIds" JSONB NOT NULL,
  "verdict" "CrucibleVerdict" NOT NULL,
  "reason" TEXT,
  "caughtDefect" BOOLEAN NOT NULL,
  "passed" BOOLEAN NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CrucibleWeeklyAttempt_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "CrucibleWeeklyAttempt_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "CrucibleSession"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "CrucibleWeeklyAttempt_sessionId_weekKey_key" ON "CrucibleWeeklyAttempt"("sessionId", "weekKey");
CREATE INDEX IF NOT EXISTS "CrucibleWeeklyAttempt_weekKey_idx" ON "CrucibleWeeklyAttempt"("weekKey");
