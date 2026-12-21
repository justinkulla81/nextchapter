-- Reach / Raise (Dynamics 365 Dataverse) connector (src/lib/higher-ed/dataverse/). Additive: one new table.
create table if not exists public."InstitutionDataverseConnection" (
  "id" text primary key,
  "institutionId" text not null unique references public."Institution"("id") on delete cascade,
  "product" text not null default 'REACH',
  "envUrl" text not null,
  "tenantId" text not null,
  "clientId" text not null,
  "clientSecret" text not null,
  "viewId" text not null,
  "viewName" text not null,
  "connectedBy" text not null,
  "connectedAt" timestamp(3) not null default current_timestamp,
  "status" text not null default 'CONNECTED',
  "lastError" text,
  "lastSyncAt" timestamp(3),
  "createdAt" timestamp(3) not null default current_timestamp,
  "updatedAt" timestamp(3) not null
);
alter table public."InstitutionDataverseConnection" enable row level security;
