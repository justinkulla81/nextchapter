-- One Louisville demo (slug demo-one-louisville-e8d04, isDemo, isSampleData) only: Settings › Features › Simple view on
-- (src/lib/workforce/simple-view.ts), so the menu leaves out the pages with nothing of the demo's own on them for the Kentucky
-- Talent Recruitment Grant demo (2027-01-06). Adds one key, enabledFeatures.portalFeatures.simpleView = true; every other setting
-- is kept. No real organization named One Louisville existed on 2026-12-24, so none is changed. Safe to re-run.
-- Undo: the same statement with 'false'.

UPDATE "Institution"
   SET "enabledFeatures" = jsonb_set(
         jsonb_set(COALESCE("enabledFeatures", '{}'::jsonb), '{portalFeatures}', COALESCE("enabledFeatures"->'portalFeatures', '{}'::jsonb), true),
         '{portalFeatures,simpleView}', 'true'::jsonb, true)
 WHERE slug = 'demo-one-louisville-e8d04' AND "isDemo" = true AND "isSampleData" = true;
