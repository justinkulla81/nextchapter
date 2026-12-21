-- Google Workspace groups connector (src/lib/higher-ed/google-groups/). Additive: one new table.
create table if not exists public."InstitutionGoogleGroupConnection" (
  "id" text primary key,
  "institutionId" text not null unique references public."Institution"("id") on delete cascade,
  "serviceKey" text not null,
  "serviceAccount" text not null,
  "adminEmail" text not null,
  "groupKey" text not null,
  "groupName" text not null,
  "affiliation" text not null default 'ALUM',
  "connectedBy" text not null,
  "connectedAt" timestamp(3) not null default current_timestamp,
  "status" text not null default 'CONNECTED',
  "lastError" text,
  "lastSyncAt" timestamp(3),
  "createdAt" timestamp(3) not null default current_timestamp,
  "updatedAt" timestamp(3) not null
);
alter table public."InstitutionGoogleGroupConnection" enable row level security;
