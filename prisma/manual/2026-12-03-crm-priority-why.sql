-- The reason behind each CRM priority score, written by the nightly crm-scores cron (src/lib/crm/recompute-scores.ts).
ALTER TABLE "CrmPerson" ADD COLUMN IF NOT EXISTS "priorityWhy" TEXT;
ALTER TABLE "CrmOpportunity" ADD COLUMN IF NOT EXISTS "priorityWhy" TEXT;
