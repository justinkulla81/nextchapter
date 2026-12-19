-- Competitor boards: like-for-like scope counts and looser employer matching (competitor-boards.ts). Additive.
ALTER TABLE "CompetitorJobBoard" ADD COLUMN IF NOT EXISTS "inScopeJobCount" INTEGER;
ALTER TABLE "CompetitorJobBoard" ADD COLUMN IF NOT EXISTS "gapInScopeJobCount" INTEGER;
ALTER TABLE "CompetitorBoardEmployer" ADD COLUMN IF NOT EXISTS "inScopeJobCount" INTEGER;
-- matchCompany's squashed-name lookup ("CVSHealth" is CVS Health). Run on its own (CONCURRENTLY cannot run in a transaction).
CREATE INDEX CONCURRENTLY IF NOT EXISTS "Company_squashedName_idx" ON "Company" ((replace("canonicalNameNormalized", ' ', '')));
