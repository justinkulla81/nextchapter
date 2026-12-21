-- Regional hiring history (src/lib/regions/hiring-history-server.ts): one compact row per region, month, dimension and key, written by the
-- daily region-hiring-snapshot cron (bundle-data-light). Aggregates only, never posting rows. Additive: a new table, nothing else changes.
--
-- dim: 'region'   key 'white-collar' (the headline), 'all-occupations' (secondary frame, labeled as such), 'not-placed' (open jobs with no
--                 occupation code yet, left out of the white-collar figures)
--      'family'   key a SOC major group ('11' .. '29'), white-collar only
--      'county'   key a county FIPS, white-collar only
--      'employer' key the employer's normalized name, white-collar only, the top 40 by open jobs; 'other' holds the rest
-- A month's row is overwritten by every run in that month (rerun-safe), so a closed month holds its figures as of its last day.
-- Size: ~110 rows a month per region (~80 B each).

CREATE TABLE IF NOT EXISTS "RegionHiringMonth" (
  "regionSlug" text NOT NULL,
  "month"      date NOT NULL,
  "dim"        text NOT NULL,
  "key"        text NOT NULL,
  "label"      text NOT NULL,
  "openJobs"   integer NOT NULL DEFAULT 0,
  "newJobs"    integer NOT NULL DEFAULT 0,
  "medianPay"  integer,
  "payJobs"    integer NOT NULL DEFAULT 0,
  "updatedAt"  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY ("regionSlug", "month", "dim", "key")
);

-- The Talent Hub reads one region's last 24 months: the primary key's leading columns serve it (regionSlug = ?, month >= ?).

-- Server-only table (the app reads it as postgres): no client role reads it through the API.
ALTER TABLE "RegionHiringMonth" ENABLE ROW LEVEL SECURITY;
