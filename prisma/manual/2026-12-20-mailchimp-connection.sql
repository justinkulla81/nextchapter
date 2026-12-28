-- Mailchimp connector (src/lib/higher-ed/mailchimp/). Additive: one new table.
create table if not exists public."InstitutionMailchimpConnection" (
  "id" text primary key,
  "institutionId" text not null unique references public."Institution"("id") on delete cascade,
  "apiKey" text not null,
  "dataCenter" text not null,
  "listId" text not null,
  "listName" text not null,
  "affiliation" text not null default 'ALUM',
  "connectedBy" text not null,
  "connectedAt" timestamp(3) not null default current_timestamp,
  "status" text not null default 'CONNECTED',
  "lastError" text,
  "lastSyncAt" timestamp(3),
  "createdAt" timestamp(3) not null default current_timestamp,
  "updatedAt" timestamp(3) not null
);
alter table public."InstitutionMailchimpConnection" enable row level security;
