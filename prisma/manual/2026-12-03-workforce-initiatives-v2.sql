-- Workforce initiatives v2 (owner feedback 2026-12-03): the people driving each initiative, funders, money we can reach, a pitch,
-- the score's parts, community size, duplicates combined, and local data-center and AI-concern signals. Additive.
ALTER TABLE "WorkforceInitiative"
  ADD COLUMN IF NOT EXISTS "version" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS "contacts" JSONB NOT NULL DEFAULT '[]',
  ADD COLUMN IF NOT EXISTS "funders" JSONB NOT NULL DEFAULT '[]',
  ADD COLUMN IF NOT EXISTS "moneyKind" TEXT,
  ADD COLUMN IF NOT EXISTS "moneyNote" TEXT,
  ADD COLUMN IF NOT EXISTS "nextDeadline" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "servesDisplaced" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "pitch" JSONB,
  ADD COLUMN IF NOT EXISTS "scoreParts" JSONB,
  ADD COLUMN IF NOT EXISTS "communityName" TEXT,
  ADD COLUMN IF NOT EXISTS "communityLaborForce" INTEGER,
  ADD COLUMN IF NOT EXISTS "mergedIntoId" TEXT,
  ADD COLUMN IF NOT EXISTS "supersededAt" TIMESTAMP(3);
ALTER TABLE "WorkforceInitiativeScan" ADD COLUMN IF NOT EXISTS "version" INTEGER NOT NULL DEFAULT 1;
CREATE TABLE IF NOT EXISTS "WorkforceAreaSignal" (
  "id" TEXT PRIMARY KEY,
  "scopeKey" TEXT NOT NULL,
  "state" TEXT NOT NULL,
  "boardId" TEXT,
  "kind" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "detail" TEXT,
  "eventDate" TIMESTAMP(3),
  "url" TEXT NOT NULL,
  "foundAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS "WorkforceAreaSignal_scopeKey_url_key" ON "WorkforceAreaSignal" ("scopeKey", "url");
CREATE INDEX IF NOT EXISTS "WorkforceAreaSignal_boardId_idx" ON "WorkforceAreaSignal" ("boardId");
CREATE INDEX IF NOT EXISTS "WorkforceAreaSignal_state_idx" ON "WorkforceAreaSignal" ("state");
