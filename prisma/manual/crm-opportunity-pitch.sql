-- What we pitch each lead and what stands in the way (owner, 2026-12-04). Filled nightly by the crm-scores cron.
ALTER TABLE "CrmOpportunity" ADD COLUMN IF NOT EXISTS "pitchOffers" TEXT[] NOT NULL DEFAULT '{}';
ALTER TABLE "CrmOpportunity" ADD COLUMN IF NOT EXISTS "pitchConstraints" TEXT[] NOT NULL DEFAULT '{}';
ALTER TABLE "CrmOpportunity" ADD COLUMN IF NOT EXISTS "pitchSetBy" TEXT;
