-- Member loops for an economic development organization (owner, 2026-12-21; src/lib/workforce/member-loops.ts).
-- Additive only. The code reads both fail-soft: before this runs, the talent exchange reads as "off" for everyone and the
-- household link says it isn't available yet.

-- 1. Talent exchange consent: a participant laid off by a member company lets the other member companies hiring in their
--    field see them first, without their name. Default off: no row means not shared.
ALTER TYPE "InstitutionConsentScope" ADD VALUE IF NOT EXISTS 'TALENT_EXCHANGE';

-- 2. Households: one invite link per participant; the partner who signs up through it joins the household.
CREATE TABLE IF NOT EXISTS "HouseholdLink" (
  "id"              TEXT PRIMARY KEY,
  "institutionId"   TEXT NOT NULL REFERENCES "Institution"("id") ON DELETE CASCADE,
  "inviterMemberId" TEXT NOT NULL REFERENCES "InstitutionMember"("id") ON DELETE CASCADE,
  "token"           TEXT NOT NULL,
  "partnerMemberId" TEXT REFERENCES "InstitutionMember"("id") ON DELETE SET NULL,
  "joinedAt"        TIMESTAMP(3),
  "createdAt"       TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"       TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS "HouseholdLink_inviterMemberId_key" ON "HouseholdLink"("inviterMemberId");
CREATE UNIQUE INDEX IF NOT EXISTS "HouseholdLink_token_key" ON "HouseholdLink"("token");
CREATE UNIQUE INDEX IF NOT EXISTS "HouseholdLink_partnerMemberId_key" ON "HouseholdLink"("partnerMemberId");
CREATE INDEX IF NOT EXISTS "HouseholdLink_institutionId_idx" ON "HouseholdLink"("institutionId");
