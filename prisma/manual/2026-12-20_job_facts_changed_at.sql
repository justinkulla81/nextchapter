-- When a job's facts last changed, so the nightly whole-table reads (market-size counts, the board search's facts, the job occupations)
-- can carry their last result forward and read only the rows changed since, instead of the whole table each time (~2.7M rows, ~0.6 GB a
-- day on 2026-12-19). src/lib/jobs/facts-changes.ts.
--
-- Stamped on insert, and on update only when a column those readers select or filter on changes: never for lastVerifiedAt, the
-- description or the other columns verification sweeps and imports rewrite, so a re-verified job does not count as changed. Nor for
-- expiresAt: the ATS feed pushes it 30 days out each time it sees a job again (~38k rows an hour stamped with it, 2026-12-20), and a job
-- that expires by the clock is left to the readers' weekly whole read.
-- Rows written before this file have NULL; the readers' first pass after it is a whole read (their snapshot shapes were bumped).
-- Rows are almost never deleted (145 ever, 2026-12-20); a deleted job leaves the carried copies at the next whole read (weekly).
-- Additive: one nullable column (no rewrite), one row trigger, one index (built without blocking writes).

ALTER TABLE "ExclusiveJobPosting" ADD COLUMN IF NOT EXISTS "factsChangedAt" timestamptz;

CREATE OR REPLACE FUNCTION job_facts_changed_stamp() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW."factsChangedAt" := clock_timestamp();
  ELSIF NEW."title" IS DISTINCT FROM OLD."title"
     OR NEW."companyName" IS DISTINCT FROM OLD."companyName"
     OR NEW."industry" IS DISTINCT FROM OLD."industry"
     OR NEW."socCode" IS DISTINCT FROM OLD."socCode"
     OR NEW."socTitle" IS DISTINCT FROM OLD."socTitle"
     OR NEW."subFunction" IS DISTINCT FROM OLD."subFunction"
     OR NEW."targetFunction" IS DISTINCT FROM OLD."targetFunction"
     OR NEW."level" IS DISTINCT FROM OLD."level"
     OR NEW."location" IS DISTINCT FROM OLD."location"
     OR NEW."locationCity" IS DISTINCT FROM OLD."locationCity"
     OR NEW."locationState" IS DISTINCT FROM OLD."locationState"
     OR NEW."locationStates" IS DISTINCT FROM OLD."locationStates"
     OR NEW."workArrangement" IS DISTINCT FROM OLD."workArrangement"
     OR NEW."employmentType" IS DISTINCT FROM OLD."employmentType"
     OR NEW."postedAt" IS DISTINCT FROM OLD."postedAt"
     OR NEW."createdAt" IS DISTINCT FROM OLD."createdAt"
     OR NEW."archivedAt" IS DISTINCT FROM OLD."archivedAt"
     OR NEW."closeReason" IS DISTINCT FROM OLD."closeReason"
     OR NEW."status" IS DISTINCT FROM OLD."status"
     OR NEW."institutionScopeId" IS DISTINCT FROM OLD."institutionScopeId"
     OR NEW."distribution" IS DISTINCT FROM OLD."distribution"
     OR NEW."skills" IS DISTINCT FROM OLD."skills"
     OR NEW."skillIds" IS DISTINCT FROM OLD."skillIds"
     OR NEW."postingType" IS DISTINCT FROM OLD."postingType" THEN
    NEW."factsChangedAt" := clock_timestamp();
  END IF;
  RETURN NEW;
END $$;

-- "zz_" so it fires after any other BEFORE trigger that might set these columns (row triggers fire in name order).
DROP TRIGGER IF EXISTS "zz_ExclusiveJobPosting_facts_changed" ON "ExclusiveJobPosting";
CREATE TRIGGER "zz_ExclusiveJobPosting_facts_changed" BEFORE INSERT OR UPDATE ON "ExclusiveJobPosting"
  FOR EACH ROW EXECUTE FUNCTION job_facts_changed_stamp();

-- Run on its own (CONCURRENTLY cannot run inside a transaction block).
CREATE INDEX CONCURRENTLY IF NOT EXISTS "ExclusiveJobPosting_factsChangedAt_idx" ON "ExclusiveJobPosting" ("factsChangedAt");
