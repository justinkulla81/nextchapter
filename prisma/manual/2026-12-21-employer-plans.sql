-- Employer hiring plans and the light applicant tracker (owner, 2026-12-21). Additive: two new tables, nothing changed or dropped.
-- The code reads and writes both with raw SQL, fail-soft: with no table, every member company reads as Free, the tracker shows
-- no applicants and a save says the feature is not switched on yet. src/lib/employer/hiring-plan-server.ts and
-- src/lib/employer/applicant-tracker-server.ts.

-- One row per member company that has a plan or a member flag set (no row = Free, and a member when it is on the list).
-- Set by NextChapter staff or the organization's admin; "Upgrade" records the request here (and emails the owner, and files a to-do).
CREATE TABLE IF NOT EXISTS "EmployerPlanSetting" (
  "memberCompanyId"   TEXT PRIMARY KEY REFERENCES "MemberCompany"("id") ON DELETE CASCADE,
  "institutionId"     TEXT NOT NULL REFERENCES "Institution"("id") ON DELETE CASCADE,
  -- FREE | HIRING | OUTPLACEMENT | LEARNING | ENTERPRISE (src/lib/employer/hiring-plans.ts). HIRING_PRO, folded into HIRING on
  -- 2026-12-21, is read as HIRING by the code; no row held it then.
  "plan"              TEXT NOT NULL DEFAULT 'FREE',
  -- MONTH | YEAR
  "billing"           TEXT NOT NULL DEFAULT 'MONTH',
  -- On the member list but not a member (dues lapsed): false. Members get the organization's member rate.
  "chamberMember"     BOOLEAN NOT NULL DEFAULT true,
  "requestedPlan"     TEXT,
  "requestedBilling"  TEXT,
  "requestedAt"       TIMESTAMP(3),
  "setBy"             TEXT,
  "createdAt"         TIMESTAMP(3) NOT NULL DEFAULT now(),
  "updatedAt"         TIMESTAMP(3) NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "EmployerPlanSetting_institutionId_idx" ON "EmployerPlanSetting" ("institutionId");

-- The employer's own tracker: one row per applicant to one of its jobs. applicationId is set for an application sent on
-- NextChapter (NativeJobApplication); null for someone the employer added by hand (applied on its own site), whose name and
-- email the employer typed. Stage and note are the employer's own and are never shown to the applicant.
CREATE TABLE IF NOT EXISTS "EmployerApplicant" (
  "id"                TEXT PRIMARY KEY,
  "applicationId"     TEXT UNIQUE REFERENCES "NativeJobApplication"("id") ON DELETE CASCADE,
  "postingId"         TEXT NOT NULL,
  "employerProfileId" TEXT NOT NULL REFERENCES "EmployerProfile"("id") ON DELETE CASCADE,
  "memberCompanyId"   TEXT REFERENCES "MemberCompany"("id") ON DELETE SET NULL,
  "institutionId"     TEXT REFERENCES "Institution"("id") ON DELETE SET NULL,
  "name"              TEXT,
  "email"             TEXT,
  -- NEW | REVIEWING | INTERVIEW | OFFER | HIRED | NOT_A_FIT (src/lib/employer/applicant-tracker-rules.ts)
  "stage"             TEXT NOT NULL DEFAULT 'NEW',
  "note"              TEXT,
  "hiredAt"           TIMESTAMP(3),
  "updatedBy"         TEXT,
  "createdAt"         TIMESTAMP(3) NOT NULL DEFAULT now(),
  "updatedAt"         TIMESTAMP(3) NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "EmployerApplicant_postingId_idx" ON "EmployerApplicant" ("postingId");
CREATE INDEX IF NOT EXISTS "EmployerApplicant_employerProfileId_idx" ON "EmployerApplicant" ("employerProfileId");
-- The organization's "filled through the board" counts.
CREATE INDEX IF NOT EXISTS "EmployerApplicant_institution_hired_idx" ON "EmployerApplicant" ("institutionId", "hiredAt") WHERE "stage" = 'HIRED';

-- Row level security on (as applied in production, 2026-12-21): the app reads both tables as the database owner; no API role reads them.
ALTER TABLE "EmployerPlanSetting" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "EmployerApplicant" ENABLE ROW LEVEL SECURITY;
