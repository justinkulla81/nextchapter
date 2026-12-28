-- One Louisville demo (slug demo-one-louisville-e8d04, isDemo, isSampleData) only: its recruiting markets become the three its
-- talent study names, Dallas, Atlanta and Detroit (for the Kentucky Talent Recruitment Grant demo, 2027-01-06), in place of the
-- Dallas, Nashville and Chicago the demo was built with. Cincinnati and Southern Indiana are never a recruiting market or a peer here
-- (the grant's rules); the Indiana counties stay on the board as job locations.
--   - enabledFeatures.trackedMarkets: Dallas 19100, Atlanta 12060, Detroit 19820 (the market tracker, "Recruiting where the
--     layoffs are", the feed's layoffs elsewhere, the reports and the weekly email all read trackedMarketCodes)
--   - profile.metroPeers: the same three, so the peer comparison never suggests a neighbour such as Cincinnati
--   - campaignLinks: "Nashville LinkedIn ad" and "Chicago LinkedIn ad" become "Atlanta LinkedIn ad" and "Detroit LinkedIn ad"
--     (neither old link had a visit or sign-up counted); the Dallas links and the rest are kept as they are
--   - the sample people moving here, and the few sample hires who moved away: Chicago → Dallas, Nashville → Detroit,
--     Charlotte → Atlanta, so every origin is one of the three markets
-- Safe to re-run. Never run it for a real organization: every statement checks isDemo and isSampleData.

DO $$
DECLARE
  org TEXT;
BEGIN
  SELECT id INTO org FROM "Institution" WHERE slug = 'demo-one-louisville-e8d04' AND "isDemo" = true AND "isSampleData" = true;
  IF org IS NULL THEN
    RAISE NOTICE 'demo-one-louisville-e8d04 not found (or not a sample demo): nothing written';
    RETURN;
  END IF;

  UPDATE "Institution"
     SET "enabledFeatures" = jsonb_set(COALESCE("enabledFeatures", '{}'::jsonb), '{trackedMarkets}', '["19100", "12060", "19820"]'::jsonb, true),
         "profile" = jsonb_set(COALESCE("profile", '{}'::jsonb), '{metroPeers}', '["19100", "12060", "19820"]'::jsonb, true)
   WHERE id = org;

  UPDATE "Institution"
     SET "enabledFeatures" = jsonb_set("enabledFeatures", '{campaignLinks}', (
       SELECT COALESCE(jsonb_agg(
         CASE l->>'key'
           WHEN 'nashville-linkedin-ad' THEN jsonb_build_object('key', 'atlanta-linkedin-ad', 'label', 'Atlanta LinkedIn ad', 'market', '12060', 'target', '/rankings/places/compare/louisville-ky-vs-atlanta-ga')
           WHEN 'chicago-linkedin-ad' THEN jsonb_build_object('key', 'detroit-linkedin-ad', 'label', 'Detroit LinkedIn ad', 'market', '19820', 'target', '/rankings/places/compare/louisville-ky-vs-detroit-mi')
           ELSE l
         END ORDER BY n), '[]'::jsonb)
       FROM jsonb_array_elements("enabledFeatures"->'campaignLinks') WITH ORDINALITY AS a(l, n)))
   WHERE id = org AND jsonb_typeof("enabledFeatures"->'campaignLinks') = 'array';

  UPDATE "CandidateProfile" c
     SET "currentCity" = m.city, "currentState" = m.st
    FROM (VALUES ('Chicago', 'IL', 'Dallas', 'TX'), ('Nashville', 'TN', 'Detroit', 'MI'), ('Charlotte', 'NC', 'Atlanta', 'GA')) AS m(fc, fs, city, st)
   WHERE c."userId" LIKE 'demo-demo-one-louisville-e8d04-%' AND c."isSampleData" = true AND c."currentCity" = m.fc AND c."currentState" = m.fs;

  UPDATE "HireOutcome" h
     SET "workCity" = m.city, "workState" = m.st
    FROM "CandidateProfile" c, (VALUES ('Chicago', 'IL', 'Dallas', 'TX'), ('Nashville', 'TN', 'Detroit', 'MI'), ('Charlotte', 'NC', 'Atlanta', 'GA')) AS m(fc, fs, city, st)
   WHERE h."candidateId" = c.id AND c."userId" LIKE 'demo-demo-one-louisville-e8d04-%' AND c."isSampleData" = true
     AND h."workCity" = m.fc AND h."workState" = m.fs;
END $$;
