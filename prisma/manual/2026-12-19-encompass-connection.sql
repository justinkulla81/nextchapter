-- Anthology Encompass connector (src/lib/higher-ed/encompass/). Additive: one new table.
create table if not exists public."InstitutionEncompassConnection" (
  "id" text primary key,
  "institutionId" text not null unique references public."Institution"("id") on delete cascade,
  "region" text not null default 'US',
  "login" text not null,
  "password" text not null,
  "columns" jsonb not null,
  "syncedThrough" timestamp(3),
  "connectedBy" text not null,
  "connectedAt" timestamp(3) not null default current_timestamp,
  "status" text not null default 'CONNECTED',
  "lastError" text,
  "lastSyncAt" timestamp(3),
  "createdAt" timestamp(3) not null default current_timestamp,
  "updatedAt" timestamp(3) not null
);
alter table public."InstitutionEncompassConnection" enable row level security;
