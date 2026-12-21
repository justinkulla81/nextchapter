-- Holds the bearer token for /api/admin/ops-fetch so Claude sessions can find it without the owner handling keys.
-- RLS on with no policies: only the service role / postgres (the connector) can read it.
create table if not exists "OpsSecret" (
  name text primary key,
  value text not null,
  "createdAt" timestamptz not null default now()
);
alter table "OpsSecret" enable row level security;
