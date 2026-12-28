-- Employer discovery (2026-12-20): job boards found in Common Crawl's public index, and the crawls already read. Additive; safe to re-run.
CREATE TABLE IF NOT EXISTS "DiscoveredBoard" (
  "id" TEXT PRIMARY KEY,
  "system" TEXT NOT NULL,
  "key" TEXT NOT NULL,
  "employer" TEXT,
  "status" TEXT NOT NULL DEFAULT 'new',
  "jobs" INTEGER,
  "usJobs" INTEGER,
  "failures" INTEGER NOT NULL DEFAULT 0,
  "foundIn" TEXT NOT NULL,
  "firstSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "checkedAt" TIMESTAMP(3),
  "nextReadAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS "DiscoveredBoard_system_nextReadAt_idx" ON "DiscoveredBoard"("system", "nextReadAt");
CREATE INDEX IF NOT EXISTS "DiscoveredBoard_status_idx" ON "DiscoveredBoard"("status");
ALTER TABLE "DiscoveredBoard" ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS "BoardDiscoveryCrawl" (
  "crawl" TEXT PRIMARY KEY,
  "boards" INTEGER NOT NULL,
  "readAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
ALTER TABLE "BoardDiscoveryCrawl" ENABLE ROW LEVEL SECURITY;
