-- WARN webhooks: an organization's subscriptions to new WARN notices in its region, and the delivery log
-- (src/lib/warn/webhooks.ts). Plus an index on WarnNotice."fetchedAt" for the hourly "what is new" read.
-- Additive only; safe to re-run. Apply by hand; never plain `prisma db push` on prod.
CREATE TABLE IF NOT EXISTS "WarnWebhookSubscription" (
  "id" TEXT PRIMARY KEY,
  "institutionId" TEXT NOT NULL REFERENCES "Institution"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "url" TEXT NOT NULL,
  "secret" TEXT NOT NULL,
  "areas" JSONB NOT NULL,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "cursorAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdBy" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS "WarnWebhookSubscription_institutionId_idx" ON "WarnWebhookSubscription"("institutionId");
CREATE INDEX IF NOT EXISTS "WarnWebhookSubscription_active_idx" ON "WarnWebhookSubscription"("active");

CREATE TABLE IF NOT EXISTS "WarnWebhookDelivery" (
  "id" TEXT PRIMARY KEY,
  "subscriptionId" TEXT NOT NULL REFERENCES "WarnWebhookSubscription"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "event" TEXT NOT NULL,
  "noticeIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "body" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'PENDING',
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "nextAttemptAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP,
  "lastStatusCode" INTEGER,
  "lastError" TEXT,
  "deliveredAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS "WarnWebhookDelivery_subscriptionId_createdAt_idx" ON "WarnWebhookDelivery"("subscriptionId", "createdAt");
CREATE INDEX IF NOT EXISTS "WarnWebhookDelivery_status_nextAttemptAt_idx" ON "WarnWebhookDelivery"("status", "nextAttemptAt");

ALTER TABLE "WarnWebhookSubscription" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "WarnWebhookDelivery" ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS "WarnNotice_fetchedAt_idx" ON "WarnNotice"("fetchedAt");
