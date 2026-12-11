-- Career-site job pages the competitor-board employer feed read and did not keep, not fetched again for 30 days. Additive.
CREATE TABLE IF NOT EXISTS "CompetitorFeedSkip" (
  "url" TEXT PRIMARY KEY,
  "reason" TEXT NOT NULL,
  "seenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS "CompetitorFeedSkip_seenAt_idx" ON "CompetitorFeedSkip"("seenAt");
