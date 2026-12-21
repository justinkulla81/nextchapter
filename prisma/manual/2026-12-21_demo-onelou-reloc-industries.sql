-- One Louisville demo (slug demo-one-louisville-e8d04, isDemo, isSampleData) only: what the demo generator now seeds for a new
-- demo (src/lib/workforce/demo.ts), added to the existing demo without a reseed (a reseed rebuilds its partners and would break the
-- come-home campaign link that names one).
--   - Copperleaf Financial, a fictional member company, pledges to consider people moving to the region (companyId null, so no real
--     employer's public jobs are marked)
--   - two of its jobs for the organization's group only (institutionScopeId set: never on the public board), tagged open to relocators
--   - three tracked industries (health care, transportation and warehousing, manufacturing) so the industry kits show
-- Safe to re-run. Never run it for a real organization: every statement checks isDemo and isSampleData.

DO $$
DECLARE
  org TEXT;
  mc TEXT;
  ep TEXT;
BEGIN
  SELECT id INTO org FROM "Institution" WHERE slug = 'demo-one-louisville-e8d04' AND "isDemo" = true AND "isSampleData" = true;
  IF org IS NULL THEN
    RAISE NOTICE 'demo-one-louisville-e8d04 not found (or not a sample demo): nothing written';
    RETURN;
  END IF;
  SELECT id, "employerProfileId" INTO mc, ep FROM "MemberCompany" WHERE "institutionId" = org AND name = 'Copperleaf Financial' AND "isSampleData" = true;
  IF mc IS NOT NULL AND ep IS NOT NULL THEN
    INSERT INTO "EmployerRelocationPledge" ("id", "institutionId", "memberCompanyId", "companyId", "areaLabel", "pledgedAt", "recordedBy", "recordedByRole", "createdAt", "updatedAt")
    VALUES ('demo_' || md5(org || 'pledge'), org, mc, NULL, 'the Louisville region', NOW() - INTERVAL '10 days', 'demo', 'employer', NOW(), NOW())
    ON CONFLICT ("institutionId", "memberCompanyId") DO NOTHING;

    INSERT INTO "ExclusiveJobPosting" ("id", "title", "companyName", "location", "url", "postingType", "salaryCurrency", "audienceTier", "distribution", "disclosure", "status", "source", "addedBy", "institutionScopeId", "createdAt", "expiresAt")
    SELECT 'demo_' || md5(org || j.t), j.t, 'Copperleaf Financial', 'Louisville, KY', 'https://example.com/careers/demo-one-louisville-e8d04/reloc-' || j.n,
      'direct', 'USD', 'ALL_CANDIDATES', 'OPEN', 'OPEN', 'approved', 'institution_employer', 'employer:' || ep, org, NOW() - (j.d || ' days')::interval, NOW() + INTERVAL '60 days'
    FROM (VALUES ('Senior Financial Analyst', 1, 3), ('Operations Manager', 2, 7)) AS j(t, n, d)
    ON CONFLICT ("id") DO NOTHING;

    INSERT INTO "JobRelocationTag" ("postingId", "tag", "source", "institutionId", "setBy", "createdAt")
    SELECT 'demo_' || md5(org || t), 'open_to_relocators', 'employer', org, 'demo', NOW()
    FROM (VALUES ('Senior Financial Analyst'), ('Operations Manager')) AS x(t)
    ON CONFLICT ("postingId", "tag") DO NOTHING;
  END IF;

  UPDATE "Institution"
     SET "enabledFeatures" = jsonb_set(COALESCE("enabledFeatures", '{}'::jsonb), '{trackedIndustries}', '["62", "48-49", "31-33"]'::jsonb, true)
   WHERE id = org AND COALESCE(jsonb_array_length(CASE WHEN jsonb_typeof("enabledFeatures"->'trackedIndustries') = 'array' THEN "enabledFeatures"->'trackedIndustries' END), 0) = 0;
END $$;
