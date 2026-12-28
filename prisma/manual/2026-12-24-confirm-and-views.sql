-- Confirm applications and hires inside emails people already get, and "Employers viewed your profile" (2026-12-24, One
-- Louisville's state grant). Additive only. Rules: src/lib/regions/apply-confirm.ts.

-- 1. A known person's Apply click from a board (a signed-in member, or an alert subscriber who came from their alert email), and
--    their answer to "Did you apply?". One row per organization, job and person. Anonymous clicks stay in "BoardJobDay" only.
CREATE TABLE IF NOT EXISTS "BoardApplyAsk" (
  "id"             TEXT NOT NULL PRIMARY KEY,
  "institutionId"  TEXT NOT NULL,
  "postingId"      TEXT NOT NULL,
  "who"            TEXT NOT NULL,
  "candidateId"    TEXT,
  "leadId"         TEXT,
  "trackedJobId"   TEXT,
  "title"          TEXT NOT NULL DEFAULT '',
  "companyName"    TEXT,
  "countyFips"     TEXT,
  "firstClickedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  "lastClickedAt"  TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  "askedAt"        TIMESTAMPTZ(6),
  "answer"         TEXT,
  "answeredAt"     TIMESTAMPTZ(6)
);
CREATE UNIQUE INDEX IF NOT EXISTS "BoardApplyAsk_institutionId_postingId_who_key" ON "BoardApplyAsk" ("institutionId", "postingId", "who");
CREATE INDEX IF NOT EXISTS "BoardApplyAsk_candidateId_lastClickedAt_idx" ON "BoardApplyAsk" ("candidateId", "lastClickedAt");
CREATE INDEX IF NOT EXISTS "BoardApplyAsk_leadId_lastClickedAt_idx" ON "BoardApplyAsk" ("leadId", "lastClickedAt");
CREATE INDEX IF NOT EXISTS "BoardApplyAsk_institutionId_answeredAt_idx" ON "BoardApplyAsk" ("institutionId", "answeredAt");
ALTER TABLE "BoardApplyAsk" ENABLE ROW LEVEL SECURITY;

-- 2. A member employer's answer to the monthly note's "Did you hire anyone through the <org> board?": Yes with a job and, if they
--    pick one, a person they were introduced to; or No.
CREATE TABLE IF NOT EXISTS "EmployerHireReport" (
  "id"              TEXT NOT NULL PRIMARY KEY,
  "institutionId"   TEXT NOT NULL,
  "memberCompanyId" TEXT NOT NULL,
  "month"           TEXT NOT NULL,
  "answer"          TEXT NOT NULL,
  "postingId"       TEXT,
  "jobTitle"        TEXT,
  "memberId"        TEXT,
  "startMonth"      TEXT,
  "countyFips"      TEXT,
  "answeredAt"      TIMESTAMPTZ(6) NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "EmployerHireReport_institutionId_answeredAt_idx" ON "EmployerHireReport" ("institutionId", "answeredAt");
CREATE INDEX IF NOT EXISTS "EmployerHireReport_memberCompanyId_month_idx" ON "EmployerHireReport" ("memberCompanyId", "month");
ALTER TABLE "EmployerHireReport" ENABLE ROW LEVEL SECURITY;

-- 3. A signed-in employer login viewed a person's shared Dossier (the portal's shared Dossiers), one row per employer, person and day.
CREATE TABLE IF NOT EXISTS "EmployerProfileView" (
  "employerProfileId" TEXT NOT NULL,
  "candidateId"       TEXT NOT NULL,
  "day"               DATE NOT NULL,
  "institutionId"     TEXT NOT NULL,
  "createdAt"         TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  PRIMARY KEY ("employerProfileId", "candidateId", "day")
);
CREATE INDEX IF NOT EXISTS "EmployerProfileView_candidateId_day_idx" ON "EmployerProfileView" ("candidateId", "day");
ALTER TABLE "EmployerProfileView" ENABLE ROW LEVEL SECURITY;
