-- stories@ (src/lib/stories): what people say publicly about a layoff, a search, landing or looking back, emailed in by the owner and
-- kept without anyone's name. Never holds the source text, link or screenshot: those identify the person. CareerStoryPlaybook is the
-- written summary across stories (themes, what to do, what not to do), one row each time it is rebuilt. Additive; safe to re-run.
CREATE TABLE IF NOT EXISTS "CareerStory" (
  "id"             TEXT PRIMARY KEY,
  "gmailMessageId" TEXT NOT NULL,
  "n"              INTEGER NOT NULL DEFAULT 0,
  "stage"          TEXT NOT NULL,
  "title"          TEXT NOT NULL,
  "who"            TEXT NOT NULL,
  "story"          TEXT NOT NULL,
  "outcome"        TEXT,
  "themes"         TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "dos"            TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "donts"          TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "sourceKind"     TEXT NOT NULL,
  "reviewReason"   TEXT,
  "status"         TEXT NOT NULL DEFAULT 'ready',
  "createdAt"      TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS "CareerStory_gmailMessageId_n_key" ON "CareerStory" ("gmailMessageId", "n");
CREATE INDEX IF NOT EXISTS "CareerStory_status_createdAt_idx" ON "CareerStory" ("status", "createdAt");
ALTER TABLE "CareerStory" ENABLE ROW LEVEL SECURITY;
CREATE TABLE IF NOT EXISTS "CareerStoryPlaybook" (
  "id"         TEXT PRIMARY KEY,
  "storyCount" INTEGER NOT NULL,
  "data"       JSONB NOT NULL,
  "createdAt"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS "CareerStoryPlaybook_createdAt_idx" ON "CareerStoryPlaybook" ("createdAt");
ALTER TABLE "CareerStoryPlaybook" ENABLE ROW LEVEL SECURITY;
