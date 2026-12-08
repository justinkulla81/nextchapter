-- Articles sent to news@ that the router judged useful for the monthly White Collar Employment Report.
-- Before this, "for the report" lived only in the suggestedAction text and no report step read it.
ALTER TABLE "ResearchLibraryItem" ADD COLUMN IF NOT EXISTS "forReport" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "ResearchLibraryItem" ADD COLUMN IF NOT EXISTS "reportUsedAt" TIMESTAMP(3);
CREATE INDEX IF NOT EXISTS "ResearchLibraryItem_forReport_createdAt_idx" ON "ResearchLibraryItem" ("forReport", "createdAt");

-- Backfill from the routing text the news@ sweep wrote ("Goes to: monthly report, ..." or "political, except for the monthly report").
UPDATE "ResearchLibraryItem"
SET "forReport" = true
WHERE "forReport" = false
  AND "suggestedAction" LIKE 'Sent to news@%'
  AND ("suggestedAction" LIKE '%Goes to: monthly report%' OR "suggestedAction" LIKE '%except for the monthly report%');
