-- Per-source finalize of the job crawler (2026-12-21): /api/admin/jobs/import finalizeSync with `sourceNames` archives the live ncrawl
-- postings of those sources not confirmed since the run started. Without this index each call scanned the whole table for them.
-- Partial: live ncrawl rows only (~451k of ~2M), so it stays small. Applied to production 2026-12-21.
CREATE INDEX CONCURRENTLY IF NOT EXISTS "ExclusiveJobPosting_ncrawl_live_source_idx"
  ON public."ExclusiveJobPosting" ("sourceName", "lastConfirmedAt")
  WHERE "addedBy" = 'ncrawl' AND "archivedAt" IS NULL;
