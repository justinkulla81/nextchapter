-- Jobs filed under the wrong employer: six Oracle career sites were named wrongly by the crawler and the Oracle site lists. The right
-- name is what each career site calls itself. Owner-approved rewrite, 2026-12-31. Live jobs and their opening records only, except
-- DeKalb County, where every row under the DC government is moved. Closed rows of the other five are left as they were.
-- Safe to run again. The old names are in Backup_20261231_OracleEmployers (tbl, id, companyName, companyId).
-- The import keeps them right from now on (src/lib/jobs/board-employer-overrides.ts, oracle-national-boards.ts).

CREATE TABLE IF NOT EXISTS "Backup_20261231_OracleEmployers" (tbl text, id text, "companyName" text, "companyId" text, PRIMARY KEY (tbl, id));
ALTER TABLE "Backup_20261231_OracleEmployers" ENABLE ROW LEVEL SECURITY;

BEGIN;
CREATE TEMP TABLE _site (prefix text, wrong text, name text, cid text) ON COMMIT DROP;
INSERT INTO _site VALUES
  ('https://egug.fa.us2.oraclecloud.com/', 'Kabbage', 'American Express', 'cmuzvx4ap01o2q2ru1a3jywp5'),
  ('https://eswt.fa.us6.oraclecloud.com/', 'University of Cincinnati-Main Campus', 'UC Health', 'cmv83o76e0aieju06cl629flg'),
  ('https://fa-evly-saasfaprod1.fa.ocs.oraclecloud.com/', 'Good Samaritan College of Nursing and Health Science', 'TriHealth', 'cmv83gk2o00f3ju06lfqitbzp'),
  ('https://hcps.fa.us2.oraclecloud.com/', 'Catholic Theological Union', 'Creighton University', 'cmv2kyy8000rojm06u84uf8gl'),
  ('https://ibmwjb.fa.ocs.oraclecloud.com/', 'Brookdale Hospital Medical Center', 'Brookdale Senior Living', 'cmuz3xequ005el706da5x7t58');

CREATE TEMP TABLE _fix ON COMMIT DROP AS
  SELECT p.id, p.url, s.name, s.cid FROM "ExclusiveJobPosting" p JOIN _site s ON p.url LIKE s.prefix || '%' AND p."companyName" = s.wrong
   WHERE p."archivedAt" IS NULL
  UNION ALL
  SELECT id, url, 'DeKalb County Georgia', 'cmvlrohrx047jjw09qqswv31y' FROM "ExclusiveJobPosting"
   WHERE "companyId" = 'cmwgbg8i4008el508bxid3jl1' AND url LIKE 'https://ertd.fa.us2.oraclecloud.com/%';

CREATE TEMP TABLE _open ON COMMIT DROP AS
  SELECT o.id, f.name, f.cid FROM "CompanyJobOpening" o JOIN _fix f ON f.url = o.url WHERE o."companyId" <> f.cid OR o."companyName" <> f.name
  UNION
  SELECT id, 'DeKalb County Georgia', 'cmvlrohrx047jjw09qqswv31y' FROM "CompanyJobOpening"
   WHERE "companyId" = 'cmwgbg8i4008el508bxid3jl1' AND url LIKE 'https://ertd.fa.us2.oraclecloud.com/%';

INSERT INTO "Backup_20261231_OracleEmployers"
  SELECT 'ExclusiveJobPosting', p.id, p."companyName", p."companyId" FROM "ExclusiveJobPosting" p JOIN _fix USING (id)
  UNION ALL SELECT 'CompanyJobOpening', o.id, o."companyName", o."companyId" FROM "CompanyJobOpening" o JOIN _open USING (id)
  ON CONFLICT DO NOTHING;

UPDATE "ExclusiveJobPosting" p SET "companyName" = f.name, "companyId" = f.cid FROM _fix f WHERE p.id = f.id;
UPDATE "CompanyJobOpening" o SET "companyName" = f.name, "companyId" = f.cid FROM _open f WHERE o.id = f.id;
COMMIT;
