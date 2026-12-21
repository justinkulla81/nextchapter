import 'server-only'
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { memoTtl } from '@/lib/db/heavy'
import { normalizeOrgName } from '@/lib/text/org-name-match'
import type { MemberProfile, ProfileInput } from './member-profile-rules'

// Member company profiles (MemberCompanyProfile, prisma/manual/2026-12-21-member-company-profiles.sql), read and written with raw
// SQL so a database without the table yet answers "no profile" instead of failing. Data use: the employer page reads published
// profiles by companyId (an index lookup that almost always returns nothing, a few hundred bytes when it does), held ten minutes
// per instance; with ~25,000 employer page renders a day that is under 0.01 GB a day. The portal reads one row per view.

type Row = {
  memberCompanyId: string; institutionId: string; companyId: string | null; logoUrl: string | null; about: string | null; whyWorkHere: string | null
  benefits: string[] | null; considersRelocation: boolean; published: boolean; updatedAt: Date | null
}
const toProfile = (r: Row): MemberProfile => ({ ...r, benefits: r.benefits ?? [] })

export async function readMemberProfile(memberCompanyId: string): Promise<MemberProfile | null> {
  try {
    const rows = await prisma.$queryRaw<Row[]>`
      SELECT "memberCompanyId", "institutionId", "companyId", "logoUrl", "about", "whyWorkHere", "benefits", "considersRelocation", "published", "updatedAt"
      FROM "MemberCompanyProfile" WHERE "memberCompanyId" = ${memberCompanyId} LIMIT 1`
    return rows[0] ? toProfile(rows[0]) : null
  } catch {
    return null
  }
}

/** The Company a member company's page sits on: the one with the same normalized name, when there is one. */
async function companyFor(name: string): Promise<{ id: string; canonicalNameNormalized: string } | null> {
  const key = normalizeOrgName(name)
  if (!key) return null
  return prisma.company.findUnique({ where: { canonicalNameNormalized: key }, select: { id: true, canonicalNameNormalized: true } }).catch(() => null)
}

export type SaveResult = { ok: true; companyMatched: boolean; employerPath: string | null } | { ok: false; error: string }

export async function saveMemberProfile(member: { id: string; institutionId: string; name: string }, input: ProfileInput, updatedBy: string): Promise<SaveResult> {
  const company = await companyFor(member.name)
  try {
    await prisma.$executeRaw(Prisma.sql`
      INSERT INTO "MemberCompanyProfile" ("memberCompanyId", "institutionId", "companyId", "logoUrl", "about", "whyWorkHere", "benefits", "considersRelocation", "published", "updatedBy", "updatedAt")
      VALUES (${member.id}, ${member.institutionId}, ${company?.id ?? null}, ${input.logoUrl}, ${input.about}, ${input.whyWorkHere}, ${input.benefits}::text[], ${input.considersRelocation}, ${input.published}, ${updatedBy}, now())
      ON CONFLICT ("memberCompanyId") DO UPDATE SET
        "companyId" = EXCLUDED."companyId", "logoUrl" = EXCLUDED."logoUrl", "about" = EXCLUDED."about", "whyWorkHere" = EXCLUDED."whyWorkHere",
        "benefits" = EXCLUDED."benefits", "considersRelocation" = EXCLUDED."considersRelocation", "published" = EXCLUDED."published",
        "updatedBy" = EXCLUDED."updatedBy", "updatedAt" = now()`)
  } catch (e) {
    console.error('[member-profile] save failed', member.id, e)
    return { ok: false, error: 'Profiles are not switched on yet for your organization. Your text is kept here; try again later or tell your NextChapter contact.' }
  }
  const { employerPath } = await import('@/lib/seo/employer-pages')
  return { ok: true, companyMatched: !!company, employerPath: company ? employerPath(company.canonicalNameNormalized, company.id) : null }
}

export interface PublicMemberProfile extends MemberProfile {
  orgName: string
  orgSlug: string
  orgLogoUrl: string | null
  /** The company's own logo from its hiring account, when the profile has none. */
  employerLogoUrl: string | null
}

/** Published member profiles on a Company's employer page (one per organization it belongs to), held ten minutes per instance. */
export const memberProfilesForCompany = memoTtl(10 * 60_000, (companyId: string) => companyId, async (companyId: string): Promise<PublicMemberProfile[]> => {
  try {
    const rows = await prisma.$queryRaw<(Row & { orgName: string; orgBrand: string | null; orgSlug: string; orgLogoUrl: string | null; employerLogoUrl: string | null })[]>`
      SELECT p."memberCompanyId", p."institutionId", p."companyId", p."logoUrl", p."about", p."whyWorkHere", p."benefits", p."considersRelocation", p."published", p."updatedAt",
        i."name" AS "orgName", i."programBrandName" AS "orgBrand", i."slug" AS "orgSlug", i."logoUrl" AS "orgLogoUrl", e."logoUrl" AS "employerLogoUrl"
      FROM "MemberCompanyProfile" p
      JOIN "Institution" i ON i.id = p."institutionId"
      JOIN "MemberCompany" m ON m.id = p."memberCompanyId"
      LEFT JOIN "EmployerProfile" e ON e.id = m."employerProfileId"
      WHERE p."companyId" = ${companyId} AND p."published" AND i."isDemo" = false
      ORDER BY p."updatedAt" DESC LIMIT 3`
    return rows.map((r) => ({ ...toProfile(r), orgName: r.orgBrand ?? r.orgName, orgSlug: r.orgSlug, orgLogoUrl: r.orgLogoUrl, employerLogoUrl: r.employerLogoUrl }))
  } catch {
    return []
  }
})
