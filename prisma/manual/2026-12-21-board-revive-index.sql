-- Board revive (src/lib/jobs/board-revive.ts): the jobs on Greenhouse, Lever, Ashby, SmartRecruiters and Workday closed for age
-- ('expired', 'aged_out'), by board shard (about 27k rows on 2026-12-21). Without it the hourly read scans every row archived in the
-- last 60 days. Rows leave the index as they are reopened or marked 'expired_checked'. The run's WHERE repeats this predicate word for
-- word, as literals, so the planner can use it.
CREATE INDEX CONCURRENTLY IF NOT EXISTS "ExclusiveJobPosting_board_revive_boards_idx"
  ON "ExclusiveJobPosting" ((hashtext(split_part(url, '/', 3) || '/' || split_part(url, '/', 4)) & 15), "archivedAt")
  WHERE "closeReason" IN ('expired', 'aged_out') AND source = 'ats_feed'
    AND url LIKE ANY (ARRAY['%.greenhouse.io/%', '%jobs.lever.co/%', '%jobs.eu.lever.co/%', '%jobs.ashbyhq.com/%', '%jobs.smartrecruiters.com/%', '%.myworkdayjobs.com/%']);
