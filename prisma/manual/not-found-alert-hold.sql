-- 404 alerts held until the next batch deploy (src/lib/not-found/pending-deploy.ts): a page merged into main but not yet
-- deployed is a 404 on the live site until the 01:05 / 13:05 UTC batch, so its alert waits and is checked again after it.
-- One row per held address; rows are deleted when released. Additive only; safe to re-run.
CREATE TABLE IF NOT EXISTS "NotFoundAlertHold" (
  "key" TEXT PRIMARY KEY,
  "host" TEXT NOT NULL,
  "path" TEXT NOT NULL,
  "referrer" TEXT,
  "deploySha" TEXT NOT NULL,
  "reason" TEXT NOT NULL,
  "heldAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS "NotFoundAlertHold_heldAt_idx" ON "NotFoundAlertHold"("heldAt");
