import 'server-only'
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { memoTtl } from '@/lib/db/heavy'
import { captureServerEvent } from '@/lib/posthog/server'
import { planOf } from '@/lib/plans/entitlements'
import { readPartnerPackage } from './partner-benefits'
import { REGIONAL_PROGRAM_ORG_TYPES } from './program-org-types'
import {
  GROWTH_ACTIVE_DAYS, GROWTH_REACHED_EVENT, growthPathApplies, growthTaskRef, growthThreshold, readGrowthPath,
  type GrowthPathView,
} from './growth-path'

// The growth path's reads and the "threshold reached" step (./growth-path.ts has the rule).
//
// Data use: one aggregate per organization, held 10 minutes per instance. It counts the org's member companies (MemberCompany by
// institutionId, ~1,000 rows at most) and, for each, probes five indexed lookups (its employer postings by the partial
// submittedByEmployerId index, its org-portal postings by postedThroughInstitutionId, its profile and pledge by key, its Get noticed
// flags by memberCompanyId). It returns two integers. A handful of plan page views a day plus the daily cron pass over the few
// chamber and economic development organizations: well under 0.001 GB a day.

type Counts = { members: number; active: number }

async function loadCounts(orgId: string): Promise<Counts | null> {
  const since = new Date(Date.now() - GROWTH_ACTIVE_DAYS * 86_400_000)
  try {
    const rows = await prisma.$queryRaw<{ members: number; active: number }[]>(Prisma.sql`
      WITH mc AS (
        SELECT m."id", m."employerProfileId" AS ep, m."connectedAt"
        FROM "MemberCompany" m
        WHERE m."institutionId" = ${orgId} AND NOT m."isSampleData"
          AND NOT EXISTS (SELECT 1 FROM "EmployerPlanSetting" s WHERE s."memberCompanyId" = m."id" AND s."chamberMember" = false)
      )
      SELECT
        (SELECT count(*) FROM mc)::int AS members,
        (SELECT count(*) FROM mc WHERE
          -- Claimed its profile: connected its hiring login.
          mc."connectedAt" >= ${since}
          -- Posted a job itself: on the NextChapter job board, or through the organization's portal. Jobs read from career sites have neither.
          OR (mc.ep IS NOT NULL AND EXISTS (
            SELECT 1 FROM "ExclusiveJobPosting" j WHERE j."submittedByEmployerId" = mc.ep AND j."source" = 'employer' AND j."createdAt" >= ${since}))
          OR (mc.ep IS NOT NULL AND EXISTS (
            SELECT 1 FROM "ExclusiveJobPosting" j WHERE j."postedThroughInstitutionId" = ${orgId} AND j."addedBy" = 'employer:' || mc.ep AND j."createdAt" >= ${since}))
          -- Edited its company profile (an edit by the organization's own staff does not count).
          OR EXISTS (
            SELECT 1 FROM "MemberCompanyProfile" p WHERE p."memberCompanyId" = mc."id" AND p."updatedAt" >= ${since}
              AND NOT EXISTS (SELECT 1 FROM "InstitutionUser" u WHERE u."institutionId" = ${orgId} AND (u."invitedEmail" = p."updatedBy" OR u."userId" = p."updatedBy")))
          -- Made the relocation pledge itself, still standing.
          OR EXISTS (
            SELECT 1 FROM "EmployerRelocationPledge" r WHERE r."institutionId" = ${orgId} AND r."memberCompanyId" = mc."id"
              AND r."pledgedAt" >= ${since} AND r."withdrawnAt" IS NULL AND r."recordedByRole" = 'employer')
          -- Opened a Dossier shared through Get noticed.
          OR EXISTS (SELECT 1 FROM "ApplicationFlag" f WHERE f."memberCompanyId" = mc."id" AND f."seenAt" >= ${since})
        )::int AS active`)
    return rows[0] ?? null
  } catch (e) {
    console.error('[growth-path] count failed', orgId, e)
    return null
  }
}

/** The org's member and active counts, held 10 minutes per instance. Null when the read failed. */
export const growthCounts = memoTtl(10 * 60_000, (orgId: string) => orgId, loadCounts)

type OrgRow = { id: string; name: string; orgType: string; isDemo: boolean; plan: string | null; enabledFeatures: unknown; crmOrganizationId: string | null }

/** Complete is already on: nothing to unlock. */
const completeOn = (o: OrgRow) => readPartnerPackage(o.enabledFeatures) === 'complete'

/**
 * Record that an organization reached its threshold: set enabledFeatures.growthPath.reachedAt (once, with jsonb_set so nothing else
 * in enabledFeatures is touched), open one admin to-do for NextChapter support (CrmTask, deduped by sourceRef) and send the PostHog
 * event. Never switches Complete on: the contract sets the term. Never throws. Returns whether this call recorded it.
 */
async function recordReached(org: OrgRow, counts: Counts, threshold: number): Promise<boolean> {
  try {
    const now = new Date().toISOString()
    const n = await prisma.$executeRaw(Prisma.sql`
      UPDATE "Institution"
      SET "enabledFeatures" = jsonb_set(
        COALESCE("enabledFeatures", '{}'::jsonb), '{growthPath}',
        COALESCE("enabledFeatures"->'growthPath', '{}'::jsonb) || jsonb_build_object('reachedAt', ${now}::text), true)
      WHERE "id" = ${org.id} AND ("enabledFeatures"->'growthPath'->>'reachedAt') IS NULL`)
    if (n === 0) return false
    await prisma.crmTask
      .create({
        data: {
          title: `Switch Complete on for ${org.name}: ${counts.active} of ${threshold} member employers active`.slice(0, 300),
          notes: [
            `${org.name} reached its growth path threshold (${counts.active} active of ${counts.members} member companies; threshold ${threshold}).`,
            'Switch Complete on in Admin › Higher ed (the organization’s "Complete package" section), for the term in its contract.',
            'The organization’s plan page says "Complete is unlocking. We’ll switch it on within a day."',
            'https://admin.launchyournextchapter.com/support/admin/institutions',
          ].join('\n'),
          kind: 'ADMIN', tierOverride: 'todo', area: null, dueAt: new Date(Date.now() + 86_400_000),
          orgId: org.crmOrganizationId, sourceRef: growthTaskRef(org.id),
        },
      })
      .catch((e) => {
        // P2002: the to-do already exists (sourceRef is unique).
        if ((e as { code?: string }).code !== 'P2002') console.error('[growth-path] to-do failed', org.id, e)
      })
    captureServerEvent(`org:${org.id}`, GROWTH_REACHED_EVENT, { orgId: org.id, active: counts.active, threshold, members: counts.members })
    return true
  } catch (e) {
    console.error('[growth-path] record failed', org.id, e)
    return false
  }
}

/** Whether a real organization's growth path counts: a chamber or economic development org on the paid plan, not a demo, Complete not on yet. */
const tracked = (o: OrgRow) => growthPathApplies(o.orgType) && !o.isDemo && planOf(o.plan) === 'PAID' && !completeOn(o)

/**
 * The plan page's figure for one organization, or null when it does not apply (another org type, Complete already on, the read
 * failed). A demo gets the sample (37 of 50) from the caller. Records the threshold the first time it is reached.
 */
export async function growthPathFor(org: OrgRow): Promise<GrowthPathView | null> {
  if (!tracked(org)) return null
  const counts = await growthCounts(org.id)
  if (!counts) return null
  const setting = readGrowthPath(org.enabledFeatures)
  const threshold = growthThreshold(counts.members, setting)
  const reached = counts.active >= threshold
  if (reached && !setting.reachedAt) await recordReached(org, counts, threshold)
  return { active: counts.active, threshold, unlocking: reached || !!setting.reachedAt, sample: false }
}

/**
 * Daily (in the partner-benefits cron): check every real chamber and economic development organization on the paid plan, so a
 * threshold reached when nobody opens the plan page still reaches support within a day. Rerun-safe: reachedAt and the to-do's
 * sourceRef record it once.
 */
export async function checkGrowthPaths(): Promise<{ checked: number; reached: number }> {
  const orgs = await prisma.institution.findMany({
    where: { orgType: { in: [...REGIONAL_PROGRAM_ORG_TYPES] }, isDemo: false, isSampleData: false },
    select: { id: true, name: true, orgType: true, isDemo: true, plan: true, enabledFeatures: true, crmOrganizationId: true },
    take: 500,
  })
  let checked = 0
  let reached = 0
  for (const o of orgs) {
    const org: OrgRow = { ...o, orgType: String(o.orgType) }
    if (!tracked(org) || readGrowthPath(org.enabledFeatures).reachedAt) continue
    checked++
    const counts = await loadCounts(org.id)
    if (!counts) continue
    const threshold = growthThreshold(counts.members, readGrowthPath(org.enabledFeatures))
    if (counts.active >= threshold && (await recordReached(org, counts, threshold))) reached++
  }
  return { checked, reached }
}
