-- Moodle connector (src/lib/higher-ed/moodle/). Additive: one new table.
create table if not exists public."InstitutionMoodleConnection" (
  "id" text primary key,
  "institutionId" text not null unique references public."Institution"("id") on delete cascade,
  "baseUrl" text not null,
  "token" text not null,
  "cohortId" text not null,
  "cohortName" text not null,
  "affiliation" text not null default 'ALUM',
  "connectedBy" text not null,
  "connectedAt" timestamp(3) not null default current_timestamp,
  "status" text not null default 'CONNECTED',
  "lastError" text,
  "lastSyncAt" timestamp(3),
  "createdAt" timestamp(3) not null default current_timestamp,
  "updatedAt" timestamp(3) not null
);
alter table public."InstitutionMoodleConnection" enable row level security;
