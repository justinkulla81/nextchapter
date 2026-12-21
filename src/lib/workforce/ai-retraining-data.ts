import 'server-only'
import { prisma } from '@/lib/prisma'
import { memoTtl } from '@/lib/db/heavy'
import { loadExposureMap, loadCandidateExposure } from '@/lib/skills/ai-exposure-server'
import { rapidOf } from './rapid-onboarding-shared'
import { arrivedFromDetails } from '@/lib/onboarding/arrived-from'
import { regionBySlug } from '@/lib/regions/regions'
import { orgRegion, regionRecruit, regionRecruitStored, type OrgRegion, type RegionRecruit } from './industries-data'
import { industryOccupations } from './industries'
import {
  affectedFromPattern, buildAiWorkforce, memberNextStep, nextStepFor, MIN_SIMILARITY,
  type AiWorkforce, type CatalogItem, type MemberNextStep, type NextStep, type SimilarBySoc,
} from './ai-retraining'

// The reads behind the AI and retraining layer (./ai-retraining.ts). Data use:
//   - the region's open jobs by occupation, AI-skill counts, posted pay and O*NET-similar occupations: the stored figure
//     'industry-recruit:<cbsa>' the daily industry-layoffs job already builds (one primary-key read, ~90 KB), held 10 minutes
//   - BLS OEWS metro employment: OccupationWage for one metro (~105 rows x ~40 B), held 6 hours
//   - the exposure table: the shared six-hour copy (loadExposureMap)
//   - the organization's Education Hub catalog: TrainingOffering, active, at most 60 narrow rows, held 10 minutes
//   - a member's next step: their occupation (already resolved for the exposure line), at most 40 OccupationSimilarity rows
//   - retraining counts per layoff: two counts of AnalyticsEvent on its (event, createdAt) index
// About 2 MB a day at a few hundred staff and member views; no new cron.

const TEN_MIN = 10 * 60_000

const oewsFor = memoTtl(6 * 3600_000, (cbsa: string) => cbsa, async (cbsa: string) => {
  const rows = await prisma.occupationWage.findMany({
    where: { areaType: 'METRO', areaCode: cbsa },
    select: { soc6: true, employment: true, wageMedian: true, year: true },
    take: 1500,
  })
  return { year: rows.reduce<number | null>((y, r) => (r.year && (!y || r.year > y) ? r.year : y), null), rows: rows.map((r) => ({ soc6: r.soc6, employment: r.employment, median: r.wageMedian })) }
})

const recruitFor = memoTtl(TEN_MIN, (cbsa: string, stored: boolean) => `${cbsa}:${stored}`, (cbsa: string, stored: boolean) => (stored ? regionRecruitStored(cbsa) : regionRecruit(cbsa)))

/** The organization's Education Hub catalog: active offerings, narrow. Empty when it has none. */
export const loadCatalog = memoTtl(TEN_MIN, (institutionId: string) => institutionId, async (institutionId: string): Promise<CatalogItem[]> => {
  const rows = await prisma.trainingOffering.findMany({
    where: { institutionId, status: 'ACTIVE' },
    select: { id: true, title: true, provider: true, hours: true, skills: true, functions: true, url: true },
    orderBy: { createdAt: 'asc' },
    take: 60,
  }).catch(() => [])
  return rows
})

/** "AI and your workforce" for an organization's region. Null when the organization has no region set. */
export async function loadAiWorkforce(inst: { profile: unknown; enabledFeatures: unknown; orgType?: string | null }, region?: OrgRegion | null): Promise<AiWorkforce | null> {
  const r = region ?? (await orgRegion(inst).catch(() => null))
  if (!r) return null
  const [oews, exposure, recruit] = await Promise.all([
    oewsFor(r.cbsa).catch(() => ({ year: null, rows: [] })),
    loadExposureMap(),
    recruitFor(r.cbsa, false).catch(() => null),
  ])
  return buildAiWorkforce({ regionName: r.short, oews, exposure, openBySoc: recruit?.openBySoc ?? {}, aiBySoc: recruit?.aiBySoc ?? null, aiPay: recruit?.aiPay ?? null, jobsAt: recruit?.builtAt ?? null })
}

/** The next step for a layoff in an industry (its BLS staffing pattern), from stored figures only: safe on a public page. */
export async function layoffNextStep(a: { sector: string; institutionId: string; recruit: RegionRecruit | null }): Promise<NextStep | null> {
  if (!a.recruit) return null
  const [exposure, catalog] = await Promise.all([loadExposureMap(), loadCatalog(a.institutionId)])
  return nextStepFor({ affected: affectedFromPattern(industryOccupations(a.sector, 15)), openBySoc: a.recruit.openBySoc, similar: a.recruit.similar ?? {}, exposure, catalog, basis: 'industry' })
}

/** The same, for several sectors at once (a page of kits): one catalog and exposure read. */
export async function layoffNextSteps(sectors: string[], institutionId: string, recruit: RegionRecruit | null): Promise<Record<string, NextStep>> {
  if (!recruit || !sectors.length) return {}
  const [exposure, catalog] = await Promise.all([loadExposureMap(), loadCatalog(institutionId)])
  const out: Record<string, NextStep> = {}
  for (const s of new Set(sectors)) out[s] = nextStepFor({ affected: affectedFromPattern(industryOccupations(s, 15)), openBySoc: recruit.openBySoc, similar: recruit.similar ?? {}, exposure, catalog, basis: 'industry' })
  return out
}

async function similarForSoc(soc6: string): Promise<SimilarBySoc> {
  const rows = await prisma.occupationSimilarity.findMany({
    where: { socCode: { startsWith: soc6 }, score: { gte: MIN_SIMILARITY } },
    orderBy: { score: 'desc' },
    take: 40,
    select: { similarSocCode: true, score: true, sharedSkills: true },
  })
  const list: SimilarBySoc[string] = []
  for (const r of rows) {
    const s = r.similarSocCode.slice(0, 7)
    if (s !== soc6 && !list.some((x) => x.soc === s)) list.push({ soc: s, score: r.score, shared: r.sharedSkills.slice(0, 2) })
  }
  return { [soc6]: list }
}

/** Where a member came in: a rapid response, or a layoff sign-up in a region (its board, campaign or layoff landing page). */
export function nextStepEntry(journeyDetails: unknown): { kind: 'rapid'; institutionId: string; rapidResponseId: string } | { kind: 'region'; ownerSlug: string } | null {
  const rapid = rapidOf(journeyDetails)
  if (rapid) return { kind: 'rapid', institutionId: rapid.institutionId, rapidResponseId: rapid.id }
  const arrived = arrivedFromDetails(journeyDetails)
  const region = arrived?.situation === 'just_laid_off' ? regionBySlug(arrived.region) : null
  return region?.ownerSlug ? { kind: 'region', ownerSlug: region.ownerSlug } : null
}

export interface MemberNextStepResult { note: MemberNextStep; institutionId: string; rapidResponseId: string | null; aiExposed: boolean }

/**
 * A member's "Your next step" (the Home note), for members who came in through rapid response or a layoff sign-up in a region.
 * Null for everyone else, and whenever the organization, its region, the member's occupation or a local opening is missing.
 */
export async function loadMemberNextStep(candidateId: string, journeyDetails: unknown): Promise<MemberNextStepResult | null> {
  const entry = nextStepEntry(journeyDetails)
  if (!entry) return null
  const inst = await prisma.institution.findUnique({
    where: entry.kind === 'rapid' ? { id: entry.institutionId } : { slug: entry.ownerSlug },
    select: { id: true, slug: true, name: true, programBrandName: true, profile: true, enabledFeatures: true, orgType: true },
  })
  if (!inst) return null
  const [region, own] = await Promise.all([orgRegion(inst).catch(() => null), loadCandidateExposure(candidateId)])
  if (!region || !own) return null
  const [recruit, exposure, catalog, similar] = await Promise.all([recruitFor(region.cbsa, true), loadExposureMap(), loadCatalog(inst.id), similarForSoc(own.soc6).catch(() => ({}))])
  if (!recruit) return null
  const step = nextStepFor({ affected: [{ soc: own.soc6, share: 1 }], openBySoc: recruit.openBySoc, similar, exposure, catalog, basis: 'role', limit: 1 })
  const rapidResponseId = entry.kind === 'rapid' ? entry.rapidResponseId : null
  const note = memberNextStep(step, {
    region: region.short,
    orgName: inst.programBrandName ?? inst.name,
    home: region.home,
    startHref: (id) => `/dashboard/next-step/start?o=${encodeURIComponent(id)}`,
  })
  return note ? { note, institutionId: inst.id, rapidResponseId, aiExposed: step.aiExposed } : null
}

/** Retraining seats offered (shown on a member's Home) and started (the member opened the course), per rapid response: distinct people. */
export async function retrainingCounts(rapidResponseId: string, since: Date): Promise<{ offered: number; started: number }> {
  const rows = await prisma.$queryRaw<{ event: string; n: number }[]>`
    SELECT event, count(DISTINCT "distinctId")::int AS n FROM "AnalyticsEvent"
    WHERE event IN ('retraining_seat_offered', 'retraining_seat_started') AND "createdAt" >= ${since} AND properties->>'rapidResponseId' = ${rapidResponseId}
    GROUP BY event`.catch(() => [])
  return { offered: rows.find((r) => r.event === 'retraining_seat_offered')?.n ?? 0, started: rows.find((r) => r.event === 'retraining_seat_started')?.n ?? 0 }
}
