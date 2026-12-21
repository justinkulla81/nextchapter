-- InternshipPosting: the town and covered metro its location names (src/lib/internships/geocode.ts), for a metro filter on the
-- student internship board and the org boards. Additive and nullable; the import route writes them fail-soft, so the code runs
-- before or after this. Backfill: npx tsx scripts/internships/backfill-geocode.ts (reads ~5,900 id + location pairs, ~350 KB once).
ALTER TABLE "InternshipPosting" ADD COLUMN IF NOT EXISTS "locationCity" TEXT;
ALTER TABLE "InternshipPosting" ADD COLUMN IF NOT EXISTS "cbsaCode" TEXT;
CREATE INDEX IF NOT EXISTS "InternshipPosting_cbsaCode_idx" ON "InternshipPosting" ("cbsaCode");
