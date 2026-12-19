-- Large-employer coverage tracker (2026-12-19): each feed's last measure of a job site, our open rows against the site's own count.
CREATE TABLE IF NOT EXISTS "EmployerCoverage" (
  "key" TEXT PRIMARY KEY,
  "employer" TEXT NOT NULL,
  "system" TEXT NOT NULL,
  "siteJobs" INTEGER NOT NULL,
  "heldOpen" INTEGER NOT NULL,
  "measuredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
ALTER TABLE "EmployerCoverage" ENABLE ROW LEVEL SECURITY;
