-- 2026-12-19: delete the junk company records left by headline fragments (owner: "Delete the other junk company pages like British
-- Gas owner Centrica"). These 75 Company rows were created by the layoff-news reader from a piece of a headline; after the fix in
-- 2026-12-19-headline-fragment-layoffs.sql none has a live layoff, a posting or a work-history entry. Each comes with the CRM organization
-- the layoff news cron made for it (an automatic lead, a "find a contact" task, an outplacement profile and automatic notes).
--
-- real_co is the employer the fragment was about (from the notice it duplicated or was renamed to); NULL means it was not an employer's
-- layoff (a country, a statistic, a person). For a real employer: its CRM organization is kept (or, when it had none, the junk organization
-- is renamed to it), the junk lead and tasks are closed as duplicates, notes and contacts move. For NULL: the automatic CRM records are deleted.
-- Junk companies that have job postings ("Corporate", "Super", "Heidi", "LLoyd"...) are left alone.

BEGIN;

CREATE TEMP TABLE jm(junk_co text PRIMARY KEY, real_co text) ON COMMIT DROP;
INSERT INTO jm VALUES ('cmwu4nolk00bhjs08jv5e06ny',NULL),('cmvrdcits00axl3093vhtn0g1','cmuzve2pn011zq2ruj5dthfrw'),('cmvs32e0j00cjl608s377pa69','cmuzve2pn011zq2ruj5dthfrw'),('cmx4hlkcg008ul608li8x6wmu','cfix4ac449a2908e654e86190'),('cmwotw1ob00bfif081b8koxxs','cfix7928f5136e34ffee6dabd'),('cmwp6qzz000fmjh09gqzz31vu','cfixbda4c15fd3fd1c5029235'),('cmw1hp4ii000ml008o8rlzstr','cmw1rsdad004ljv072mimpwic'),('cmx9scjoy00gll608niyfa3dz','cmv2l60gl0135jm06gsnai9ld'),('cmw9l7fy6008sii08rpzfojse','cmuzwfiez029qq2ru3ug9m7u6'),('cmw9y2asv008vl608ivp17tmq','cmuzwfiez029qq2ru3ug9m7u6'),('cmw9vwr7e000ul80734aasjsk','cmuzwfiez029qq2ru3ug9m7u6'),('cmw9nc4ux000zl608hg05f2mx','cmuzwfiez029qq2ru3ug9m7u6'),('cmw9nca930014l6084v295lg7','cmuzwfiez029qq2ru3ug9m7u6'),('cmwqk29on00b6l508t9sl5xcn',NULL),('cmvsssbdk00dijs08bbad0mjm','cmv84bg8m0x2ljv06he5ulqfw'),('cmvsz829300b5jv08915ka1nh','cmv84bg8m0x2ljv06he5ulqfw'),('cmvsz7wdw00b2jv08jzntcvpq','cmv84bg8m0x2ljv06he5ulqfw'),('cmw4gvjuk000al808t73qtlx1','cmv9qm06i0ldjkz061xwzjxnq'),('cmvpemje600dglb08p37eg5di','cfixfb5a5f4e4f21bd87c9a54'),('cmvr0hyah00aul608ybhwyu46','cfixfb5a5f4e4f21bd87c9a54'),('cmxjbapo200ecjg087e1yhv22',NULL),('cmx4o13b800uvju0828puge4q','cfixc22b82124630d11e2a185'),('cmwotw4zc00bgif081o5t8k32','cmwo6bcac000ll808p7k1r3ik'),('cmwoplskn00vvl008ki8ti9fn','cmwo6bcac000ll808p7k1r3ik'),('cmx6r1dmx000zjx091nzsx0ox','cmuz3y7hd008el706pm65kr95'),('cmvr6x3m600bbkw08mmeeo5j6',NULL),('cmxadskn400dol5093diecggm','cmv2i6qu700p5lb06zu90lhzb'),('cmxdlja3y00c5l208p5ejhgsl','cmv2i6qu700p5lb06zu90lhzb'),('cmw2zaj1w00bbkx07akqph3hx','cmv83ndg708fxju06xfq0upin'),('cmwomsh7300dul0082g1i20fz',NULL),('cmxiwa3t8000ml508uuut7m0j','cfix2cea29db31e5b4005c611'),('cmxp9m9xq000il8086sjbl2bg',NULL),('cmxkv0el10005l908xad5wai6',NULL),('cmvl4b42v00e2l508udw8gw8i','cfixfcd653761fdb37a580487'),('cmx50w1ni009fl809ukwp9vw7',NULL),('cmwacfh1100cajm07ha2mz7lj','cmw9trlvw000ujs08ne8njsna'),('cmwaaxdlp009zl508j69fy4v1','cmw9trlvw000ujs08ne8njsna'),('cmwau7ngc00bjl007rdz5zrpy','cmw9trlvw000ujs08ne8njsna'),('cmwwt3x4s00c5l808tqdd2ilp',NULL),('cmw3xkp800009jp074dysecwr',NULL),('cmwix0p2003p7kz07jk7pk7fu','cfix995c66147c732b4ec7384'),('cmwntgbke0025jh08zwyj8off','cmuz6f2f700aakw06eqa292tc'),('cmwomsd8r00drl0088irepvul','cmwmiash80093jj08isfh1m8s'),('cmwmbvbco0008jq08oawqju7f','cmwmiash80093jj08isfh1m8s'),('cmwtw2su5000wjj08n5wx2eg5',NULL),('cmx827coo00ggjp093dfppjgm','cmv8xu3lv000kjn06br6d3nes'),('cmxd8oaer00ekjp080ygupnr5',NULL),('cmwlfpw46008ql208cr4sn8sh','cfix72e31b9de757a62395885'),('cmwp4m75f00afjh09qgsvg0hi',NULL),('cmwvrzeej00efjq09wpkyadbu',NULL),('cmwwidsbl006wkx083a3fulfa',NULL),('cmwu2i6pu0007js08z65fiwl3',NULL),('cmxhep3co001ojp08up9oln13','cmvagsiz6083njm06ni6glnfk'),('cmxg1efly00ivl508sq5ff6j8','cmvagsiz6083njm06ni6glnfk'),('cmw2sv1ho00byl907dnjl3vzu','cmv2lujtb008sjp06bwye4ad4'),('cmwu6shfs000egw090o9jlgxk','cmwvhy0ok000cjv098ksndh95'),('cmvvatjn8008hl308wtjvk7r3','cmuzwlx5402h2q2ruhlmkeno7'),('cmxhrk21d00f2js09c7mu8zrp','cfixf1786869ce0a37da2fcf7'),('cmx827fp700gjjp099p35ugg1',NULL),('cmww7nxtv001llf0880zbv71c',NULL),('cmx3f0rce00u6l20984iyl3v8',NULL),('cmxg5orae001qjp08oy2iu7ga',NULL),('cmvvh93dq00d5kz09c2j0opyu','cfixe93ef94a16b8c34332986'),('cmxqp23y5009rl90870ggtemo','cmvf83qps00erl808tr1429y8'),('cmwj69sne000elb08eapk3psr',NULL),('cmwub36qu00bzjp09uxdirmbd','cmvw5t8dh04s3jx081u4zv1js'),('cmvifun5200b8l809qolb1sz3',NULL),('cmvsxi9gc0005scbxnj654o8k','cmx63hea40090l308ze78jm63'),('cmwwidquc006rkx08iswja7ea',NULL),('cmvjiff6800e1l509je8gheff',NULL),('cmxd28qzx00byim08tqn81qmp','cmv83iaxn030sju06yt407ze3'),('cmvr6xbah00bpkw08fsw3b97n','cmu31h9im00hssc413t2gbrwd'),('cmxf1140901q9l6087rmwg4pg','cmvfwqt240hkwl309aoytz7lp'),('cmx1hqini00mrjp08h6kz6zzg','cmv26qaub00ovi306f2mp1d6x'),('cmxdf3x1j00cmid0872jpa78u',NULL);

CREATE TEMP TABLE jo ON COMMIT DROP AS
  SELECT o.id AS org_id, o."createdAt", o.name AS old_name, jm.real_co FROM "CrmOrganization" o JOIN jm ON jm.junk_co = o."companyId";

-- The organization each real employer keeps: its own, else one already under its name, else the oldest junk one (renamed below).
CREATE TEMP TABLE tgt ON COMMIT DROP AS
  SELECT r.real_co,
    COALESCE(
      (SELECT o.id FROM "CrmOrganization" o WHERE o."companyId" = r.real_co AND o.id NOT IN (SELECT org_id FROM jo) ORDER BY o."createdAt" LIMIT 1),
      (SELECT o.id FROM "CrmOrganization" o JOIN "Company" c ON c.id = r.real_co WHERE o."canonicalNameNormalized" = c."canonicalNameNormalized" AND o.id NOT IN (SELECT org_id FROM jo) LIMIT 1),
      (SELECT jo.org_id FROM jo WHERE jo.real_co = r.real_co ORDER BY jo."createdAt" LIMIT 1)
    ) AS org_id,
    NOT EXISTS (SELECT 1 FROM "CrmOrganization" o WHERE o."companyId" = r.real_co AND o.id NOT IN (SELECT org_id FROM jo))
      AND NOT EXISTS (SELECT 1 FROM "CrmOrganization" o JOIN "Company" c ON c.id = r.real_co WHERE o."canonicalNameNormalized" = c."canonicalNameNormalized" AND o.id NOT IN (SELECT org_id FROM jo)) AS promoted
  FROM (SELECT DISTINCT real_co FROM jo WHERE real_co IS NOT NULL) r;

-- Source org -> target org (NULL target: not a layoff, deleted).
CREATE TEMP TABLE mv ON COMMIT DROP AS
  SELECT jo.org_id AS src, tgt.org_id AS dst, jo.old_name FROM jo LEFT JOIN tgt ON tgt.real_co = jo.real_co WHERE jo.org_id IS DISTINCT FROM tgt.org_id;

-- A junk organization that becomes the real employer's: real name, linked to the real company, its lead and task renamed.
UPDATE "CrmOpportunity" x SET title = replace(x.title, jo.old_name, c.name), "updatedAt" = now()
  FROM tgt JOIN jo ON jo.org_id = tgt.org_id JOIN "Company" c ON c.id = tgt.real_co WHERE tgt.promoted AND x."orgId" = tgt.org_id;
UPDATE "CrmTask" x SET title = replace(x.title, jo.old_name, c.name), "updatedAt" = now()
  FROM tgt JOIN jo ON jo.org_id = tgt.org_id JOIN "Company" c ON c.id = tgt.real_co WHERE tgt.promoted AND x."orgId" = tgt.org_id;
UPDATE "CrmOrganization" o SET name = c.name, "canonicalNameNormalized" = c."canonicalNameNormalized", "companyId" = c.id, "updatedAt" = now()
  FROM tgt JOIN "Company" c ON c.id = tgt.real_co WHERE tgt.promoted AND o.id = tgt.org_id;
UPDATE "CrmOrganization" o SET "companyId" = tgt.real_co FROM tgt WHERE NOT tgt.promoted AND o.id = tgt.org_id AND o."companyId" IS NULL;

-- Merged sources: the duplicate lead and tasks closed, then everything moves.
UPDATE "CrmOpportunity" x SET outcome = 'LOST', "closedAt" = now(), "lostReason" = 'Duplicate (headline-fragment company "' || mv.old_name || '" merged), 2026-12-19', "updatedAt" = now()
  FROM mv WHERE mv.dst IS NOT NULL AND x."orgId" = mv.src AND x.outcome = 'OPEN';
UPDATE "CrmTask" x SET status = 'CANCELLED', "completedAt" = now(), notes = concat_ws(E'\n', x.notes, 'Duplicate company "' || mv.old_name || '" merged, 2026-12-19.'), "updatedAt" = now()
  FROM mv WHERE mv.dst IS NOT NULL AND x."orgId" = mv.src AND x.status = 'OPEN';
DELETE FROM "CrmOutplacementProfile" p USING mv WHERE p."orgId" = mv.src AND (mv.dst IS NULL OR EXISTS (SELECT 1 FROM "CrmOutplacementProfile" t WHERE t."orgId" = mv.dst));
-- A target with no profile takes one source's (the newest), the rest go.
UPDATE "CrmOutplacementProfile" p SET "orgId" = mv.dst
  FROM mv WHERE p."orgId" = mv.src AND p.id = (SELECT p2.id FROM "CrmOutplacementProfile" p2 JOIN mv m2 ON m2.src = p2."orgId" WHERE m2.dst = mv.dst ORDER BY p2."announcedAt" DESC NULLS LAST LIMIT 1);
DELETE FROM "CrmOutplacementProfile" p USING mv WHERE p."orgId" = mv.src;
DELETE FROM "CrmAffiliation" a USING mv WHERE a."orgId" = mv.src AND mv.dst IS NOT NULL
  AND EXISTS (SELECT 1 FROM "CrmAffiliation" b WHERE b."orgId" = mv.dst AND b."personId" = a."personId" AND b.title IS NOT DISTINCT FROM a.title);
UPDATE "CrmAffiliation" x SET "orgId" = mv.dst FROM mv WHERE mv.dst IS NOT NULL AND x."orgId" = mv.src;
UPDATE "CrmOpportunity" x SET "orgId" = mv.dst FROM mv WHERE mv.dst IS NOT NULL AND x."orgId" = mv.src;
UPDATE "CrmTask" x SET "orgId" = mv.dst FROM mv WHERE mv.dst IS NOT NULL AND x."orgId" = mv.src;
UPDATE "CrmActivity" x SET "orgId" = mv.dst FROM mv WHERE mv.dst IS NOT NULL AND x."orgId" = mv.src;
INSERT INTO "CrmActivity" (id, type, direction, "orgId", subject, body, "loggedByEmail")
  SELECT 'cmerge' || substr(md5(mv.src), 1, 19), 'FIELD_CHANGED', 'INTERNAL', mv.dst, 'duplicate organization merged',
         mv.old_name || ' (a headline fragment) was merged into this organization.', 'claude-session'
  FROM mv WHERE mv.dst IS NOT NULL;
UPDATE "WarnNotice" w SET "promotedOrgId" = mv.dst FROM mv WHERE w."promotedOrgId" = mv.src;

-- Not a layoff: the automatic records go with the organization.
DELETE FROM "CrmOpportunity" x USING mv WHERE mv.dst IS NULL AND x."orgId" = mv.src;
DELETE FROM "CrmTask" x USING mv WHERE mv.dst IS NULL AND x."orgId" = mv.src;
DELETE FROM "CrmActivity" x USING mv WHERE mv.dst IS NULL AND x."orgId" = mv.src;
DELETE FROM "CrmAffiliation" x USING mv WHERE mv.dst IS NULL AND x."orgId" = mv.src;
DELETE FROM "CrmOrganization" o USING mv WHERE o.id = mv.src;

-- Companies: notices follow the real employer (or none), the old name resolves to it, the junk record goes.
UPDATE "WarnNotice" w SET "companyId" = jm.real_co FROM jm WHERE w."companyId" = jm.junk_co;
INSERT INTO "CompanyAlias" (id, "aliasKey", "companyId", status, "createdByEmail")
  SELECT 'calias' || substr(md5(c."canonicalNameNormalized"), 1, 19), c."canonicalNameNormalized", jm.real_co, 'CONFIRMED', 'claude-session'
  FROM jm JOIN "Company" c ON c.id = jm.junk_co WHERE jm.real_co IS NOT NULL
  ON CONFLICT ("aliasKey", "companyId") DO NOTHING;
DELETE FROM "Company" c USING jm WHERE c.id = jm.junk_co;

COMMIT;
