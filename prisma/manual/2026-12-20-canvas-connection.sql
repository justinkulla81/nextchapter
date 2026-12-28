-- Canvas LMS connector (src/lib/higher-ed/canvas/). Additive: one new table.
create table if not exists public."InstitutionCanvasConnection" (
  "id" text primary key,
  "institutionId" text not null unique references public."Institution"("id") on delete cascade,
  "host" text not null,
  "clientId" text not null,
  "clientSecret" text not null,
  "refreshToken" text,
  "canvasUser" text,
  "connectedBy" text not null,
  "connectedAt" timestamp(3) not null default current_timestamp,
  "status" text not null default 'PENDING',
  "lastError" text,
  "lastSyncAt" timestamp(3),
  "createdAt" timestamp(3) not null default current_timestamp,
  "updatedAt" timestamp(3) not null
);
alter table public."InstitutionCanvasConnection" enable row level security;
