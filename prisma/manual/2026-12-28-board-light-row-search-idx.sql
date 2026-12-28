-- The public job board's search (/jobs): one index for the words (title and employer as one text) and the place, over live public rows.
-- Before, each word was looked up in the title and employer indexes apart, so "data analyst" fetched every "analyst" row to test "data".
-- Measured on production 2026-12-28 (first 1,001 matches): "senior product manager" 263 -> 110 ms, 9,964 -> 1,924 buffers;
-- "data analyst" 313 -> 42 ms, 11,553 -> 1,501 buffers. Same matches. src/lib/jobs/public-board.ts must write the expression the same way.
-- Additive. Applied to production 2026-12-28; run outside a transaction, then ANALYZE for the expression's statistics.
CREATE INDEX CONCURRENTLY IF NOT EXISTS "BoardLightRow_live_search_trgm_idx" ON "BoardLightRow"
  USING gin ((title || ' ' || "companyName") extensions.gin_trgm_ops, location extensions.gin_trgm_ops)
  WHERE status = 'approved' AND "archivedAt" IS NULL AND "institutionScopeId" IS NULL AND distribution = 'OPEN';
ANALYZE "BoardLightRow";
