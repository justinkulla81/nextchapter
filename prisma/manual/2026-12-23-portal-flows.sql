-- Portal flows (2026-12-23): the campaign "Live since" mark, anonymous-by-default members for chambers and EDOs, and the
-- no-names skills summary for one member employer. Additive only.

-- 1. When a counter was first bumped. A campaign link's visits counter: the first counted visit. Existing rows take the time of
--    their first-visit feed item (dedupeKey campaign:<key>:visit:1) when there is one, else their last update.
ALTER TABLE "OrgFeedCounter" ADD COLUMN IF NOT EXISTS "createdAt" TIMESTAMP(3);
UPDATE "OrgFeedCounter" c
SET "createdAt" = COALESCE(
  (SELECT min(n."createdAt") FROM "OrgNotification" n
    WHERE n."institutionId" = c."institutionId"
      AND c."key" LIKE 'campaign:%:visits'
      AND n."dedupeKey" = regexp_replace(c."key", ':visits$', ':visit:1')),
  c."updatedAt")
WHERE c."createdAt" IS NULL;
ALTER TABLE "OrgFeedCounter" ALTER COLUMN "createdAt" SET DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "OrgFeedCounter" ALTER COLUMN "createdAt" SET NOT NULL;

-- 2. Anonymous by default for people who join a chamber or EDO through a link (src/lib/workforce/member-anonymity.ts).
ALTER TYPE "InstitutionConsentScope" ADD VALUE IF NOT EXISTS 'SHARE_NAME';
ALTER TABLE "InstitutionMember" ADD COLUMN IF NOT EXISTS "joinedVia" TEXT;
ALTER TABLE "InstitutionMember" ADD COLUMN IF NOT EXISTS "anonymous" BOOLEAN NOT NULL DEFAULT false;
CREATE INDEX IF NOT EXISTS "InstitutionMember_institutionId_anonymous_idx" ON "InstitutionMember" ("institutionId") WHERE "anonymous";

-- 3. A skills summary made for one member employer.
ALTER TABLE "PartnerView" ADD COLUMN IF NOT EXISTS "memberCompanyId" TEXT;
