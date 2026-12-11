-- Monthly search for new competitor job boards (src/lib/vision/competitor-board-discovery.ts). Additive.
CREATE TABLE IF NOT EXISTS "CompetitorBoardProbe" (
  "site" TEXT PRIMARY KEY,
  "sourceKind" TEXT NOT NULL,
  "sourceId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "state" TEXT,
  "checkedAt" TIMESTAMP(3) NOT NULL,
  "platform" TEXT,
  "boardUrl" TEXT
);
CREATE INDEX IF NOT EXISTS "CompetitorBoardProbe_checkedAt_idx" ON "CompetitorBoardProbe" ("checkedAt");
ALTER TABLE "CompetitorJobBoard" ADD COLUMN IF NOT EXISTS "discoveredFrom" TEXT;
ALTER TABLE "CompetitorJobBoard" ADD COLUMN IF NOT EXISTS "discoveredAt" TIMESTAMP(3);
