-- Member employer profiles (2026-12-21): the public profile a member company of a workforce or economic development
-- organization shows on its NextChapter employer page (https://launchyournextchapter.com/employers/<slug>): what it does,
-- why work here, benefits, and whether it considers relocating candidates. Edited by the company or the organization in the
-- portal. One row per member company. Additive; the code reads it fail-soft (no table = no section).
CREATE TABLE IF NOT EXISTS "MemberCompanyProfile" (
  "memberCompanyId"     TEXT PRIMARY KEY REFERENCES "MemberCompany"("id") ON DELETE CASCADE,
  "institutionId"       TEXT NOT NULL REFERENCES "Institution"("id") ON DELETE CASCADE,
  "companyId"           TEXT REFERENCES "Company"("id") ON DELETE SET NULL,
  "logoUrl"             TEXT,
  "about"               TEXT,
  "whyWorkHere"         TEXT,
  "benefits"            TEXT[] NOT NULL DEFAULT '{}',
  "considersRelocation" BOOLEAN NOT NULL DEFAULT false,
  "published"           BOOLEAN NOT NULL DEFAULT false,
  "updatedBy"           TEXT,
  "createdAt"           TIMESTAMP(3) NOT NULL DEFAULT now(),
  "updatedAt"           TIMESTAMP(3) NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "MemberCompanyProfile_companyId_idx" ON "MemberCompanyProfile" ("companyId") WHERE "published";
CREATE INDEX IF NOT EXISTS "MemberCompanyProfile_institutionId_idx" ON "MemberCompanyProfile" ("institutionId");
