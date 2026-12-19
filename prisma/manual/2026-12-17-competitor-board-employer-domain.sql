-- The employer's web domain from the board's job page (competitor-boards.ts identifyEmployers). Additive.
ALTER TABLE "CompetitorBoardEmployer" ADD COLUMN IF NOT EXISTS "domain" TEXT;
CREATE INDEX IF NOT EXISTS "CompetitorBoardEmployer_checkedAt_idx" ON "CompetitorBoardEmployer" ("checkedAt");
