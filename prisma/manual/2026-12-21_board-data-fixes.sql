-- Board and layoff data fixes, 2026-12-21. Applied to production from the session (Supabase connector), in this order.
-- All three fill NULLs only; no non-null value is changed.

-- 1. Region board industries (Louisville: KY + IN live jobs). A posting with no industry takes its employer's Company industry
--    (bucket names only, never 'Other'): 2,681 rows. Then, still empty, the occupation's major group where it belongs to one
--    industry (region-board.ts industryFromSoc): 94 rows. The board snapshot does the same at read time for new postings.
UPDATE "ExclusiveJobPosting" e SET industry = c.industry
FROM "Company" c
WHERE c.id = e."companyId" AND e.industry IS NULL AND e.status = 'approved' AND e."archivedAt" IS NULL AND e."closeReason" IS NULL
  AND e."locationState" IN ('KY', 'IN') AND e."locationCity" IS NOT NULL AND e."lastVerifiedAt" > now() - interval '14 days'
  AND c.industry = ANY (ARRAY['Healthcare & Hospital Systems','Pharmaceuticals & Biotech','Medical Devices','Manufacturing & Industrial',
    'Automotive & Mobility','Aerospace & Defense','Agriculture & Food Production','Consumer Packaged Goods','Transportation & Logistics',
    'Financial Services & Banking','Insurance','Venture Capital & Private Equity','Professional Services & Consulting','Accounting & Audit',
    'Legal Services','Staffing & Human Capital','Technology & Software','Telecommunications','Retail & E-commerce',
    'Hospitality, Travel & Food Service','Construction & Real Estate','Energy & Utilities','Education & EdTech',
    'Government & Public Sector','Non-profit & Social Impact','Media & Entertainment','Advertising, Marketing & PR']);

UPDATE "ExclusiveJobPosting" e SET industry = CASE left(e."socCode", 2)
    WHEN '25' THEN 'Education & EdTech' WHEN '29' THEN 'Healthcare & Hospital Systems' WHEN '31' THEN 'Healthcare & Hospital Systems'
    WHEN '23' THEN 'Legal Services' WHEN '51' THEN 'Manufacturing & Industrial' WHEN '53' THEN 'Transportation & Logistics'
    WHEN '47' THEN 'Construction & Real Estate' END
WHERE e.industry IS NULL AND e.status = 'approved' AND e."archivedAt" IS NULL AND e."closeReason" IS NULL
  AND e."locationState" IN ('KY', 'IN') AND e."locationCity" IS NOT NULL AND e."lastVerifiedAt" > now() - interval '14 days'
  AND left(e."socCode", 2) IN ('25', '29', '31', '23', '51', '53', '47');

-- 2. Indiana WARN notices' county, from the town Indiana files (address), worked out by src/lib/warn/notice-county.ts against
--    GeoPlace: 192 of 222 rows (12 in Clark County, Louisville's region). Lists of towns in several counties, "Statewide" and towns
--    not placed stay NULL. New filings get it in sync.ts (placeNewNotice).
WITH v(addr, county) AS (VALUES
  ('Indianapolis', 'Marion'),
  ('Charlestown', 'Clark'),
  ('Peru', 'Miami'),
  ('South Bend', 'St. Joseph'),
  ('Rensselaer', 'Jasper'),
  ('Plainfield', 'Hendricks'),
  ('Evansville', 'Vanderburgh'),
  ('East Chicago', 'Lake'),
  ('Wheatfield', 'Jasper'),
  ('Elkhart', 'Elkhart'),
  ('Fort Wayne', 'Allen'),
  ('Oakland City', 'Gibson'),
  ('Logansport', 'Cass'),
  ('Richmond', 'Wayne'),
  ('Union City', 'Randolph'),
  ('Berne', 'Adams'),
  ('Greenfield', 'Hancock'),
  ('Huntington', 'Huntington'),
  ('Burns Harbor', 'Porter'),
  ('Muncie', 'Delaware'),
  ('Gas City', 'Grant'),
  ('Goshen', 'Elkhart'),
  ('Bluffton', 'Wells'),
  ('Columbus', 'Bartholomew'),
  ('Valparaiso', 'Porter'),
  ('Crown Point', 'Lake'),
  ('Whitestown', 'Boone'),
  ('Tipton', 'Tipton'),
  ('Avon', 'Hendricks'),
  ('Vincennes', 'Knox'),
  ('Lafayette', 'Tippecanoe'),
  ('Howe', 'LaGrange'),
  ('Lebanon', 'Boone'),
  ('Fishers', 'Hamilton'),
  ('Carmel', 'Hamilton'),
  ('Michigan City', 'LaPorte'),
  ('Bristol', 'Elkhart'),
  ('McCordsville', 'Hancock'),
  ('Kendallville', 'Noble'),
  ('Washington', 'Daviess'),
  ('Hammond', 'Lake'),
  ('Ligonier', 'Noble'),
  ('Greensburg', 'Decatur'),
  ('Jasper', 'Dubois'),
  ('Fairland', 'Shelby'),
  ('Brownsburg', 'Hendricks'),
  ('Batesville', 'Ripley'),
  ('Jeffersonville', 'Clark'),
  ('Decatur', 'Adams'),
  ('Terre Haute', 'Vigo'),
  ('Bloomington', 'Monroe'),
  ('North Vernon', 'Jennings'),
  ('West Lafayette', 'Tippecanoe'),
  ('Merrillville', 'Lake'),
  ('Plymouth', 'Marshall'),
  ('Covington', 'Fountain'),
  ('Anderson', 'Madison'),
  ('Warsaw', 'Kosciusko'),
  ('Walkerton', 'St. Joseph'),
  ('Saint Meinrad', 'Spencer'),
  ('Lawrenceburg', 'Dearborn'),
  ('Winchester', 'Randolph')
)
UPDATE "WarnNotice" w SET county = v.county FROM v WHERE w.state = 'IN' AND w.county IS NULL AND w.address = v.addr;

-- 3. Layoff sector: notices with no naicsSector (old ones the daily pass never reached, or checked before their employer had an
--    industry) get it by the same rule as industry-sector.ts: the filing's NAICS code (531 rows), else the Company industry
--    (1,837 rows). sectorCheckedAt is set only where it was NULL.
WITH c AS (
  SELECT w.id,
    coalesce(substring(btrim(w.industry) from '^(\d{2})\d{0,4}(?!\d)'), substring(w.industry from '(?i)\mNAICS\M\D{0,4}(\d{2})\d{0,4}\M')) AS two,
    co.industry AS ci
  FROM "WarnNotice" w LEFT JOIN "Company" co ON co.id = w."companyId"
  WHERE w."naicsSector" IS NULL
), s AS (
  SELECT id,
    CASE WHEN two IN ('31','32','33') THEN '31-33' WHEN two IN ('44','45') THEN '44-45' WHEN two IN ('48','49') THEN '48-49'
         WHEN two IN ('11','21','22','23','42','51','52','53','54','55','56','61','62','71','72','81','92') THEN two END AS filed,
    CASE ci WHEN 'Technology & Software' THEN '51' WHEN 'Media & Entertainment' THEN '51' WHEN 'Telecommunications' THEN '51'
      WHEN 'Manufacturing & Industrial' THEN '31-33' WHEN 'Consumer Packaged Goods' THEN '31-33' WHEN 'Pharmaceuticals & Biotech' THEN '31-33'
      WHEN 'Medical Devices' THEN '31-33' WHEN 'Aerospace & Defense' THEN '31-33' WHEN 'Automotive & Mobility' THEN '31-33'
      WHEN 'Financial Services & Banking' THEN '52' WHEN 'Insurance' THEN '52' WHEN 'Venture Capital & Private Equity' THEN '52'
      WHEN 'Transportation & Logistics' THEN '48-49' WHEN 'Retail & E-commerce' THEN '44-45' WHEN 'Hospitality, Travel & Food Service' THEN '72'
      WHEN 'Healthcare & Hospital Systems' THEN '62' WHEN 'Professional Services & Consulting' THEN '54' WHEN 'Advertising, Marketing & PR' THEN '54'
      WHEN 'Accounting & Audit' THEN '54' WHEN 'Legal Services' THEN '54' WHEN 'Staffing & Human Capital' THEN '56' WHEN 'Government & Public Sector' THEN '92' END AS comp
  FROM c
)
UPDATE "WarnNotice" w SET "naicsSector" = coalesce(s.filed, s.comp),
  "sectorSource" = CASE WHEN s.filed IS NOT NULL THEN 'filing' ELSE 'company' END,
  "sectorCheckedAt" = coalesce(w."sectorCheckedAt", now())
FROM s WHERE w.id = s.id AND w."naicsSector" IS NULL AND coalesce(s.filed, s.comp) IS NOT NULL;
