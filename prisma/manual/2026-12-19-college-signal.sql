-- Prospect signals for colleges (LocalCollege.id = IPEDS UNITID): AI grants and partnerships,
-- lifetime alumni career promises and career guarantees, enrollment change, operating deficits,
-- program cuts and leadership changes. Loaded by scripts/colleges/load-prospect-signals.ts and read by
-- the weekly college ranking (src/lib/workforce/college-rank.ts). Additive; applied by hand.
CREATE TABLE IF NOT EXISTS "CollegeSignal" (
  "id"         TEXT PRIMARY KEY,
  "collegeId"  TEXT NOT NULL,
  "kind"       TEXT NOT NULL,
  "sourceKey"  TEXT NOT NULL,
  "label"      TEXT NOT NULL,
  "amount"     DOUBLE PRECISION,
  "value"      DOUBLE PRECISION,
  "signalDate" TIMESTAMP(3),
  "sourceUrl"  TEXT,
  "detail"     JSONB,
  "verified"   BOOLEAN NOT NULL DEFAULT false,
  "createdAt"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS "CollegeSignal_collegeId_kind_sourceKey_key" ON "CollegeSignal" ("collegeId", "kind", "sourceKey");
CREATE INDEX IF NOT EXISTS "CollegeSignal_collegeId_idx" ON "CollegeSignal" ("collegeId");
CREATE INDEX IF NOT EXISTS "CollegeSignal_kind_idx" ON "CollegeSignal" ("kind");
