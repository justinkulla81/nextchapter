-- Every city's top hiring employers (src/lib/seo/org-pages.ts buildOrgJobStats, read by src/lib/places/places.ts), rebuilt twice a day by
-- the board-figures cron. A city page counted its employers live whenever any spelling of the city was not a big stored city: the
-- heaviest statement on the database (156,287 calls, 42,943 s, 86.7M blocks read from disk in pg_stat_statements on 2026-12-18).
-- One row per state and lowercase city, plus a marker row per state (city '*') whose computedAt says the build ran. Additive; safe to re-run.
CREATE TABLE IF NOT EXISTS "PlaceTopEmployers" (
  "state" TEXT NOT NULL,
  "city" TEXT NOT NULL,
  "employers" JSONB NOT NULL,
  "computedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY ("state", "city")
);

-- The city's open-job counts (total, entry level, no experience needed, AI skills, by function), so a college page's county figures are
-- added up from here instead of scanning the county's jobs. Applied to production 2026-12-28. Additive; safe to re-run.
ALTER TABLE "PlaceTopEmployers" ADD COLUMN IF NOT EXISTS "stats" JSONB;
