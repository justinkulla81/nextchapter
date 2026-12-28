-- 2026-12-20: match the job postings on junk-named companies to their real employers (owner: "Match the junk-name postings to the
-- real employers"). These eight Company rows were left by 2026-12-19-delete-headline-fragment-companies.sql because postings point at
-- them. Each posting's employer was read from its own description:
--   "Corporate" (10): D.R. Horton (4), Houston Methodist (2), AdventHealth, Thorne, Continental Services, and one Workday architect
--                     posting (Sylmar, CA) that names no employer (company left empty).
--   "Super" (3): SuperApp (Greenhouse board "superapp").   "LLoyd" (47): Lloyd Staffing (agency postings, 4 name it).
--   "Inter" (4): Banco Inter (Inter&Co, Miami).            "Heidi" (18): Heidi Health.
--   "Merlin" (4): Merlin Labs (2, Boston) and Merlin Entertainments (2, Texas attractions).
--   "Artificial Intelligence Company" (1): posted by Raydar for an unnamed client, so Raydar.
--   "Commercial/Industrial HVAC" (2, archived): no employer named, company left empty.
--
-- The CRM organizations on them were made by the layoff-news cron from headlines, and their layoffs are not always the postings' employer:
-- the "LLoyd" lead is Lloyd's of London's layoff, the "Super" lead is Superbet's. Each goes to the layoff's employer: into that
-- employer's organization when it has one (the lead and tasks move, or close as duplicates when it already has an open lead), else the
-- junk organization is renamed to it. "Artificial Intelligence" (a WEF survey, not an employer), "Corporate" and the HVAC one are deleted.
-- Derived rows (signals, hiring profile, job-opening mirror) cascade with the company and are rebuilt by their crons.

BEGIN;

-- Postings: id -> real company (NULL: no employer named).
CREATE TEMP TABLE pm(posting text PRIMARY KEY, real_co text) ON COMMIT DROP;
INSERT INTO pm VALUES
  ('cmwm8pbd5019xkz08ms2c5xp8','cmv9tk97r04tgjy06y26c83ro'),('cmw7lfw7o02aljw08xm96g7fk','cmv9tk97r04tgjy06y26c83ro'),
  ('cmwg4foqb06p9l3084wx8soys','cmv9tk97r04tgjy06y26c83ro'),('cmwwfbld80592k0094gs1ilv0','cmv9tk97r04tgjy06y26c83ro'),
  ('cmvk2sw0f02aejv08h57k4en2','cmv84b6in0whhjv06m80b9t83'),('cmx1xrg7h02nola08yy571dpl','cmv9qhwbq0irkkz06hyx9bvxj'),
  ('cmx5w915602u1kt08smva8kfl','cmv83gn9400kkju06b6v8bm4g'),('cmvlz2hmk01onjv09cuj3fncg','cmv83gn9400kkju06b6v8bm4g'),
  ('cmvlw2r7s01utk208at2mals0','cmvafd8gr01lljs06ljmzpfff'),('cmvm1dulm00ozjo08ju8j0esl',NULL),
  ('cmvq2vuvv00bai408cwn2m5r0','cmv2lw9oy00itjp06c77q688m'),('cmvw0mjvt02jsih08nrx1h26i','cmv2lw9oy00itjp06c77q688m'),
  ('cmvlzb23d04pdjv098nj4uwbt','cmvagcodx07gmjy06p8r0glyr'),('cmvw7cjhc0bunjw082158n14z','cmvagcodx07gmjy06p8r0glyr'),
  ('cmwykki8g007mle0969m3eel2','cmv2j2rhg00sxjq06ronfwf7p');
-- Whole-company moves.
INSERT INTO pm SELECT p.id, m.real_co FROM "ExclusiveJobPosting" p JOIN (VALUES
  ('cmvaisbrd009wla06d8bkw0r4','cmxqvmfxx03ltle08b8c0fmcz'),  -- Super -> SuperApp
  ('cmv9tl4wz078ojy06bbijamru','cmv9qhr5c0iebkz06ttd3sfp2'),  -- LLoyd -> Lloyd Staffing
  ('cmvaf7yaq000il206tmu1zcu8','cmvm1ityf01yejm08kjrs8tq5'),  -- Inter -> Banco Inter
  ('cmv84bgyf0x33jv06w9mq2qtt','cmvadmyfj00lrl806qca93izn'),  -- Heidi -> Heidi Health
  ('cmvhe79gq012nl909v6yyc680',NULL)                          -- Commercial/Industrial HVAC -> none
) m(junk, real_co) ON p."companyId" = m.junk;

UPDATE "ExclusiveJobPosting" p SET "companyId" = pm.real_co, "companyName" = COALESCE(c.name, p."companyName")
  FROM pm LEFT JOIN "Company" c ON c.id = pm.real_co WHERE p.id = pm.posting;

-- Companies: junk -> the employer of its CRM layoff (NULL: not an employer).
CREATE TEMP TABLE jm(junk_co text PRIMARY KEY, real_co text) ON COMMIT DROP;
INSERT INTO jm VALUES
  ('cmv84bgyf0x33jv06w9mq2qtt','cmvadmyfj00lrl806qca93izn'),  -- Heidi -> Heidi Health
  ('cmv9tl4wz078ojy06bbijamru','cfix8a32d13bc759b15a8896d'),  -- LLoyd -> Lloyd's of London (the layoff)
  ('cmvaf7yaq000il206tmu1zcu8','cmvm1ityf01yejm08kjrs8tq5'),  -- Inter -> Banco Inter
  ('cmvaisbrd009wla06d8bkw0r4','cfixba161d92a5813018a9846'),  -- Super -> Super Technologies (Superbet) (the layoff)
  ('cmvlzb0bb04fejv092dipn55x','cmv2lw9oy00itjp06c77q688m'),  -- Merlin -> Merlin Labs
  ('cmvk2sqpx022ejv08fag5vg6v',NULL),('cmvhe79gq012nl909v6yyc680',NULL),('cmwykkgcq0058le0961fmax2x',NULL);

CREATE TEMP TABLE jo ON COMMIT DROP AS
  SELECT o.id AS org_id, o."createdAt", o.name AS old_name, jm.real_co FROM "CrmOrganization" o JOIN jm ON jm.junk_co = o."companyId";

CREATE TEMP TABLE tgt ON COMMIT DROP AS
  SELECT r.real_co,
    COALESCE(
      (SELECT o.id FROM "CrmOrganization" o WHERE o."companyId" = r.real_co AND o.id NOT IN (SELECT org_id FROM jo) ORDER BY o."createdAt" LIMIT 1),
      (SELECT o.id FROM "CrmOrganization" o JOIN "Company" c ON c.id = r.real_co WHERE o."canonicalNameNormalized" = c."canonicalNameNormalized" AND o.id NOT IN (SELECT org_id FROM jo) LIMIT 1),
      (SELECT jo.org_id FROM jo WHERE jo.real_co = r.real_co ORDER BY jo."createdAt" LIMIT 1)
    ) AS org_id
  FROM (SELECT DISTINCT real_co FROM jo WHERE real_co IS NOT NULL) r;
ALTER TABLE tgt ADD COLUMN promoted boolean;
UPDATE tgt SET promoted = org_id IN (SELECT org_id FROM jo);

CREATE TEMP TABLE mv ON COMMIT DROP AS
  SELECT jo.org_id AS src, tgt.org_id AS dst, jo.old_name, c.name AS real_name
  FROM jo LEFT JOIN tgt ON tgt.real_co = jo.real_co LEFT JOIN "Company" c ON c.id = jo.real_co WHERE jo.org_id IS DISTINCT FROM tgt.org_id;

-- Renamed junk organizations become the employer's.
UPDATE "CrmOpportunity" x SET title = c.name || substr(x.title, strpos(x.title, ' — ')), "updatedAt" = now()
  FROM tgt JOIN jo ON jo.org_id = tgt.org_id JOIN "Company" c ON c.id = tgt.real_co WHERE tgt.promoted AND x."orgId" = tgt.org_id AND strpos(x.title, ' — ') > 0;
UPDATE "CrmTask" x SET title = replace(x.title, jo.old_name, c.name), "updatedAt" = now()
  FROM tgt JOIN jo ON jo.org_id = tgt.org_id JOIN "Company" c ON c.id = tgt.real_co WHERE tgt.promoted AND x."orgId" = tgt.org_id;
UPDATE "CrmOrganization" o SET name = c.name, "canonicalNameNormalized" = c."canonicalNameNormalized", "companyId" = c.id, "updatedAt" = now()
  FROM tgt JOIN "Company" c ON c.id = tgt.real_co WHERE tgt.promoted AND o.id = tgt.org_id;
UPDATE "CrmOrganization" o SET "companyId" = tgt.real_co FROM tgt WHERE NOT tgt.promoted AND o.id = tgt.org_id AND o."companyId" IS NULL;

-- Merged sources: the lead closes as a duplicate only when the employer already has an open one; otherwise it moves, renamed.
UPDATE "CrmOpportunity" x SET outcome = 'LOST', "closedAt" = now(), "lostReason" = 'Duplicate (junk company "' || mv.old_name || '" merged), 2026-12-20', "updatedAt" = now()
  FROM mv WHERE mv.dst IS NOT NULL AND x."orgId" = mv.src AND x.outcome = 'OPEN'
  AND EXISTS (SELECT 1 FROM "CrmOpportunity" t WHERE t."orgId" = mv.dst AND t.outcome = 'OPEN');
UPDATE "CrmOpportunity" x SET title = mv.real_name || substr(x.title, strpos(x.title, ' — ')), "updatedAt" = now()
  FROM mv WHERE mv.dst IS NOT NULL AND x."orgId" = mv.src AND x.outcome = 'OPEN' AND strpos(x.title, ' — ') > 0;
UPDATE "CrmTask" x SET title = replace(x.title, mv.old_name, mv.real_name), "updatedAt" = now()
  FROM mv WHERE mv.dst IS NOT NULL AND x."orgId" = mv.src;
DELETE FROM "CrmOutplacementProfile" p USING mv WHERE p."orgId" = mv.src AND (mv.dst IS NULL OR EXISTS (SELECT 1 FROM "CrmOutplacementProfile" t WHERE t."orgId" = mv.dst));
UPDATE "CrmOutplacementProfile" p SET "orgId" = mv.dst FROM mv WHERE p."orgId" = mv.src;
DELETE FROM "CrmAffiliation" a USING mv WHERE a."orgId" = mv.src AND mv.dst IS NOT NULL
  AND EXISTS (SELECT 1 FROM "CrmAffiliation" b WHERE b."orgId" = mv.dst AND b."personId" = a."personId" AND b.title IS NOT DISTINCT FROM a.title);
UPDATE "CrmAffiliation" x SET "orgId" = mv.dst FROM mv WHERE mv.dst IS NOT NULL AND x."orgId" = mv.src;
UPDATE "CrmOpportunity" x SET "orgId" = mv.dst FROM mv WHERE mv.dst IS NOT NULL AND x."orgId" = mv.src;
UPDATE "CrmTask" x SET "orgId" = mv.dst FROM mv WHERE mv.dst IS NOT NULL AND x."orgId" = mv.src;
UPDATE "CrmActivity" x SET "orgId" = mv.dst FROM mv WHERE mv.dst IS NOT NULL AND x."orgId" = mv.src;
INSERT INTO "CrmActivity" (id, type, direction, "orgId", subject, body, "loggedByEmail")
  SELECT 'cmerge' || substr(md5(mv.src), 1, 19), 'FIELD_CHANGED', 'INTERNAL', mv.dst, 'duplicate organization merged',
         mv.old_name || ' (a junk company name from a headline) was merged into this organization.', 'claude-session'
  FROM mv WHERE mv.dst IS NOT NULL;
UPDATE "WarnNotice" w SET "promotedOrgId" = mv.dst FROM mv WHERE w."promotedOrgId" = mv.src;

DELETE FROM "CrmOpportunity" x USING mv WHERE mv.dst IS NULL AND x."orgId" = mv.src;
DELETE FROM "CrmTask" x USING mv WHERE mv.dst IS NULL AND x."orgId" = mv.src;
DELETE FROM "CrmActivity" x USING mv WHERE mv.dst IS NULL AND x."orgId" = mv.src;
DELETE FROM "CrmAffiliation" x USING mv WHERE mv.dst IS NULL AND x."orgId" = mv.src;
DELETE FROM "CrmOrganization" o USING mv WHERE o.id = mv.src;

-- Notices: the dismissed "Commercial" duplicate is Boeing's; the WEF survey has no employer.
UPDATE "WarnNotice" SET "companyId" = 'cmuzwfiez029qq2ru3ug9m7u6' WHERE id = 'cmw9l7fw3008rii08cc6820y6';
UPDATE "WarnNotice" w SET "companyId" = jm.real_co FROM jm WHERE w."companyId" = jm.junk_co;
-- Merlin, Inc. SEC filings are Merlin Labs'.
UPDATE "CompanyEvent" SET "companyId" = 'cmv2lw9oy00itjp06c77q688m' WHERE "companyId" = 'cmvlzb0bb04fejv092dipn55x';

-- An alias only where the bare name means one employer in our feeds: not "Super", "Inter", "Merlin", "Corporate", and not "Lloyd"
-- (Lloyd Staffing's postings, Lloyd's of London's layoff).
INSERT INTO "CompanyAlias" (id, "aliasKey", "companyId", status, "createdByEmail") VALUES
  ('calias' || substr(md5('heidi'), 1, 19), 'heidi', 'cmvadmyfj00lrl806qca93izn', 'CONFIRMED', 'claude-session')
  ON CONFLICT ("aliasKey", "companyId") DO NOTHING;

DELETE FROM "Company" c USING jm WHERE c.id = jm.junk_co;

COMMIT;
