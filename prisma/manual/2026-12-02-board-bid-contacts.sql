-- Board bid contacts (2026-12-02): the named person a workforce board's bid document publishes, filed in the CRM with the bid
-- on their notes (src/lib/bids/bid-contacts.ts). Additive; nullable columns, no rewrite of existing rows.
ALTER TABLE "BoardBid" ADD COLUMN IF NOT EXISTS "contactName" TEXT;
ALTER TABLE "BoardBid" ADD COLUMN IF NOT EXISTS "contactTitle" TEXT;
ALTER TABLE "BoardBid" ADD COLUMN IF NOT EXISTS "contactEmail" TEXT;
ALTER TABLE "BoardBid" ADD COLUMN IF NOT EXISTS "contactPhone" TEXT;
ALTER TABLE "BoardBid" ADD COLUMN IF NOT EXISTS "contactPersonId" TEXT;
ALTER TABLE "BoardBid" ADD COLUMN IF NOT EXISTS "contactsReadAt" TIMESTAMP(3);
