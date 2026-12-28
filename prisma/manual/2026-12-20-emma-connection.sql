-- Emma connector (src/lib/higher-ed/emma/). Additive: one new table.
create table if not exists public."InstitutionEmmaConnection" (
  "id" text primary key,
  "institutionId" text not null unique references public."Institution"("id") on delete cascade,
  "accountId" text not null,
  "publicKey" text not null,
  "privateKey" text not null,
  "groupId" text not null,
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
alter table public."InstitutionEmmaConnection" enable row level security;
