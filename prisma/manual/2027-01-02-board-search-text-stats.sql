-- The public job board's search (/jobs): how common each word is in the searched text. The planner was not using the statistics ANALYZE
-- keeps for the partial index on this text, and guessed: 120 matches for "Senior" where there are 103,000, so it fetched and sorted them
-- all (4.3 s, over the 10 s limit when the disk was busy) instead of reading the newest jobs until the page was full (21 ms).
-- Measured on production 2027-01-02. src/lib/jobs/public-board.ts must write the expression the same way.
-- Additive. Applied to production 2027-01-02. Autovacuum's ANALYZE keeps it current; the sample size is the default, so that costs no more.
-- Revert: DROP STATISTICS "BoardLightRow_search_text_stats";
CREATE STATISTICS IF NOT EXISTS "BoardLightRow_search_text_stats" ON (title || ' ' || "companyName") FROM "BoardLightRow";
ANALYZE "BoardLightRow";
