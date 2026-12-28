-- Chamber of commerce prospect list (owner-approved 2026-12-21). Additive: two new tables, nothing existing is changed.
--
-- ChamberProspect: every local US chamber of commerce in the IRS Exempt Organizations Business Master File (NTEE S41 and
-- 501(c)(6) chambers, src/lib/chambers/classify.ts), plus chambers already in the CRM or filed as a local economic
-- development org that the IRS file does not name the same way. Each row is tied to its county and metro (CBSA), to the
-- economic development orgs in the same metro, and to its CRM organization, and carries a 0-100 lead score with its parts.
-- Refreshed monthly from the IRS file and rescored weekly by the chamber-prospects cron (src/lib/chambers/refresh.ts).
--
-- CountyMigration: each county's domestic and international migration from the Census Bureau's Population Estimates
-- (co-est<year>-alldata.csv), read once a year by the same cron.

create table if not exists "ChamberProspect" (
  id                   text primary key,             -- 'irs-<EIN>', or 'crm-<orgId>' / 'lpo-<LocalPartnerOrg id>' when the IRS file has no match
  source               text not null,                -- IRS | CRM | LOCAL_EDO
  ein                  text unique,
  name                 text not null,
  "nameKey"            text not null,                -- chamberKey(name), compared within a state
  city                 text,
  state                text not null,
  zip                  text,
  scope                text not null default 'LOCAL', -- LOCAL | STATE (a statewide chamber)
  ntee                 text,
  subsection           text,
  revenue              double precision,
  income               double precision,
  assets               double precision,
  "rulingDate"         text,                         -- YYYYMM the IRS recognized the exemption
  "taxPeriod"          text,
  "countyFips"         text,
  cbsa                 text,
  "regionName"         text,                         -- the metro's name, else the county's
  website              text,
  "geoOrgLeadId"       text,
  "crmOrganizationId"  text,
  "competitorBoardId"  text,
  relation             text,                         -- COMBINED (one org is chamber and economic development) | LINKED | STANDALONE
  "combinedEdoId"      text,                         -- the LocalPartnerOrg it is one org with
  "relatedEdoIds"      text[] not null default '{}', -- LocalPartnerOrg (LOCAL_EDO) ids in the same metro, else the same county
  "relatedEdoName"     text,
  "leadScore"          double precision,
  "leadBreakdown"      jsonb,
  "scoredAt"           timestamp(3),
  "leaderName"         text,                         -- president / CEO from the latest e-filed Form 990
  "leaderTitle"        text,
  "leaderSource"       text,
  "contactSearchedAt"  timestamp(3),                 -- when Hunter was asked (never asked twice for one domain)
  "contactDomain"      text,
  "contactOutcome"     text,                         -- deliverable | risky | none | no-domain
  "contactPersonId"    text,
  "hunterCalls"        integer not null default 0,
  "irsSeenAt"          timestamp(3),
  "dismissedAt"        timestamp(3),
  "createdAt"          timestamp(3) not null default now(),
  "updatedAt"          timestamp(3) not null default now()
);

create index if not exists "ChamberProspect_leadScore_idx" on "ChamberProspect" ("leadScore" desc nulls last);
create index if not exists "ChamberProspect_state_idx" on "ChamberProspect" (state);
create index if not exists "ChamberProspect_crmOrganizationId_idx" on "ChamberProspect" ("crmOrganizationId");
create index if not exists "ChamberProspect_cbsa_idx" on "ChamberProspect" (cbsa);

create table if not exists "CountyMigration" (
  fips                 text primary key,
  state                text not null,
  year                 integer not null,
  population           integer,
  "domesticMig"        integer,
  "internationalMig"   integer,
  "updatedAt"          timestamp(3) not null default now()
);
