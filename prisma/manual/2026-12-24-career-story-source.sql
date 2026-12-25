-- stories@: a fuller profile per story (industry, and details such as role, pay, time out of work, day to day, challenges), and a private
-- record of where it came from. CareerStorySource names the person, so it is shown only on the admin page and never leaves it.
-- Additive; safe to re-run.
ALTER TABLE "CareerStory" ADD COLUMN IF NOT EXISTS "industry" TEXT;
ALTER TABLE "CareerStory" ADD COLUMN IF NOT EXISTS "details" JSONB NOT NULL DEFAULT '{}'::jsonb;
CREATE TABLE IF NOT EXISTS "CareerStorySource" (
  "storyId"      TEXT PRIMARY KEY REFERENCES "CareerStory"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "personName"   TEXT,
  "headline"     TEXT,
  "employer"     TEXT,
  "profileUrl"   TEXT,
  "sourceUrl"    TEXT,
  "rfcMessageId" TEXT,
  "createdAt"    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
ALTER TABLE "CareerStorySource" ENABLE ROW LEVEL SECURITY;
