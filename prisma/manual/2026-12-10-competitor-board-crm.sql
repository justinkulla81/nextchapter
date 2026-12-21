-- Competitor boards filed in the CRM (src/lib/vision/competitor-board-crm.ts). Additive.
ALTER TABLE "CompetitorJobBoard" ADD COLUMN IF NOT EXISTS "crmOpportunityId" TEXT;
ALTER TABLE "CompetitorJobBoard" ADD COLUMN IF NOT EXISTS "isProspect" BOOLEAN NOT NULL DEFAULT true;
-- National niche boards (industry, association and EDO-jobs boards) are tracked but are not prospects.
UPDATE "CompetitorJobBoard" SET "isProspect" = false WHERE url IN (
  'https://economicdevelopmentjobs.getro.com', 'https://edomarketplace.getro.com', 'https://jobs.atlaca.org', 'https://www.flexworktalent.com',
  'https://publicmedia.careers', 'https://jobs.insidephilanthropy.com', 'https://hsmai-foundation.cavuno.app', 'https://careers.ncivirtualcareers.com',
  'https://www.recruitandemploy.com', 'https://www.nursebloom.com', 'https://dieseltechwork.com', 'https://www.afterthebadgejobs.com',
  'https://www.datacenterjobmarket.com', 'https://lwgjobs.leagueofwomeningovernment.org', 'https://jobs.vpppa.org', 'https://jobs.aame.org'
);
