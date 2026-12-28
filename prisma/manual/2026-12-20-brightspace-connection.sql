-- D2L Brightspace connector (src/lib/higher-ed/brightspace/). Additive: one new table.
create table if not exists public."InstitutionBrightspaceConnection" (
  "id" text primary key,
  "institutionId" text not null unique references public."Institution"("id") on delete cascade,
  "host" text not null,
  "clientId" text not null,
  "clientSecret" text not null,
  "refreshToken" text,
  "roleName" text not null default 'Student',
  "affiliation" text not null default 'STUDENT',
  "connectedBy" text not null,
  "connectedAt" timestamp(3) not null default current_timestamp,
  "status" text not null default 'PENDING',
  "lastError" text,
  "lastSyncAt" timestamp(3),
  "createdAt" timestamp(3) not null default current_timestamp,
  "updatedAt" timestamp(3) not null
);
alter table public."InstitutionBrightspaceConnection" enable row level security;
