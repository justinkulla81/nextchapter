-- 2026-12-06: placeholder rows for the University of Louisville and Bellarmine University sales demos (DEMO_TENANTS 'uofl',
-- 'bellarmine'), for the One Louisville talent meeting on Dec 7, 2026. A placeholder is a demo row of sample data with no
-- people: the first visit to https://highered.launchyournextchapter.com/<slug>/guest (or the nightly job) replaces it with
-- the full demo (fillDemoIfEmpty -> resetDemoInstitution). Additive; safe to run twice.
insert into "Institution" (id, slug, name, "orgType", tier, "isDemo", "isSampleData", "updatedAt")
values
  ('demo_placeholder_uofl', 'uofl', 'University of Louisville', 'COLLEGE', 'INSTITUTION', true, true, now()),
  ('demo_placeholder_bellarmine', 'bellarmine', 'Bellarmine University', 'COLLEGE', 'INSTITUTION', true, true, now())
on conflict (slug) do nothing;
