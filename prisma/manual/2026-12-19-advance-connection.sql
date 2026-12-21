-- Ellucian CRM Advance connector (src/lib/higher-ed/recruit/, product ADVANCE). Additive: one new table.
create table if not exists public."InstitutionAdvanceConnection" (
  "id" text primary key,
  "institutionId" text not null unique references public."Institution"("id") on delete cascade,
  "auth" text not null default 'ADFS',
  "envUrl" text not null,
  "adfsHost" text,
  "tenantId" text,
  "clientId" text not null,
  "username" text,
  "secret" text not null,
  "viewTable" text not null default 'contact',
  "viewId" text not null,
  "viewName" text not null,
  "affiliation" text not null default 'ALUM',
  "connectedBy" text not null,
  "connectedAt" timestamp(3) not null default current_timestamp,
  "status" text not null default 'CONNECTED',
  "lastError" text,
  "lastSyncAt" timestamp(3),
  "createdAt" timestamp(3) not null default current_timestamp,
  "updatedAt" timestamp(3) not null
);
alter table public."InstitutionAdvanceConnection" enable row level security;
