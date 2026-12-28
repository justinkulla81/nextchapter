-- Hivebrite connector (src/lib/higher-ed/hivebrite/). Additive: one new table.
create table if not exists public."InstitutionHivebriteConnection" (
  "id" text primary key,
  "institutionId" text not null unique references public."Institution"("id") on delete cascade,
  "zone" text not null,
  "clientId" text not null,
  "clientSecret" text not null,
  "members" integer,
  "affiliation" text not null default 'ALUM',
  "connectedBy" text not null,
  "connectedAt" timestamp(3) not null default current_timestamp,
  "status" text not null default 'CONNECTED',
  "lastError" text,
  "lastSyncAt" timestamp(3),
  "syncedThrough" timestamp(3),
  "cursorPage" integer,
  "cursorSince" timestamp(3),
  "passStartedAt" timestamp(3),
  "createdAt" timestamp(3) not null default current_timestamp,
  "updatedAt" timestamp(3) not null
);
alter table public."InstitutionHivebriteConnection" enable row level security;
