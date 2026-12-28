-- Constant Contact connector (src/lib/higher-ed/constant-contact/). Additive: one new table.
create table if not exists public."InstitutionConstantContactConnection" (
  "id" text primary key,
  "institutionId" text not null unique references public."Institution"("id") on delete cascade,
  "clientId" text not null,
  "clientSecret" text not null,
  "refreshToken" text,
  "listId" text,
  "listName" text,
  "affiliation" text not null default 'ALUM',
  "connectedBy" text not null,
  "connectedAt" timestamp(3) not null default current_timestamp,
  "status" text not null default 'PENDING',
  "lastError" text,
  "lastSyncAt" timestamp(3),
  "createdAt" timestamp(3) not null default current_timestamp,
  "updatedAt" timestamp(3) not null
);
alter table public."InstitutionConstantContactConnection" enable row level security;
