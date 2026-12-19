-- Slate connector (src/lib/higher-ed/slate/). Additive: two new tables.
create table if not exists public."InstitutionSlateConnection" (
  "id" text primary key,
  "institutionId" text not null unique references public."Institution"("id") on delete cascade,
  "host" text not null,
  "rosterUrl" text not null,
  "giftsUrl" text,
  "importUrl" text,
  "username" text not null,
  "password" text not null,
  "connectedBy" text not null,
  "connectedAt" timestamp(3) not null default current_timestamp,
  "settings" jsonb,
  "status" text not null default 'CONNECTED',
  "lastError" text,
  "lastSyncAt" timestamp(3),
  "createdAt" timestamp(3) not null default current_timestamp,
  "updatedAt" timestamp(3) not null
);

create table if not exists public."InstitutionSlatePush" (
  "id" text primary key,
  "connectionId" text not null references public."InstitutionSlateConnection"("id") on delete cascade,
  "memberId" text not null,
  "rowHash" text not null,
  "updatedAt" timestamp(3) not null
);
create unique index if not exists "InstitutionSlatePush_connectionId_memberId_key" on public."InstitutionSlatePush"("connectionId", "memberId");

alter table public."InstitutionSlateConnection" enable row level security;
alter table public."InstitutionSlatePush" enable row level security;
