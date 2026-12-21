-- Raiser's Edge NXT connector (SKY API). Additive only.
alter table public."InstitutionMember" add column if not exists "crmSystemId" text;

create table if not exists public."InstitutionCrmConnection" (
  "id" text primary key,
  "institutionId" text not null unique references public."Institution"("id") on delete cascade on update cascade,
  "provider" text not null default 'BLACKBAUD',
  "environmentId" text,
  "environmentName" text,
  "accessToken" text not null,
  "refreshToken" text not null,
  "accessExpiresAt" timestamp(3) not null,
  "refreshExpiresAt" timestamp(3),
  "connectedBy" text not null,
  "connectedAt" timestamp(3) not null default current_timestamp,
  "settings" jsonb,
  "status" text not null default 'CONNECTED',
  "lastError" text,
  "lastSyncAt" timestamp(3),
  "rosterSyncedThrough" timestamp(3),
  "giftsSyncedThrough" timestamp(3),
  "createdAt" timestamp(3) not null default current_timestamp,
  "updatedAt" timestamp(3) not null
);

create table if not exists public."InstitutionCrmPush" (
  "id" text primary key,
  "connectionId" text not null references public."InstitutionCrmConnection"("id") on delete cascade on update cascade,
  "memberId" text not null,
  "careerHash" text,
  "solicitCodeId" text,
  "updatedAt" timestamp(3) not null
);
create unique index if not exists "InstitutionCrmPush_connectionId_memberId_key" on public."InstitutionCrmPush"("connectionId", "memberId");

-- Tokens: no client access. RLS on with no policies, as for the other server-only tables.
alter table public."InstitutionCrmConnection" enable row level security;
alter table public."InstitutionCrmPush" enable row level security;
