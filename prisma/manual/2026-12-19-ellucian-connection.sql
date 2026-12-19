-- Ellucian Ethos connector (src/lib/higher-ed/ellucian/). Additive: one column, one index, one table.
alter table public."InstitutionMember" add column if not exists "ellucianPersonId" text;
create index if not exists "InstitutionMember_institutionId_ellucianPersonId_idx" on public."InstitutionMember"("institutionId", "ellucianPersonId");

create table if not exists public."InstitutionEllucianConnection" (
  "id" text primary key,
  "institutionId" text not null unique references public."Institution"("id") on delete cascade,
  "region" text not null default 'US',
  "system" text not null,
  "apiKey" text not null,
  "personFilter" text,
  "connectedBy" text not null,
  "connectedAt" timestamp(3) not null default current_timestamp,
  "settings" jsonb,
  "cursor" jsonb,
  "status" text not null default 'CONNECTED',
  "lastError" text,
  "lastSyncAt" timestamp(3),
  "lastFullSyncAt" timestamp(3),
  "createdAt" timestamp(3) not null default current_timestamp,
  "updatedAt" timestamp(3) not null
);
alter table public."InstitutionEllucianConnection" enable row level security;
