-- AI spend early warning (src/lib/ai-spend/watch.ts, the hourly ai-spend-watch job): its ledger aggregates read the last 8 days by
-- "createdAt". Without this index they fall back to the (month, ...) indexes and read up to two months of rows each hour.
-- Additive. The watch works without it (slower plan, same answer).
CREATE INDEX CONCURRENTLY IF NOT EXISTS "AiCallLedger_createdAt_idx" ON "AiCallLedger" ("createdAt");
