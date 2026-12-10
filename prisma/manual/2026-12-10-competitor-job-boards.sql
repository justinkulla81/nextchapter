-- Competitor job boards (Getro/Findem, Cavuno, JBoard), their counts over time, and the employers on them with the job system
-- each one's jobs come from. src/lib/vision/competitor-boards.ts. Additive.
CREATE TABLE IF NOT EXISTS "CompetitorJobBoard" (
  "id" TEXT PRIMARY KEY,
  "competitorId" TEXT NOT NULL REFERENCES "ProductCompetitor"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "platform" TEXT NOT NULL,
  "organization" TEXT NOT NULL,
  "url" TEXT NOT NULL UNIQUE,
  "states" TEXT[] NOT NULL DEFAULT '{}',
  "crmOrgId" TEXT,
  "status" TEXT NOT NULL DEFAULT 'ACTIVE',
  "jobCount" INTEGER,
  "employerCount" INTEGER,
  "checkedAt" TIMESTAMP(3),
  "checkError" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS "CompetitorJobBoard_competitorId_idx" ON "CompetitorJobBoard"("competitorId");

CREATE TABLE IF NOT EXISTS "CompetitorJobBoardCount" (
  "id" TEXT PRIMARY KEY,
  "boardId" TEXT NOT NULL REFERENCES "CompetitorJobBoard"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "checkedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "jobCount" INTEGER NOT NULL,
  "employerCount" INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS "CompetitorJobBoardCount_boardId_checkedAt_idx" ON "CompetitorJobBoardCount"("boardId", "checkedAt");

CREATE TABLE IF NOT EXISTS "CompetitorBoardEmployer" (
  "id" TEXT PRIMARY KEY,
  "boardId" TEXT NOT NULL REFERENCES "CompetitorJobBoard"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "slug" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "jobCount" INTEGER NOT NULL DEFAULT 0,
  "sampleJobUrl" TEXT,
  "applyUrl" TEXT,
  "system" TEXT,
  "systemKey" TEXT,
  "companyId" TEXT,
  "checkedAt" TIMESTAMP(3),
  "firstSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS "CompetitorBoardEmployer_boardId_slug_key" ON "CompetitorBoardEmployer"("boardId", "slug");
CREATE INDEX IF NOT EXISTS "CompetitorBoardEmployer_system_idx" ON "CompetitorBoardEmployer"("system");
