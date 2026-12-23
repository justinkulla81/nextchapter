import 'server-only'
import type { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'

/**
 * Bare employer-directory copies (owner-approved CRM cleanup, 2026-12-22). The company-graph sync makes a CRM organization for
 * every directory Company; ~100k of them never get a person, an opportunity or a lead-source link. They stay in the table (other
 * pages join on them) but are left out of the Organizations list, so the list shows leads.
 *
 * Refreshed nightly by the company-graph cron: one set-based update in the database, no rows returned (~126k orgs checked against
 * indexed child tables, a second or two). Same test as prisma/manual/2026-12-22-crm-directory-only.sql.
 */
export async function refreshDirectoryOnly(): Promise<number> {
  return prisma.$executeRaw`
    update "CrmOrganization" o set "directoryOnly" = x.bare
    from (
      select o2.id, (
        o2."companyId" is not null
        and o2."orgTypes" <@ array['EMPLOYER']::"CrmOrgType"[]
        and not o2."hiringClient"
        and not exists (select 1 from "CrmAffiliation" a where a."orgId" = o2.id)
        and not exists (select 1 from "CrmOpportunity" x where x."orgId" = o2.id)
        and not exists (select 1 from "CrmActivity" y where y."orgId" = o2.id)
        and not exists (select 1 from "CrmTask" t where t."orgId" = o2.id)
        and not exists (select 1 from "CrmDeadline" d where d."orgId" = o2.id)
        and not exists (select 1 from "ChamberProspect" c where c."crmOrganizationId" = o2.id)
        and not exists (select 1 from "LocalCollege" l where l."crmOrgId" = o2.id)
        and not exists (select 1 from "CrmInvestorProfile" i where i."orgId" = o2.id)
        and not exists (select 1 from "BoardBid" b where b."orgId" = o2.id)
        and not exists (select 1 from "GeoOrgLead" g where g."crmOrganizationId" = o2.id)
      ) bare
      from "CrmOrganization" o2
    ) x
    where x.id = o.id and o."directoryOnly" is distinct from x.bare`
}

/**
 * Where-clause for lists of leads: leave out bare directory copies. An org that gained a person or an opportunity since the last
 * nightly refresh still shows.
 */
export const notDirectoryOnly: Prisma.CrmOrganizationWhereInput = {
  OR: [{ directoryOnly: false }, { affiliations: { some: {} } }, { opportunities: { some: {} } }],
}
