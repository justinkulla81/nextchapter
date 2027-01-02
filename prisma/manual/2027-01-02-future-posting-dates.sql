-- Jobs whose employer gave a posting date still to come (a start date or the wrong year) sat on top of every newest-first list: 11 live
-- board rows, and 13 company openings (2027-01-02). The day we first saw the job stands in. Openings first: they also lend the day to the
-- board rows an import had already left without a date. Backup table, then fix; safe to run again.
-- The feeds no longer store such a date (gov-feed-core.ts boardRow, job-openings.ts buildOpeningRow).
-- Undo: UPDATE "ExclusiveJobPosting" p SET "postedAt" = b."postedAt" FROM "Backup_20270102_FutureDates" b WHERE b.tbl = 'ExclusiveJobPosting' AND b.id = p.id;
--       and the same for "CompanyJobOpening".
CREATE TABLE IF NOT EXISTS "Backup_20270102_FutureDates" (tbl text, id text, "postedAt" timestamp, PRIMARY KEY (tbl, id));
ALTER TABLE "Backup_20270102_FutureDates" ENABLE ROW LEVEL SECURITY;
BEGIN;
SET LOCAL statement_timeout = '60s';
CREATE TEMP TABLE _o ON COMMIT DROP AS SELECT id, url, "postedAt", "firstSeenAt" FROM "CompanyJobOpening" WHERE "postedAt" > now();
-- From the narrow copy: the wide table has no index on postedAt.
CREATE TEMP TABLE _p ON COMMIT DROP AS
  SELECT id FROM "BoardLightRow" WHERE "postedAt" > now()
  UNION SELECT p.id FROM "ExclusiveJobPosting" p JOIN _o USING (url) WHERE p."postedAt" IS NULL;
INSERT INTO "Backup_20270102_FutureDates"
  SELECT 'CompanyJobOpening', id, "postedAt" FROM _o
  UNION ALL SELECT 'ExclusiveJobPosting', p.id, p."postedAt" FROM "ExclusiveJobPosting" p JOIN _p USING (id)
  ON CONFLICT DO NOTHING;
UPDATE "CompanyJobOpening" o SET "postedAt" = o."firstSeenAt", "updatedAt" = now() FROM _o WHERE o.id = _o.id;
UPDATE "ExclusiveJobPosting" p SET "postedAt" = p."createdAt" FROM _p WHERE p.id = _p.id;
COMMIT;
