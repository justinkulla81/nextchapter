-- When the SOC fill (src/lib/jobs/soc-fill.ts, cron job-soc-fill) last tried to place a job's title on an O*NET
-- occupation and found none. Null = not tried yet. A job the fill places gets socCode/socTitle instead, so it leaves
-- the partial index below; a job it cannot place gets this stamp and is not read again until the stamp is cleared
-- (clear it, e.g. `UPDATE ... SET "socCheckedAt" = NULL WHERE "socCode" IS NULL`, after the matcher improves).
-- Not in the factsChangedAt trigger's column list, so stamping it does not make the board's change scans re-read rows.
ALTER TABLE "ExclusiveJobPosting" ADD COLUMN IF NOT EXISTS "socCheckedAt" TIMESTAMPTZ(6);

-- The fill's work list: open approved jobs with no SOC that it has not tried. Small (about 200k rows at the start,
-- then the day's new feed rows), so each run reads it by index rather than scanning the table.
CREATE INDEX CONCURRENTLY IF NOT EXISTS "ExclusiveJobPosting_soc_unchecked_idx"
  ON "ExclusiveJobPosting" ("locationState", id)
  WHERE "socCode" IS NULL AND "socCheckedAt" IS NULL AND "archivedAt" IS NULL AND status = 'approved';
