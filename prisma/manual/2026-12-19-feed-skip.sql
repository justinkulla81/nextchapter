-- Job links a feed fetched and did not keep (outside the US, failed the import screen, no JobPosting data), so the next run does not
-- fetch them again (src/lib/jobs/employer-sitemap-feed.ts). Rows older than 30 days are retried and replaced. Additive: one new table.
create table if not exists public."FeedSkip" (
  "url" text primary key,
  "source" text not null,
  "reason" text not null,
  "at" timestamp(3) not null default current_timestamp
);
alter table public."FeedSkip" enable row level security;
