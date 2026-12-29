-- The last job list each member was shown (src/lib/jobs/saved-job-list.ts): ids and totals only, one row a member, replaced each time.
-- Find a job shows it at once on a cold server while the board loads. Additive; the page loads as before when the table is missing.
CREATE TABLE IF NOT EXISTS "MemberJobList" (
  "candidateId" text PRIMARY KEY REFERENCES "CandidateProfile"(id) ON DELETE CASCADE,
  "viewKey"     text NOT NULL,
  "savedAt"     timestamptz NOT NULL,
  data          jsonb NOT NULL
);
ALTER TABLE "MemberJobList" ENABLE ROW LEVEL SECURITY;
