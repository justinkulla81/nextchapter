-- CrmOrganization.directoryOnly: a bare copy of an employer-directory Company (owner-approved CRM cleanup, 2026-12-22).
-- Additive. The ~104k employer organizations made for every Company (company-graph sync) with no person, opportunity, activity,
-- task, deadline or lead-source link stay in the table (other pages join on them) but are left out of the Organizations list.
-- Refreshed nightly by the company-graph cron (src/lib/crm/directory-only.ts), which uses the same test as below.

alter table "CrmOrganization" add column if not exists "directoryOnly" boolean not null default false;
create index if not exists "CrmOrganization_directoryOnly_idx" on "CrmOrganization" ("directoryOnly");

update "CrmOrganization" o set "directoryOnly" = true
where o."companyId" is not null
  and o."orgTypes" <@ array['EMPLOYER']::"CrmOrgType"[]
  and not o."hiringClient"
  and not exists (select 1 from "CrmAffiliation" a where a."orgId" = o.id)
  and not exists (select 1 from "CrmOpportunity" x where x."orgId" = o.id)
  and not exists (select 1 from "CrmActivity" y where y."orgId" = o.id)
  and not exists (select 1 from "CrmTask" t where t."orgId" = o.id)
  and not exists (select 1 from "CrmDeadline" d where d."orgId" = o.id)
  and not exists (select 1 from "ChamberProspect" c where c."crmOrganizationId" = o.id)
  and not exists (select 1 from "LocalCollege" l where l."crmOrgId" = o.id)
  and not exists (select 1 from "CrmInvestorProfile" i where i."orgId" = o.id)
  and not exists (select 1 from "BoardBid" b where b."orgId" = o.id)
  and not exists (select 1 from "GeoOrgLead" g where g."crmOrganizationId" = o.id);
