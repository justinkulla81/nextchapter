-- From the 2026-12-07 weekly db-slow-query-report (cache hit 84.8%). Applied to production 2026-12-07/08 with CONCURRENTLY
-- (no write lock). Additive. Each CREATE/DROP INDEX CONCURRENTLY must run on its own, outside a transaction; the
-- ExclusiveJobPosting build takes ~5 minutes, longer than the 2-minute statement_timeout, so run it in a session with
-- `SET statement_timeout = 0` first.

-- 1. CompanyJobOpening: the employer-page history query (liveHistoryRow in src/lib/seo/employer-insights.ts) read every
--    opening's heap row for "closedAt", and the table was 3% all-visible with ~264k dead rows, so the index-only scan on
--    (companyId, firstSeenAt) fetched the heap too. Vacuumed, autovacuum tightened, and closedAt added to the index.
--    Large employer: main lookup ~300 ms -> ~4 ms, 0 heap fetches.
VACUUM (ANALYZE) "CompanyJobOpening";
ALTER TABLE "CompanyJobOpening" SET (
  autovacuum_vacuum_scale_factor = 0.02,
  autovacuum_vacuum_insert_scale_factor = 0.02,
  autovacuum_analyze_scale_factor = 0.02
);
CREATE INDEX CONCURRENTLY IF NOT EXISTS "CompanyJobOpening_company_cov_idx"
  ON "CompanyJobOpening" ("companyId", "firstSeenAt") INCLUDE ("closedAt");

-- 2. ExclusiveJobPosting: the place pages' top-employers query (src/lib/places/places.ts, src/lib/seo/org-pages.ts; max 63 s,
--    290 ms mean, ~108k calls since 2026-11-12) filtered on expiresAt / createdAt / directListing, which
--    "ExclusiveJobPosting_seo_place_lower_idx" does not carry, so every match went to the heap. Same keys and predicate,
--    wider INCLUDE ("locationCity" too, so Postgres allows an index-only scan on the lower() expression).
--    New York (19,736 rows): 1,703 ms -> 84 ms. Index is 80 MB.
--    It supersedes "ExclusiveJobPosting_seo_place_lower_idx" (2026-10-29-place-city-lower-index.sql, 263 MB), which is
--    still in production. Dropping it frees memory but needs the owner's OK:
--      DROP INDEX CONCURRENTLY IF EXISTS "ExclusiveJobPosting_seo_place_lower_idx";
CREATE INDEX CONCURRENTLY IF NOT EXISTS "ExclusiveJobPosting_seo_place_cov_idx"
  ON "ExclusiveJobPosting" ("locationState", (lower("locationCity")), "lastVerifiedAt" DESC NULLS LAST, id)
  INCLUDE ("companyId", "companyName", title, "locationCity", "expiresAt", "createdAt", "directListing", "reopenCount", "repostCount")
  WHERE status = 'approved'
    AND "archivedAt" IS NULL
    AND "closeReason" IS NULL
    AND disclosure = 'OPEN'
    AND distribution = 'OPEN'
    AND "institutionScopeId" IS NULL
    AND "orgScopeId" IS NULL
    AND source IN ('ats_feed', 'admin', 'employer', 'recruiter')
    AND length(description) >= 200
    AND ("employmentType" IS NULL OR "employmentType" NOT IN ('internship', 'co_op', 'coop'))
    AND title !~* '\m(intern|interns|internships?|student trainee)\M'
    AND ("locationCountry" = 'US' OR ("locationCountry" IS NULL AND "locationState" IS NOT NULL))
    AND COALESCE("reopenCount", 0) < 2
    AND COALESCE("repostCount", 0) < 2;
