import 'server-only'
import { prisma } from '@/lib/prisma'
import { memoTtl } from '@/lib/db/heavy'
import { getClientIp } from '@/lib/http/client-ip'
import { allowByTarget } from '@/lib/security/rate-limit'
import { regionCountyOf } from './region-board'
import { REGIONS, type RegionConfig } from './regions'
import { regionForOrg } from './region-org'

// Clicks on a region board's jobs, by day, for the state grant report (src/lib/workforce/grant-program.ts): a job opened from the
// board, and an Apply click that sent the visitor to the employer's site (a job with no page of ours, clicked on the board, or the
// Apply button on our job page after arriving from the board, or on a job posted through the board). One row per organization, day
// and job ("BoardJobDay"), with the job's title and county, so the report reads no posting. Nothing about the visitor is stored.
//
// Data use: a counted click is one posting read by primary key (~120 B, held 10 minutes per job) and one ~120 B upsert. One count per
// network, job and kind every 12 hours (the same rule as the board's job beacon). A few hundred a day at most.

const HOUR = 3_600_000

const postingFacts = memoTtl(10 * 60_000, (id: string) => id, (id: string) =>
  prisma.exclusiveJobPosting.findUnique({ where: { id }, select: { title: true, locationCity: true, locationState: true, postedThroughInstitutionId: true, institutionScopeId: true } }).catch(() => null),
)

const ownerOf = memoTtl(60 * 60_000, (slug: string) => slug, (slug: string) =>
  prisma.institution.findUnique({ where: { slug }, select: { id: true } }).then((r) => r?.id ?? null).catch(() => null),
)

const regionOfOrg = memoTtl(60 * 60_000, (id: string) => id, async (id: string): Promise<RegionConfig | null> => {
  const inst = await prisma.institution.findUnique({ where: { id }, select: { slug: true, enabledFeatures: true } }).catch(() => null)
  if (!inst) return null
  return REGIONS.find((r) => r.ownerSlug === inst.slug) ?? regionForOrg(inst.enabledFeatures)
})

async function bump(institutionId: string, postingId: string, region: RegionConfig | null, clicks: number, apply: number, now: Date) {
  const p = await postingFacts(postingId)
  if (!p) return false
  const day = now.toISOString().slice(0, 10)
  const county = region ? regionCountyOf(region, p.locationState, p.locationCity) : null
  await prisma.$executeRaw`
    INSERT INTO "BoardJobDay" ("institutionId", day, "postingId", title, "countyFips", clicks, "applyClicks")
    VALUES (${institutionId}, ${day}::date, ${postingId}, ${p.title.slice(0, 200)}, ${county}, ${clicks}, ${apply})
    ON CONFLICT ("institutionId", day, "postingId") DO UPDATE SET clicks = "BoardJobDay".clicks + ${clicks}, "applyClicks" = "BoardJobDay"."applyClicks" + ${apply}, "updatedAt" = now()`
  return true
}

/**
 * One click on a region board's job: `click` (opened from the board), `apply` (sent to the employer's site). `direct`: a job with no
 * page of ours, so the board's click goes straight to the employer's posting and counts as both. Fails soft.
 */
export async function recordRegionJobEvent(regionSlug: string, postingId: string, kind: 'click' | 'apply', direct: boolean, now = new Date()): Promise<boolean> {
  try {
    const region = REGIONS.find((r) => r.slug === regionSlug)
    if (!region?.ownerSlug) return false
    const inst = await ownerOf(region.ownerSlug)
    if (!inst) return false
    const p = await postingFacts(postingId)
    if (!p || p.institutionScopeId) return false
    // A job posted through the board counts its Apply clicks through its own beacon (recordPostedJobApply); never twice.
    if (kind === 'apply' && p.postedThroughInstitutionId) return false
    const ip = (await getClientIp()) ?? 'none'
    if (!(await allowByTarget(`region-job-${kind}`, `${ip}|${postingId}`, 1, 12 * HOUR))) return false
    return await bump(inst, postingId, region, kind === 'click' ? 1 : 0, kind === 'apply' || direct ? 1 : 0, now)
  } catch {
    return false
  }
}

/** The Apply click on a job posted through an organization's board (already rate-limited by its beacon), by day. Fails soft. */
export async function recordPostedJobApply(institutionId: string, postingId: string, now = new Date()): Promise<void> {
  try {
    await bump(institutionId, postingId, await regionOfOrg(institutionId), 0, 1, now)
  } catch {
    // counting must never break the beacon
  }
}
