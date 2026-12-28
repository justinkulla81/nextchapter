-- Board visitors (src/lib/regions/board-visits.ts, board-visits-server.ts): one row per region board, day and source, a counter the
-- board's beacon adds one to. No per-visit rows and nothing about the visitor. Read by Reports › Monthly activity ("Board visitors")
-- and its quarterly CSV. Additive only; the code is fail-soft until this runs.
CREATE TABLE IF NOT EXISTS "BoardVisitDay" (
  "regionSlug" TEXT NOT NULL,
  "day"        DATE NOT NULL,
  "source"     TEXT NOT NULL,
  "visits"     INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY ("regionSlug", "day", "source")
);
ALTER TABLE "BoardVisitDay" ENABLE ROW LEVEL SECURITY;
