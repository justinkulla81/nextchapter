-- The org portal's "What's happening" feed and bell (src/lib/notifications/org-notifications.ts), and the small counters behind
-- its milestones (campaign link visits and sign-ups, the daily region job count). Additive only; safe to re-run.
-- Apply by hand before or after the deploy (the code is fail-soft: a missing table reads as an empty feed); never `prisma db push`.
CREATE TABLE IF NOT EXISTS "OrgNotification" (
  "id" TEXT PRIMARY KEY,
  "institutionId" TEXT NOT NULL REFERENCES "Institution"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "kind" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "body" TEXT NOT NULL DEFAULT '',
  "href" TEXT NOT NULL,
  "dedupeKey" TEXT NOT NULL,
  "priority" TEXT NOT NULL DEFAULT 'normal',
  "meta" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "readAt" TIMESTAMP(3),
  "dismissedAt" TIMESTAMP(3)
);
CREATE UNIQUE INDEX IF NOT EXISTS "OrgNotification_institutionId_dedupeKey_key" ON "OrgNotification"("institutionId", "dedupeKey");
CREATE INDEX IF NOT EXISTS "OrgNotification_institutionId_createdAt_idx" ON "OrgNotification"("institutionId", "createdAt" DESC);

CREATE TABLE IF NOT EXISTS "OrgFeedCounter" (
  "institutionId" TEXT NOT NULL REFERENCES "Institution"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "key" TEXT NOT NULL,
  "n" INTEGER NOT NULL DEFAULT 0,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY ("institutionId", "key")
);

ALTER TABLE "OrgNotification" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "OrgFeedCounter" ENABLE ROW LEVEL SECURITY;
