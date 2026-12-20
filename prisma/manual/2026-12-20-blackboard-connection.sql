-- Blackboard Learn connector (src/lib/higher-ed/blackboard/). Additive: one new table.
create table if not exists public."InstitutionBlackboardConnection" (
  "id" text primary key,
  "institutionId" text not null unique references public."Institution"("id") on delete cascade,
  "host" text not null,
  "appKey" text not null,
  "appSecret" text not null,
  "roleId" text not null,
  "roleName" text not null,
  "affiliation" text not null default 'ALUM',
  "connectedBy" text not null,
  "connectedAt" timestamp(3) not null default current_timestamp,
  "status" text not null default 'CONNECTED',
  "lastError" text,
  "lastSyncAt" timestamp(3),
  "createdAt" timestamp(3) not null default current_timestamp,
  "updatedAt" timestamp(3) not null
);
alter table public."InstitutionBlackboardConnection" enable row level security;
