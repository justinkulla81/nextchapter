-- One lead score (src/lib/crm/lead-score/): one 0-100 scale with a score per deal type (employer hiring, employer outplacement,
-- workforce, college, grant, RFP, investment). The org's lead score is its best deal type's score; every type is kept in
-- "leadScores" with its parts. Written nightly by the crm-scores cron (src/lib/crm/recompute-scores.ts). An opportunity carries the
-- score of the deal type its pipeline sets. Additive only (nullable columns and indexes); safe to re-run. Apply by hand; never
-- plain `prisma db push` on prod.
ALTER TABLE "CrmOrganization" ADD COLUMN IF NOT EXISTS "leadScore" DOUBLE PRECISION;
ALTER TABLE "CrmOrganization" ADD COLUMN IF NOT EXISTS "leadDealType" TEXT;
ALTER TABLE "CrmOrganization" ADD COLUMN IF NOT EXISTS "leadScores" JSONB;
ALTER TABLE "CrmOrganization" ADD COLUMN IF NOT EXISTS "leadScoreAt" TIMESTAMP(3);
CREATE INDEX IF NOT EXISTS "CrmOrganization_leadScore_idx" ON "CrmOrganization"("leadScore" DESC NULLS LAST);

ALTER TABLE "CrmOpportunity" ADD COLUMN IF NOT EXISTS "leadScore" DOUBLE PRECISION;
ALTER TABLE "CrmOpportunity" ADD COLUMN IF NOT EXISTS "leadDealType" TEXT;
