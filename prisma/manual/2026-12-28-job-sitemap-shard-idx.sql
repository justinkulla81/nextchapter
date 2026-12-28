-- The job sitemap files (/jobs/sitemap/N.xml) and the Google and Bing push lists: an index of exactly the jobs they list, with every date
-- they check, so a file is read from the index and not from ~16,000 job rows. The WHERE is PUBLIC_JOB_SITEMAP_SQL
-- (src/lib/jobs/public-job-page-server.ts) word for word; src/test/job-sitemap-index.test.ts fails when they drift. After changing a rule:
-- build this under a new name, deploy, then drop the old one. No length(description) test: it unpacks every description, which took the
-- build past the 2-minute statement limit, and 1,500 bytes already means 200+ characters.
-- 59 MB, built in under a minute. Additive. Applied to production 2026-12-28. Run outside a transaction.
CREATE INDEX CONCURRENTLY IF NOT EXISTS "ExclusiveJobPosting_sitemap_shard_idx" ON "ExclusiveJobPosting" ((hashtext(id) & 15), id)
  INCLUDE ("lastVerifiedAt", "createdAt", "expiresAt", "directListing", "reopenCount", "repostCount", "postedAt", "salaryMin", "payPeriod", level, "postingSignals")
  WHERE
  status = 'approved'
  AND "archivedAt" IS NULL
  AND "closeReason" IS NULL
  AND disclosure = 'OPEN'
  AND distribution = 'OPEN'
  AND "institutionScopeId" IS NULL
  AND "orgScopeId" IS NULL
  AND source IN ('ats_feed', 'admin', 'employer', 'recruiter')
  AND ("employmentType" IS NULL OR "employmentType" NOT IN ('internship', 'co_op', 'coop'))
  AND title !~* '\m(intern|interns|internships?|student trainee)\M'
  AND ("locationCountry" = 'US' OR ("locationCountry" IS NULL AND "locationState" IS NOT NULL))
  AND COALESCE("reopenCount", 0) < 2
  AND COALESCE("repostCount", 0) < 2
  AND (
  "directListing" IS TRUE OR "sourceCategory" = 'employer'
  OR "sourceCategory" IN ('search_firm', 'interim', 'venture', 'pe', 'association', 'accelerator', 'women_board')
  OR ("sourceCategory" IS DISTINCT FROM 'aggregator' AND url ~* '^https?://([a-z0-9-]+\.)*(greenhouse\.io|lever\.co|ashbyhq\.com|myworkdayjobs\.com|smartrecruiters\.com|icims\.com|jobvite\.com|workable\.com|recruitee\.com|breezy\.hr|bamboohr\.com|taleo\.net|ultipro\.com|dayforcehcm\.com|applytojob\.com|teamtailor\.com|pinpointhq\.com|personio\.com|personio\.de|ats\.rippling\.com|comeet\.co|workforcenow\.adp\.com)(:[0-9]+)?([/?#]|$)')
)
  AND octet_length(description) >= 1500;
