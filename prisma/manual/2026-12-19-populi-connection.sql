-- Populi connector (src/lib/higher-ed/populi/). Additive: one new table.
create table if not exists public."InstitutionPopuliConnection" (
  "id" text primary key,
  "institutionId" text not null unique references public."Institution"("id") on delete cascade,
  "host" text not null,
  "apiKey" text not null,
  "tagId" text not null,
  "tagName" text not null,
  "connectedBy" text not null,
  "connectedAt" timestamp(3) not null default current_timestamp,
  "status" text not null default 'CONNECTED',
  "lastError" text,
  "lastSyncAt" timestamp(3),
  "createdAt" timestamp(3) not null default current_timestamp,
  "updatedAt" timestamp(3) not null
);
alter table public."InstitutionPopuliConnection" enable row level security;
