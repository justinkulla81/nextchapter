-- Anthology Student connector (src/lib/higher-ed/anthology-student/). Additive: one new table.
create table if not exists public."InstitutionAnthologyStudentConnection" (
  "id" text primary key,
  "institutionId" text not null unique references public."Institution"("id") on delete cascade,
  "apiRoot" text not null,
  "applicationKey" text not null,
  "filter" text not null default '',
  "affiliation" text not null default 'ALUM',
  "connectedBy" text not null,
  "connectedAt" timestamp(3) not null default current_timestamp,
  "status" text not null default 'CONNECTED',
  "lastError" text,
  "lastSyncAt" timestamp(3),
  "createdAt" timestamp(3) not null default current_timestamp,
  "updatedAt" timestamp(3) not null
);
alter table public."InstitutionAnthologyStudentConnection" enable row level security;
