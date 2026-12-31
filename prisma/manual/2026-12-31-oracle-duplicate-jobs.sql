-- The same job twice: six Oracle career sites were read at two addresses (/sites/CX/ and the site's own number) that list the same jobs.
-- Owner request, 2026-12-31. The /sites/CX/ copy is marked 'duplicate' and points at the copy kept; nothing is deleted. A job held only at
-- /sites/CX/ moves to the kept address, so its page stays. No member had saved or applied to a copy (checked before running).
-- Safe to run again. Old values are in Backup_20261231_OracleDuplicates.
-- The import keeps one address from now on (src/lib/jobs/one-address.ts, oracle-national-boards.ts).

CREATE TABLE IF NOT EXISTS "Backup_20261231_OracleDuplicates" (id text PRIMARY KEY, url text, action text, "keptId" text, "savedAt" timestamptz DEFAULT now());
ALTER TABLE "Backup_20261231_OracleDuplicates" ENABLE ROW LEVEL SECURITY;

BEGIN;
SET LOCAL statement_timeout = '60s';
CREATE TEMP TABLE _site (prefix text, site text) ON COMMIT DROP;
INSERT INTO _site VALUES
  ('https://egug.fa.us2.oraclecloud.com/', 'cx_1'), ('https://ertd.fa.us2.oraclecloud.com/', 'CX_1001'), ('https://eswt.fa.us6.oraclecloud.com/', 'CX_1001'),
  ('https://fa-evly-saasfaprod1.fa.ocs.oraclecloud.com/', 'CX_1'), ('https://hcps.fa.us2.oraclecloud.com/', 'CX_1'), ('https://ibmwjb.fa.ocs.oraclecloud.com/', 'CX_1');

CREATE TEMP TABLE _cx ON COMMIT DROP AS
  SELECT p.id, p.url, replace(p.url, '/sites/CX/', '/sites/' || s.site || '/') AS kept_url
  FROM _site s JOIN "ExclusiveJobPosting" p ON p.url LIKE s.prefix || '%' AND p.url LIKE '%/sites/CX/job/%'
  WHERE p."archivedAt" IS NULL;

-- 'duplicate' only where the kept copy is live; 'move' only where nothing is at the kept address. A closed row there leaves the job as it is.
CREATE TEMP TABLE _plan ON COMMIT DROP AS
  SELECT c.id, c.url, c.kept_url, k.id AS kept_id, CASE WHEN k.id IS NULL THEN 'move' WHEN k."archivedAt" IS NULL THEN 'duplicate' ELSE 'leave' END AS action
  FROM _cx c LEFT JOIN "ExclusiveJobPosting" k ON k.url = c.kept_url;

INSERT INTO "Backup_20261231_OracleDuplicates" (id, url, action, "keptId") SELECT id, url, action, kept_id FROM _plan WHERE action <> 'leave' ON CONFLICT DO NOTHING;

UPDATE "ExclusiveJobPosting" p SET "archivedAt" = now(), "closeReason" = 'duplicate', "duplicateOfId" = f.kept_id
  FROM _plan f WHERE p.id = f.id AND f.action = 'duplicate';
UPDATE "ExclusiveJobPosting" p SET url = f.kept_url FROM _plan f WHERE p.id = f.id AND f.action = 'move';

UPDATE "CompanyJobOpening" o SET "closedAt" = now(), "closeReason" = 'duplicate', "updatedAt" = now()
  FROM _plan f WHERE o.url = f.url AND f.action = 'duplicate' AND o."closedAt" IS NULL;
UPDATE "CompanyJobOpening" o SET url = f.kept_url, "updatedAt" = now()
  FROM _plan f WHERE o.url = f.url AND f.action = 'move' AND NOT EXISTS (SELECT 1 FROM "CompanyJobOpening" x WHERE x.url = f.kept_url);
COMMIT;
