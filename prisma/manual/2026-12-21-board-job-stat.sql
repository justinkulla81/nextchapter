-- Board owner results (src/lib/regions/board-owner-server.ts): per job posted through an organization's region board, its views,
-- Apply clicks and the employer's answer to the one "Filled? Through this board?" email. Additive only; the code is fail-soft until
-- this runs (counts show as not tracked yet, and the follow-up email waits).
CREATE TABLE IF NOT EXISTS "BoardJobStat" (
  "postingId"     TEXT PRIMARY KEY,
  "institutionId" TEXT NOT NULL,
  "views"         INTEGER NOT NULL DEFAULT 0,
  "applyClicks"   INTEGER NOT NULL DEFAULT 0,
  "filledAskedAt" TIMESTAMPTZ(6),
  "filled"        TEXT,
  "viaBoard"      TEXT,
  "answeredAt"    TIMESTAMPTZ(6),
  "createdAt"     TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  "updatedAt"     TIMESTAMPTZ(6) NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "BoardJobStat_institutionId_idx" ON "BoardJobStat" ("institutionId");
ALTER TABLE "BoardJobStat" ENABLE ROW LEVEL SECURITY;
