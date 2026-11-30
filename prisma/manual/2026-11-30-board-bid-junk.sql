-- BoardBid.junkReason: why a crawled row is not a live solicitation (status JUNK). Additive. Owner approved the clean-up 2026-11-30.
-- The one-time re-classification of existing OPEN rows is applied by scripts/bids/mark-junk.ts (it writes the UPDATEs below
-- from bidJunkReason, so the crawl and the clean-up use the same rules).
ALTER TABLE "BoardBid" ADD COLUMN IF NOT EXISTS "junkReason" TEXT;
