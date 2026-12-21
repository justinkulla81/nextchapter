-- The One Louisville demo's "What's happening" feed on day one (demo org only: slug demo-one-louisville-e8d04, a fictional demo
-- workspace). Run after prisma/manual/2026-12-21_org_notification.sql. Safe to re-run: every item has a dedupeKey and
-- ON CONFLICT DO NOTHING, and the campaign links are only added when the demo has none.
--
-- What is real and what is sample:
--   - layoffs: real WARN notices in the demo's region counties (KY) and the Louisville metro's Indiana counties, last 75 days
--   - funding: real open grants (FundingOpportunity) an economic development organization in Kentucky could apply for
--   - jobs: today's real count of live postings in Louisville, KY
--   - campaign links: five links written to enabledFeatures.campaignLinks with jsonb_set (other settings untouched)
--   - campaign visits and sign-ups, and the one sign-up: SAMPLE, marked meta.sample = true (the feed shows a "Sample" tag).
--     Never run this for a real organization.
-- Reads: ~20 narrow WarnNotice rows, ~10 FundingOpportunity rows, one count over Louisville postings. Run it once with the
-- Supabase connector (or psql). It is one DO block, so it runs whole or not at all.

DO $$
DECLARE
  org TEXT;
BEGIN
  SELECT id INTO org FROM "Institution" WHERE slug = 'demo-one-louisville-e8d04' AND "isDemo" = true;
  IF org IS NULL THEN
    RAISE NOTICE 'demo-one-louisville-e8d04 not found (or not a demo): nothing written';
    RETURN;
  END IF;

  -- Campaign links: one per market, one event, "Lou Misses You". Only when the demo has none yet.
  IF (SELECT COALESCE(jsonb_array_length(CASE WHEN jsonb_typeof("enabledFeatures"->'campaignLinks') = 'array' THEN "enabledFeatures"->'campaignLinks' END), 0) FROM "Institution" WHERE id = org) = 0 THEN
    UPDATE "Institution" SET "enabledFeatures" = jsonb_set(COALESCE("enabledFeatures", '{}'::jsonb), '{campaignLinks}', jsonb_build_array(
      jsonb_build_object('key', 'dallas-linkedin-ad', 'label', 'Dallas LinkedIn ad', 'market', '19100', 'target', '/rankings/places/compare/louisville-ky-vs-dallas-tx'),
      jsonb_build_object('key', 'nashville-linkedin-ad', 'label', 'Nashville LinkedIn ad', 'market', '34980', 'target', '/rankings/places/compare/louisville-ky-vs-nashville-tn'),
      jsonb_build_object('key', 'chicago-linkedin-ad', 'label', 'Chicago LinkedIn ad', 'market', '16980', 'target', '/rankings/places/compare/louisville-ky-vs-chicago-il'),
      jsonb_build_object('key', 'bourbon-night-dallas', 'label', 'Bourbon night, Dallas', 'market', '19100', 'target', '/events/e/demo-one-louisville-e8d04/bourbon-night-dallas', 'event', jsonb_build_object('date', '2027-01-21', 'place', 'Dallas, TX')),
      jsonb_build_object('key', 'lou-misses-you', 'label', 'Lou Misses You', 'market', NULL, 'target', '/jobs?loc=Louisville%2C%20KY')
    ), true) WHERE id = org;
  END IF;

  -- Layoffs in the region (real notices).
  INSERT INTO "OrgNotification" ("id", "institutionId", "kind", "title", "body", "href", "dedupeKey", "priority", "meta", "createdAt")
  SELECT 'demo_' || md5(org || n.id), org, 'layoff',
    left(COALESCE(c.name, n.employer) || ': ' || COALESCE(n.employees::text || CASE WHEN n.employees = 1 THEN ' job cut' ELSE ' jobs cut' END, 'Job cuts')
      || COALESCE(' in ' || regexp_replace(n.county, '\s+county$', '', 'i') || ' County, ' || n.state, ' in ' || n.state), 160),
    CASE WHEN n.state = 'KY' THEN 'In your region.' ELSE 'In the Louisville metro.' END
      || COALESCE(' Filed ' || to_char(n."noticeDate", 'YYYY-MM-DD') || '.', '') || ' Plan the rapid response and reach the people affected.',
    '/hub/layoffs', 'layoff:' || n.id, 'action', jsonb_build_object('noticeId', n.id, 'employees', n.employees, 'via', 'region', 'backfill', true),
    LEAST(n."fetchedAt", NOW())
  FROM "WarnNotice" n
  LEFT JOIN "Company" c ON c.id = n."companyId" AND n."companyMatchStatus" = 'MATCHED'
  WHERE n."dismissedAt" IS NULL
    AND COALESCE(n."noticeDate", n."fetchedAt") > NOW() - INTERVAL '75 days'
    AND (
      (n.state = 'KY' AND lower(regexp_replace(COALESCE(n.county, ''), '\s+county$', '', 'i')) IN ('bullitt', 'henry', 'jefferson', 'oldham', 'shelby', 'spencer', 'trimble'))
      OR (n.state = 'IN' AND lower(regexp_replace(COALESCE(n.county, ''), '\s+county$', '', 'i')) IN ('clark', 'floyd', 'harrison', 'scott', 'washington'))
    )
  ORDER BY COALESCE(n."noticeDate", n."fetchedAt") DESC
  LIMIT 12
  ON CONFLICT ("institutionId", "dedupeKey") DO NOTHING;

  -- Funding an economic development organization in Kentucky could apply for (real open grants).
  INSERT INTO "OrgNotification" ("id", "institutionId", "kind", "title", "body", "href", "dedupeKey", "priority", "meta", "createdAt")
  SELECT 'demo_' || md5(org || f.id), org, 'funding', left('New funding: ' || f.title, 160),
    left('You could apply or partner. ' || f.agency
      || COALESCE(' · up to $' || CASE WHEN f."awardCeiling" >= 1000000 THEN round((f."awardCeiling" / 1000000.0)::numeric, 1)::text || 'M' ELSE round((f."awardCeiling" / 1000.0)::numeric)::text || 'K' END, '')
      || COALESCE(' · closes ' || to_char(f."closesAt", 'YYYY-MM-DD'), '') || '.', 300),
    '/workforce-hub/grantlist', 'funding:' || f.id, 'normal', jsonb_build_object('opportunityId', f.id, 'backfill', true),
    GREATEST(COALESCE(f."postedAt", NOW() - INTERVAL '3 days'), NOW() - INTERVAL '13 days')
  FROM "FundingOpportunity" f
  WHERE f.audience = 'CUSTOMERS' AND (f."closesAt" IS NULL OR f."closesAt" >= NOW())
    AND f.eligibility::text <> 'NOT_ELIGIBLE'
    AND (cardinality(f.states) = 0 OR 'KY' = ANY(f.states))
    AND (f."applicantKinds"::text[] && ARRAY['LOCAL_GOV', 'STATE_GOV', 'NONPROFIT', 'UNRESTRICTED'])
  ORDER BY f."postedAt" DESC NULLS LAST
  LIMIT 4
  ON CONFLICT ("institutionId", "dedupeKey") DO NOTHING;

  -- Today's open jobs in Louisville (real count).
  INSERT INTO "OrgNotification" ("id", "institutionId", "kind", "title", "body", "href", "dedupeKey", "priority", "meta", "createdAt")
  SELECT 'demo_' || md5(org || 'jobs' || CURRENT_DATE::text), org, 'jobs_count',
    to_char(j.n, 'FM999,999,999') || ' open jobs in Louisville',
    'On the job board today, from employers’ own career sites. We will tell you how it moves each day.',
    '/hub/regionjobs', 'jobs:' || to_char(CURRENT_DATE, 'YYYY-MM-DD'), 'normal', jsonb_build_object('count', j.n, 'backfill', true), NOW() - INTERVAL '2 hours'
  FROM (
    SELECT COUNT(*)::int AS n FROM "ExclusiveJobPosting"
    WHERE status = 'approved' AND "archivedAt" IS NULL AND "locationState" = 'KY' AND lower("locationCity") = 'louisville'
      AND ("expiresAt" IS NULL OR "expiresAt" > NOW())
  ) j
  WHERE j.n > 0
  ON CONFLICT ("institutionId", "dedupeKey") DO NOTHING;

  -- SAMPLE campaign activity (labeled sample). The counters let the live milestones carry on from here.
  INSERT INTO "OrgNotification" ("id", "institutionId", "kind", "title", "body", "href", "dedupeKey", "priority", "meta", "createdAt")
  VALUES
    ('demo_' || md5(org || 'c1'), org, 'campaign_visit', 'First visit on “Lou Misses You”', 'Your campaign link is working: someone opened it.', '/workforce-hub/board?r=campaign', 'campaign:lou-misses-you:visit:1', 'normal', '{"campaignLink":"lou-misses-you","count":1,"sample":true}', NOW() - INTERVAL '6 days'),
    ('demo_' || md5(org || 'c2'), org, 'campaign_visit', '“Lou Misses You” reached 50 visits', 'Visits counted on your campaign link (crawlers and link previews are not counted).', '/workforce-hub/board?r=campaign', 'campaign:lou-misses-you:visit:50', 'normal', '{"campaignLink":"lou-misses-you","count":50,"sample":true}', NOW() - INTERVAL '2 days'),
    ('demo_' || md5(org || 'c3'), org, 'campaign_visit', 'First visit on “Dallas LinkedIn ad”', 'Your campaign link is working: someone opened it.', '/workforce-hub/board?r=campaign', 'campaign:dallas-linkedin-ad:visit:1', 'normal', '{"campaignLink":"dallas-linkedin-ad","count":1,"sample":true}', NOW() - INTERVAL '4 days'),
    ('demo_' || md5(org || 'c4'), org, 'campaign_visit', '“Dallas LinkedIn ad” reached 10 visits', 'Visits counted on your campaign link (crawlers and link previews are not counted).', '/workforce-hub/board?r=campaign', 'campaign:dallas-linkedin-ad:visit:10', 'normal', '{"campaignLink":"dallas-linkedin-ad","count":10,"sample":true}', NOW() - INTERVAL '30 hours'),
    ('demo_' || md5(org || 'c5'), org, 'campaign_signup', 'First sign-up from “Dallas LinkedIn ad”', 'Someone joined through your campaign link.', '/workforce-hub/board?r=campaign', 'campaign:dallas-linkedin-ad:signup:1', 'normal', '{"campaignLink":"dallas-linkedin-ad","count":1,"sample":true}', NOW() - INTERVAL '5 hours'),
    ('demo_' || md5(org || 'c6'), org, 'member_joined', 'A sample sign-up joined', 'Signed up through your campaign link “Dallas LinkedIn ad”. (Sample: this demo has no real sign-ups.)', '/hub/participants', 'member_joined:sample-1', 'normal', '{"campaignLink":"dallas-linkedin-ad","sample":true}', NOW() - INTERVAL '5 hours'),
    ('demo_' || md5(org || 'c7'), org, 'campaign_visit', 'First visit on “Bourbon night, Dallas”', 'Your campaign link is working: someone opened it.', '/workforce-hub/board?r=campaign', 'campaign:bourbon-night-dallas:visit:1', 'normal', '{"campaignLink":"bourbon-night-dallas","count":1,"sample":true}', NOW() - INTERVAL '50 minutes')
  ON CONFLICT ("institutionId", "dedupeKey") DO NOTHING;

  INSERT INTO "OrgFeedCounter" ("institutionId", "key", "n", "updatedAt") VALUES
    (org, 'campaign:lou-misses-you:visits', 57, NOW()),
    (org, 'campaign:dallas-linkedin-ad:visits', 14, NOW()),
    (org, 'campaign:dallas-linkedin-ad:signups', 1, NOW()),
    (org, 'campaign:bourbon-night-dallas:visits', 1, NOW())
  ON CONFLICT ("institutionId", "key") DO NOTHING;
END $$;
