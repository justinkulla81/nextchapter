-- Salesforce Education Cloud connector (src/lib/higher-ed/salesforce/). Additive: one new table.
create table if not exists public."InstitutionSalesforceConnection" (
  "id" text primary key,
  "institutionId" text not null unique references public."Institution"("id") on delete cascade,
  "host" text not null,
  "clientId" text not null,
  "clientSecret" text not null,
  "listViewId" text not null,
  "listViewName" text not null,
  "affiliation" text not null default 'ALUM',
  "connectedBy" text not null,
  "connectedAt" timestamp(3) not null default current_timestamp,
  "status" text not null default 'CONNECTED',
  "lastError" text,
  "lastSyncAt" timestamp(3),
  "createdAt" timestamp(3) not null default current_timestamp,
  "updatedAt" timestamp(3) not null
);
alter table public."InstitutionSalesforceConnection" enable row level security;
