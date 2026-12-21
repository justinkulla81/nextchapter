-- 2026-12-19: merge the SAP and Swiggy duplicate companies (owner request), applied to production from a session.
-- Same steps as mergeCompanies / mergeOrganizations (src/lib/companies/merge-company.ts, src/lib/crm/merge-organization.ts),
-- done in SQL because the session had no DATABASE_URL. Only WarnNotice, CrmOrganization and one WorkHistoryEntry pointed at the
-- duplicates (checked every column named *companyId / *orgId first).
--
-- SAP  cmv26qaub00ovi306f2mp1d6x  <- SAP SE, SAP Weighs, SAP Considers, SAP Mulls
-- Swiggy cmuzx04kw02xjq2rundx2qnak <- Swiggy Instamart, Swiggy's Instamart, Swiggy's quick commerce arm Instamart
-- SAP Fioneer and SAP IT Business Systeme are separate subsidiaries and stay.
--
-- The duplicates were the same layoff each time (SAP's reported 10,000 cuts, Nov 22; Swiggy Instamart's 340, Nov 26), so the
-- duplicate notices are dismissed and the duplicate leads closed, not moved as live leads.

BEGIN;

CREATE TEMP TABLE m(src_co text, dst_co text, src_org text, dst_org text) ON COMMIT DROP;
INSERT INTO m VALUES
 ('cmv2hgwhi003yq2ld6syr5829','cmv26qaub00ovi306f2mp1d6x','cm24af73a067c143c488482f55060dbec5','cmtx1o6zz004uq2bm8mzp5ph2'),
 ('cmwxtjaol000dl209okg8rgsd','cmv26qaub00ovi306f2mp1d6x','cmwxvortr009ajm085plv0nxm','cmtx1o6zz004uq2bm8mzp5ph2'),
 ('cmwy4939u000jl208zhll6zza','cmv26qaub00ovi306f2mp1d6x','cmwy8kku800e0jq0999juepmz','cmtx1o6zz004uq2bm8mzp5ph2'),
 ('cmx1t5g1f00v9jq08ff7bjpv5','cmv26qaub00ovi306f2mp1d6x','cmx1t5jju00vcjq08onhcsk1t','cmtx1o6zz004uq2bm8mzp5ph2'),
 ('cmwymv0oa00cxjm08hrnkuy4y','cmuzx04kw02xjq2rundx2qnak','cmwymv5z600d1jm08anv2zdsz','cme0f71d42759c4540a1f31afe47e2f84a'),
 ('cmwymuuk000cpjm08w516y72a','cmuzx04kw02xjq2rundx2qnak','cmwymuynf00csjm08lnkxduxr','cme0f71d42759c4540a1f31afe47e2f84a'),
 ('cmwylesyw00kale099pywbh7i','cmuzx04kw02xjq2rundx2qnak','cmwylewvf00kele09g5kiokx7','cme0f71d42759c4540a1f31afe47e2f84a');

-- 1. Layoff notices: one per layoff.
UPDATE "WarnNotice" SET "dismissedAt" = now(), "dismissReason" = 'Duplicate of cmwrzhwoj00a2l609x40i3rls (SAP 10,000 job cuts report, Nov 22)'
 WHERE id = 'cmwy6e7tp001pl208nwwaf2mq' AND "dismissedAt" IS NULL;
UPDATE "WarnNotice" SET "dismissedAt" = now(), "dismissReason" = 'Duplicate of cmwymv0ph00czjm0858e07c4g (Swiggy Instamart 340 jobs, Nov 26)'
 WHERE id = 'cmwz8z4tw000uk2083htpubut' AND "dismissedAt" IS NULL;
-- SAP: nearly every story gives 10,000 (CNBC, MarketWatch, Livemint...); the kept row had no count.
UPDATE "WarnNotice" SET employees = 10000 WHERE id = 'cmwrzhwoj00a2l609x40i3rls' AND employees IS NULL;
-- Swiggy: the kept row (55 stories, NewsBytes) is filed under the company, Instamart as its division.
UPDATE "WarnNotice" SET employer = 'Swiggy', "normalizedEmployer" = 'swiggy', division = 'Instamart' WHERE id = 'cmwymv0ph00czjm0858e07c4g';
UPDATE "LayoffNewsMention" SET "noticeId" = 'cmwrzhwoj00a2l609x40i3rls' WHERE "noticeId" = 'cmwy6e7tp001pl208nwwaf2mq';
UPDATE "LayoffNewsMention" SET "noticeId" = 'cmwymv0ph00czjm0858e07c4g' WHERE "noticeId" = 'cmwz8z4tw000uk2083htpubut';
UPDATE "WarnNotice" w SET "companyId" = m.dst_co FROM m WHERE w."companyId" = m.src_co;
UPDATE "WarnNotice" w SET "promotedOrgId" = m.dst_org FROM m WHERE w."promotedOrgId" = m.src_org;
UPDATE "WarnNotice" SET "promotedOrgId" = 'cme0f71d42759c4540a1f31afe47e2f84a' WHERE id = 'cmwymv0ph00czjm0858e07c4g';

-- 2. CRM: close the duplicate layoff leads and contact tasks, move the rest to the kept organization.
UPDATE "CrmOpportunity" SET outcome = 'LOST', "closedAt" = now(), "lostReason" = 'Duplicate of cmwsx32tg0026l508u339kekm (SAP layoff lead)', "updatedAt" = now()
 WHERE id IN ('cmwymudd3002vjm08xpmngkp0','cmwymud6z002rjm08rmrm4uz8','cmwymuct5002jjm08mkvb1gzp','cmx2x616t002hl3085jdniss4') AND outcome = 'OPEN';
UPDATE "CrmOpportunity" SET outcome = 'LOST', "closedAt" = now(), "lostReason" = 'Duplicate of cmx02a7z0001fl5085hj1wc4j (Swiggy layoff lead)', "updatedAt" = now()
 WHERE id IN ('cmx02a7qq001bl508lhbzc9l5','cmx02a7gt0017l508574yxj45','cmwymuc3x0025jm08cxgzu89w') AND outcome = 'OPEN';
UPDATE "CrmOpportunity" SET title = 'SAP — 10000 roles', "updatedAt" = now() WHERE id = 'cmwsx32tg0026l508u339kekm' AND title = 'SAP — ? roles';
UPDATE "CrmTask" SET status = 'CANCELLED', "completedAt" = now(), notes = concat_ws(E'\n', notes, 'Duplicate company merged into SAP or Swiggy, 2026-12-19.'), "updatedAt" = now()
 WHERE id IN ('cmwxvos0d009ejm08z6c6wstn','cmwy8kl0o00e4jq09vgzqi5qk','cmx1t5jqd00vgjq08gyl88bw6','cmwymv64e00d5jm08u2kooi2x','cmwylex1400kile093kxylorf') AND status = 'OPEN';
UPDATE "CrmOutplacementProfile" SET "headcountAffected" = 10000, "updatedAt" = now() WHERE id = 'cmwsx32sa0024l508k0g14x36' AND "headcountAffected" IS NULL;
UPDATE "CrmOutplacementProfile" SET "announcedAt" = '2026-11-26', "sourceUrl" = (SELECT "sourceUrl" FROM "WarnNotice" WHERE id = 'cmwymv0ph00czjm0858e07c4g'), "updatedAt" = now()
 WHERE id = 'cmx02a7xw001dl508uiv4flrb';
-- One outplacement profile per organization: the kept organization's stays.
DELETE FROM "CrmOutplacementProfile" p USING m WHERE p."orgId" = m.src_org;
UPDATE "CrmOpportunity" x SET "orgId" = m.dst_org FROM m WHERE x."orgId" = m.src_org;
UPDATE "CrmTask" x SET "orgId" = m.dst_org FROM m WHERE x."orgId" = m.src_org;
UPDATE "CrmActivity" x SET "orgId" = m.dst_org FROM m WHERE x."orgId" = m.src_org;
UPDATE "CrmAffiliation" x SET "orgId" = m.dst_org FROM m WHERE x."orgId" = m.src_org;
UPDATE "CrmOrganization" o SET notes = concat_ws(E'\n\n', o.notes, s.merged)
 FROM (SELECT m.dst_org, string_agg('Merged from ' || so.name || ': ' || so.notes, E'\n\n') merged
       FROM m JOIN "CrmOrganization" so ON so.id = m.src_org WHERE so.notes IS NOT NULL GROUP BY m.dst_org) s
 WHERE o.id = s.dst_org;
INSERT INTO "CrmActivity" (id, type, direction, "orgId", subject, body, "loggedByEmail")
SELECT 'cmerge' || substr(md5(m.src_org), 1, 19), 'FIELD_CHANGED', 'INTERNAL', m.dst_org, 'duplicate organization merged',
       so.name || ' was merged into ' || dst.name || '.', 'claude-session'
  FROM m JOIN "CrmOrganization" so ON so.id = m.src_org JOIN "CrmOrganization" dst ON dst.id = m.dst_org;
DELETE FROM "CrmOrganization" o USING m WHERE o.id = m.src_org;

-- 3. Companies: move what is left, keep each old name as an alias of the real company, delete the duplicate.
UPDATE "WorkHistoryEntry" x SET "companyId" = m.dst_co FROM m WHERE x."companyId" = m.src_co;
INSERT INTO "CompanyAlias" (id, "aliasKey", "companyId", status, "createdByEmail")
SELECT 'calias' || substr(md5(c."canonicalNameNormalized"), 1, 19), c."canonicalNameNormalized", m.dst_co, 'CONFIRMED', 'claude-session'
  FROM m JOIN "Company" c ON c.id = m.src_co
ON CONFLICT ("aliasKey", "companyId") DO UPDATE SET status = 'CONFIRMED';
DELETE FROM "Company" c USING m WHERE c.id = m.src_co;

COMMIT;
