-- Applied to production 2026-11-30 (Supabase connector).
-- The Sunday pay-benchmark rebuild (rebuildPayBenchmarks, src/lib/companies/hiring-index.ts) excludes openings whose
-- ExclusiveJobPosting is not full-time. Without this index that check probed the 7 GB table once per opening (~450k probes)
-- and the rebuild passed its 120 s transaction limit (company-hiring-index failed 2026-11-29). With it the planner hash-joins
-- the ~26k non-full-time URLs: the pay_base scan measured 7.7 s. Small (3.4 MB), built without blocking writes.
CREATE INDEX CONCURRENTLY IF NOT EXISTS "ExclusiveJobPosting_not_full_time_url_idx"
  ON "ExclusiveJobPosting" (url)
  WHERE "employmentType" IS NOT NULL AND "employmentType" <> 'full_time';
