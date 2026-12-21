-- Hiring Pro tools for member companies (owner, 2026-12-21). Additive: new nullable or defaulted columns on EmployerPlanSetting,
-- nothing changed or dropped. Read and written with raw SQL, fail-soft (src/lib/employer/pro-tools-server.ts): until this runs,
-- the careers page, job system and locations read as not set up and a save says the feature is not switched on yet.

-- The company's careers page on the organization's site (/i/<slug>/members/<memberCompanyId>).
ALTER TABLE "EmployerPlanSetting" ADD COLUMN IF NOT EXISTS "brandColor" TEXT;
ALTER TABLE "EmployerPlanSetting" ADD COLUMN IF NOT EXISTS "careersIntro" TEXT;
ALTER TABLE "EmployerPlanSetting" ADD COLUMN IF NOT EXISTS "careersPublished" BOOLEAN NOT NULL DEFAULT false;
-- The company's own job system: the link it gave, what we read it as (greenhouse | lever | ashby | smartrecruiters | workday | other),
-- the DiscoveredBoard id ("<system>:<key>") and, for Greenhouse, Lever and Ashby, the organization's GroupJobFeed that brings the jobs in.
ALTER TABLE "EmployerPlanSetting" ADD COLUMN IF NOT EXISTS "careersUrl" TEXT;
ALTER TABLE "EmployerPlanSetting" ADD COLUMN IF NOT EXISTS "jobSystem" TEXT;
ALTER TABLE "EmployerPlanSetting" ADD COLUMN IF NOT EXISTS "jobBoardId" TEXT;
ALTER TABLE "EmployerPlanSetting" ADD COLUMN IF NOT EXISTS "groupJobFeedId" TEXT;
-- Several locations: the company's sites, and which site each colleague (MemberCompanyContact id) works at.
ALTER TABLE "EmployerPlanSetting" ADD COLUMN IF NOT EXISTS "locations" TEXT[] NOT NULL DEFAULT '{}';
ALTER TABLE "EmployerPlanSetting" ADD COLUMN IF NOT EXISTS "contactLocations" JSONB NOT NULL DEFAULT '{}'::jsonb;
