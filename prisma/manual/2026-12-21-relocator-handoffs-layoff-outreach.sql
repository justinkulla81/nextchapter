-- Relocator handoffs (partners and member employers flag people moving to the region; the organization works them) and the
-- organization's rapid response outreach on layoff notices in its region. Additive: two new tables, no change to existing rows.
-- Code reads both fail-soft (an empty list until this is applied).

CREATE TABLE IF NOT EXISTS "RelocatorHandoff" (
  "id"                TEXT PRIMARY KEY,
  "institutionId"     TEXT NOT NULL REFERENCES "Institution"("id") ON DELETE CASCADE,
  "source"            TEXT NOT NULL,
  "sourcePartnerId"   TEXT,
  "sourceCompanyId"   TEXT,
  "sourceName"        TEXT,
  "flaggedBy"         TEXT NOT NULL,
  "name"              TEXT NOT NULL,
  "email"             TEXT,
  "profileUrl"        TEXT,
  "field"             TEXT,
  "movingFrom"        TEXT,
  "timing"            TEXT,
  "note"              TEXT,
  "status"            TEXT NOT NULL DEFAULT 'NEW',
  "memberId"          TEXT,
  "invitedAt"         TIMESTAMP(3),
  "matchedJobs"       JSONB,
  "matchedAt"         TIMESTAMP(3),
  "handedToPartnerId" TEXT,
  "handedAt"          TIMESTAMP(3),
  "handoffNote"       TEXT,
  "partnerAnswer"     TEXT,
  "partnerAnsweredAt" TIMESTAMP(3),
  "log"               JSONB NOT NULL DEFAULT '[]',
  "isSampleData"      BOOLEAN NOT NULL DEFAULT false,
  "createdAt"         TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"         TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS "RelocatorHandoff_institutionId_status_idx" ON "RelocatorHandoff"("institutionId", "status");
CREATE INDEX IF NOT EXISTS "RelocatorHandoff_handedToPartnerId_idx" ON "RelocatorHandoff"("handedToPartnerId");
CREATE INDEX IF NOT EXISTS "RelocatorHandoff_sourcePartnerId_idx" ON "RelocatorHandoff"("sourcePartnerId");
CREATE INDEX IF NOT EXISTS "RelocatorHandoff_sourceCompanyId_idx" ON "RelocatorHandoff"("sourceCompanyId");

CREATE TABLE IF NOT EXISTS "LayoffOutreach" (
  "id"            TEXT PRIMARY KEY,
  "institutionId" TEXT NOT NULL REFERENCES "Institution"("id") ON DELETE CASCADE,
  "warnNoticeId"  TEXT NOT NULL REFERENCES "WarnNotice"("id") ON DELETE CASCADE,
  "kind"          TEXT NOT NULL,
  "contactName"   TEXT,
  "contactTitle"  TEXT,
  "contactEmail"  TEXT,
  "contactPhone"  TEXT,
  "note"          TEXT,
  "shareWithNc"   BOOLEAN NOT NULL DEFAULT false,
  "followUpOn"    TIMESTAMP(3),
  "doneAt"        TIMESTAMP(3),
  "createdBy"     TEXT NOT NULL,
  "createdAt"     TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS "LayoffOutreach_institutionId_warnNoticeId_idx" ON "LayoffOutreach"("institutionId", "warnNoticeId");
CREATE INDEX IF NOT EXISTS "LayoffOutreach_institutionId_kind_doneAt_idx" ON "LayoffOutreach"("institutionId", "kind", "doneAt");
