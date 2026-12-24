-- State grant report (2026-12-23, One Louisville's Kentucky Talent Recruitment Grant): dated job clicks by county, imported leads,
-- and the follow-up opt-in on region job alerts. Additive only. src/lib/workforce/grant-config.ts holds the definitions.

-- 1. Clicks on a region board's jobs, one row per organization, day and job (src/lib/regions/board-job-clicks-server.ts).
CREATE TABLE IF NOT EXISTS "BoardJobDay" (
  "institutionId" TEXT NOT NULL,
  "day"           DATE NOT NULL,
  "postingId"     TEXT NOT NULL,
  "title"         TEXT NOT NULL DEFAULT '',
  "countyFips"    TEXT,
  "clicks"        INTEGER NOT NULL DEFAULT 0,
  "applyClicks"   INTEGER NOT NULL DEFAULT 0,
  "updatedAt"     TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  PRIMARY KEY ("institutionId", "day", "postingId")
);
ALTER TABLE "BoardJobDay" ENABLE ROW LEVEL SECURITY;

-- 2. Leads an organization imports from its other sources (Reports › State grant report › Import leads).
CREATE TABLE IF NOT EXISTS "GrantLeadImport" (
  "id"            TEXT NOT NULL PRIMARY KEY,
  "institutionId" TEXT NOT NULL,
  "email"         TEXT NOT NULL,
  "name"          TEXT,
  "state"         TEXT,
  "target"        TEXT,
  "consent"       BOOLEAN NOT NULL DEFAULT false,
  "source"        TEXT NOT NULL DEFAULT 'agency',
  "sourceDetail"  TEXT,
  "isLead"        BOOLEAN NOT NULL DEFAULT false,
  "reason"        TEXT,
  "uploadedBy"    TEXT,
  "createdAt"     TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS "GrantLeadImport_institutionId_email_key" ON "GrantLeadImport" ("institutionId", "email");
ALTER TABLE "GrantLeadImport" ENABLE ROW LEVEL SECURITY;

-- 3. Region job alerts: the state they live in, and the organization they let follow up with them (off unless ticked).
ALTER TABLE "HomepageLead" ADD COLUMN IF NOT EXISTS "homeState" TEXT NOT NULL DEFAULT '';
ALTER TABLE "HomepageLead" ADD COLUMN IF NOT EXISTS "followUpOrg" TEXT;
ALTER TABLE "HomepageLead" ADD COLUMN IF NOT EXISTS "followUpAt" TIMESTAMP(3);

-- 4. The campaign link a member came through (the lead's source).
ALTER TABLE "InstitutionMember" ADD COLUMN IF NOT EXISTS "campaignLink" TEXT;
