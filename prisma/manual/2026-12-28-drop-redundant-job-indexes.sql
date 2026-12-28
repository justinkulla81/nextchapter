-- Applied to production 2026-12-28 (owner approved). Every update to a job row rewrites its entry in each index, so two that earn nothing go.
-- createdAt alone: (createdAt, status) serves the same reads. (audienceTier, distribution): no query filters on it, last used 2026-11-03.
-- Run each on its own, outside a transaction.
DROP INDEX CONCURRENTLY IF EXISTS "ExclusiveJobPosting_createdAt_idx";
DROP INDEX CONCURRENTLY IF EXISTS "ExclusiveJobPosting_audienceTier_distribution_idx";
-- To put them back:
-- CREATE INDEX CONCURRENTLY "ExclusiveJobPosting_createdAt_idx" ON "ExclusiveJobPosting" ("createdAt");
-- CREATE INDEX CONCURRENTLY "ExclusiveJobPosting_audienceTier_distribution_idx" ON "ExclusiveJobPosting" ("audienceTier", "distribution");
