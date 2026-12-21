-- Job reader health (2026-12-21, src/lib/jobs/reader-health.ts): a daily count of open jobs per job source, and each employer
-- reader's last outcome, so a board that falls off (a 50% weekly drop, three failed reads, a bot challenge or 403) is flagged
-- on the Job health page and in the watchdog's alert email. Additive.
CREATE TABLE IF NOT EXISTS "ReaderSourceDay" (
  "day" DATE NOT NULL,
  "key" TEXT NOT NULL,
  "employer" TEXT,
  "companyId" TEXT,
  "openJobs" INTEGER NOT NULL,
  PRIMARY KEY ("day", "key")
);
ALTER TABLE "ReaderSourceDay" ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS "ReaderSourceHealth" (
  "key" TEXT PRIMARY KEY,
  "employer" TEXT,
  "lastReadAt" TIMESTAMP(3),
  "lastOkAt" TIMESTAMP(3),
  "lastFailAt" TIMESTAMP(3),
  "lastFailure" TEXT,
  "failStreak" INTEGER NOT NULL DEFAULT 0,
  "flagKind" TEXT,
  "flaggedAt" TIMESTAMP(3),
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
ALTER TABLE "ReaderSourceHealth" ENABLE ROW LEVEL SECURITY;
