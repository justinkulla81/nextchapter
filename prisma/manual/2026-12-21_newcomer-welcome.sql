-- Newcomer welcome (Talent Hub › Newcomer welcome, /i/<slug>/newcomers): an organization's incentives and resources for movers,
-- and movers' "Talk to us" introduction requests. Additive only; safe to re-run. Apply by hand; never `prisma db push` on prod.
-- The code reads both tables fail-soft (empty) until this runs.
CREATE TABLE IF NOT EXISTS "NewcomerResource" (
  "id" TEXT PRIMARY KEY,
  "institutionId" TEXT NOT NULL REFERENCES "Institution"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "kind" TEXT NOT NULL DEFAULT 'incentive',
  "level" TEXT NOT NULL DEFAULT 'other',
  "title" TEXT NOT NULL,
  "whoQualifies" TEXT,
  "amount" TEXT,
  "url" TEXT,
  "verifiedOn" DATE,
  "active" BOOLEAN NOT NULL DEFAULT false,
  "position" INTEGER NOT NULL DEFAULT 0,
  "source" TEXT,
  "suggested" BOOLEAN NOT NULL DEFAULT false,
  "createdBy" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS "NewcomerResource_institutionId_source_key" ON "NewcomerResource"("institutionId", "source");
CREATE INDEX IF NOT EXISTS "NewcomerResource_institutionId_position_idx" ON "NewcomerResource"("institutionId", "position");

CREATE TABLE IF NOT EXISTS "NewcomerIntroRequest" (
  "id" TEXT PRIMARY KEY,
  "institutionId" TEXT NOT NULL REFERENCES "Institution"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "name" TEXT NOT NULL,
  "email" TEXT NOT NULL,
  "fromCbsa" TEXT,
  "fromName" TEXT,
  "note" TEXT,
  "userId" TEXT,
  "status" TEXT NOT NULL DEFAULT 'OPEN',
  "answeredBy" TEXT,
  "answeredAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS "NewcomerIntroRequest_institutionId_status_createdAt_idx" ON "NewcomerIntroRequest"("institutionId", "status", "createdAt");
