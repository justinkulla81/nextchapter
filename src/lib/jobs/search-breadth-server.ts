import 'server-only'
import { readSearchExpansion } from '@/lib/profile/search-expansion'
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { sharedLoad, sharedPartsLoad } from '@/lib/db/heavy'
import { heapBlockCount, heapRangeSql, heapRanges } from '@/lib/db/heap-ranges'
import { logBoardMemory } from '@/lib/jobs/board-light-rows'
import { boardFingerprint, claimSnapshotRefresh, inBackground, readManifest, readParts, REFRESH_GRACE_MS, snapshotsDisabled, snapshotUsable, writeSnapshot } from '@/lib/jobs/board-snapshot'
import { decodeOccupations, decodeRawIndustries, encodeOccupations } from '@/lib/jobs/board-snapshot-codec'
import { canCarryForward, changedJobIds, factsChangedSince, factsSince, idsToReplace } from '@/lib/jobs/facts-changes'
import { resolveCandidateOccupation } from '@/lib/careers/candidate-occupation'
import { jobIndustryBucket, memberIndustryBuckets } from '@/lib/profile/industry-reading'
import { skillTerms, type SkillMatrixInput } from '@/lib/profile/skill-matrix'
import { SKILL_TERMS } from '@/lib/companies/skills-extraction'
import { getTaxonomy } from '@/lib/careers/taxonomy'
import { skillIdsFromKeywords } from '@/lib/careers/alias-server'
import { computeSkillsFit, type SkillsFit } from '@/lib/careers/skills-fit'
import { textSkillIds } from '@/lib/careers/text-skill-ids'
import { placeAt } from '@/lib/workforce/local'
import { placeKeys } from '@/lib/workforce/places'
import { statesFromLocation } from '@/lib/pay/market-pay'
import { storedPlaceFacts } from '@/lib/jobs/board-search-index'
import {
  FUNCTION_RELAX_MIN_SIMILARITY,
  geoRing,
  industryRelation,
  memberGeo,
  skillsMatch,
  type FunctionMatch,
  type JobCriteria,
  type JobPlace,
} from '@/lib/jobs/relevance'
import { SUB_FUNCTION_BY_KEY, subFunctionFor } from '@/lib/jobs/sub-functions'
import { memberCareerStage, stageOfRung, type StageMember } from '@/lib/jobs/career-stage'
import { inferFunctionFromTitle } from '@/lib/jobs/infer-job-function'
import { edgesFor } from '@/lib/pivots/onet'
import { onetSocForRole } from '@/lib/pivots/onet-soc'
import { detectSourceRole, ROLES, titleVariants } from '@/lib/pivots/pivot-map'
import {
  classifyJob,
  hasBreadthBasis,
  memberFunctions,
  pivotTargetIndex,
  MATCH_KIND_RANK,
  type Breadth,
  type JobBreadthFacts,
  type JobClass,
  type MemberBreadthVector,
  type SimilarOccupation,
  matchReason,
  type MatchReason,
} from '@/lib/jobs/search-breadth'
import { memberHasSkill } from '@/lib/jobs/job-skill-gap'

// The data behind search-breadth.ts, held in memory per server instance:
//
// - OccupationSimilarity (~30k rows), whole, for an hour: it changes only when the
//   builder script is re-run.
// - Each live job's O*NET occupation (the crawler's socCode), by id. Not a
//   BoardLightRow column (that copy is rebuilt by triggers another change owns), so
//   it is its own narrow read: ~230k ids, ~0.4 s in Postgres. Refreshed every ten
//   minutes; after that the held copy is served while a fresh one loads, and only a
//   cold instance waits — in parallel with the board's own load, never after it.
//   A job imported since the last refresh is classified by its title alone until then.

const SIMILARITY_TTL_MS = 60 * 60_000
const JOB_SOC_TTL_MS = 60 * 60_000
const JOB_SOC_STALE_MS = 13 * 60 * 60_000
/** How old a snapshot another build wrote may be and still be used: a deploy can change what is derived from the rows (the industry buckets). */
const JOB_SOC_OTHER_BUILD_MAX_MS = 12 * 60 * 60_000
/**
 * How old the shared snapshot may be and still serve an instance, whether or not the board changed since. The board changes every few
 * minutes (imports), so the "unchanged board" rule almost never held and each instance read the whole job table every ten minutes
 * (448 pages of ~20k rows at ~10 s each in pg_stat_statements, a slow-pages alert on 2026-11-12). A job imported since is classified
 * by its title until the next refresh, as above, so a half-hour-old read costs nothing a ten-minute-old one didn't.
 */
// Owner decisions (Supabase egress over quota): six hours on 2026-11-14, twelve on 2026-11-20 (the whole-table read was ~1.1 GB a
// day in the 2026-11-19 egress alert). A job imported since is classified by its title until then.
const JOB_SOC_SNAPSHOT_FRESH_MS = 12 * 60 * 60_000
/** An instance refreshing a copy it already holds waits up to this long, then looks for another instance's snapshot before reading the database itself. */
const JOB_SOC_REFRESH_JITTER_MS = 20_000

type SimilarityIndex = Map<string, Map<string, SimilarOccupation>>
let similarityMemo: { at: number; value: Promise<SimilarityIndex> } | null = null

export function loadSimilarityIndex(): Promise<SimilarityIndex> {
  const now = Date.now()
  if (!similarityMemo || now - similarityMemo.at > SIMILARITY_TTL_MS) {
    // From the shared data cache, kept a day (the table changes only when the importers run); every cold instance used to read all
    // ~30k rows itself (owner decision 2026-11-17, Supabase egress).
    const value = sharedPartsLoad('occupation-similarity-v1', 8, 24 * 3600, (part) =>
      prisma.$queryRaw<{ socCode: string; similarSocCode: string; score: number; related: boolean; sharedSkills: string[]; similarTitle: string }[]>(
        Prisma.sql`SELECT "socCode", "similarSocCode", score, related, "sharedSkills", "similarTitle" FROM "OccupationSimilarity" WHERE (hashtext("socCode") & 2147483647) % 8 = ${part}::int`
      )
    )
      .then((rows) => {
        const index: SimilarityIndex = new Map()
        for (const r of rows) {
          let m = index.get(r.socCode)
          if (!m) index.set(r.socCode, (m = new Map()))
          m.set(r.similarSocCode, { score: r.score, related: r.related, title: r.similarTitle, shared: r.sharedSkills })
        }
        return index
      })
      .catch((error) => {
        // Table missing (SQL not applied yet) or unreadable: no skills matches, nothing else breaks.
        console.error('Occupation similarity unavailable:', error)
        similarityMemo = null
        return new Map() as SimilarityIndex
      })
    similarityMemo = { at: now, value }
  }
  return similarityMemo.value
}

/** Live job id → O*NET occupation, and → sub-function stored at import (sub-functions.ts). */
export interface JobOccupations {
  socs: Map<string, string>
  subs: Map<string, string>
  /** Live job id → industry bucket (industry-buckets.ts), when the job has one. */
  industries: Map<string, string>
  /** Live job id → the skills its posting asks for (lowercase), when it lists any. */
  skills: Map<string, readonly string[]>
  /** Live job id → O*NET skill / tool ids its title and description name (text-skill-ids.ts). */
  skillIds: Map<string, readonly string[]>
}

let jobSocs: { at: number; value: Promise<JobOccupations> } | null = null
let jobSocsLoading: Promise<JobOccupations> | null = null

// Read a block range at a time, in the table's physical order (heap-ranges.ts), and folded into the maps as it goes:
// the whole result — every live job's skill arrays — never sits in memory beside the maps. A row read twice (updated
// mid-pass) just sets the same map entries again.
type JobSocRow = { id: string; socCode: string | null; subFunction: string | null; industry: string | null; skills: string[]; skillIds: string[] }

/** The occupation maps being filled, with each job's stored industry (written to the snapshot so a later build can re-bucket it). */
interface JobSocsFill {
  value: JobOccupations
  raw: Map<string, string>
}

/** Folds rows into the maps; exported for tests. A row read twice (updated mid-pass) just sets the same entries again. */
export function foldJobSocRows(fill: JobSocsFill, rows: readonly JobSocRow[], intern: (v: string) => string = (v) => v, bucketOf = new Map<string, string | null>()): void {
  const { socs, subs, industries, skills, skillIds } = fill.value
  for (const r of rows) {
    if (r.socCode) socs.set(r.id, intern(r.socCode))
    if (r.subFunction) subs.set(r.id, intern(r.subFunction))
    if (r.industry) {
      fill.raw.set(r.id, intern(r.industry))
      let b = bucketOf.get(r.industry)
      if (b === undefined) bucketOf.set(r.industry, (b = jobIndustryBucket(r.industry)))
      if (b) industries.set(r.id, b)
    }
    if (r.skills && r.skills.length > 0) skills.set(r.id, r.skills.map((x) => intern(x.toLowerCase())))
    if (r.skillIds && r.skillIds.length > 0) skillIds.set(r.id, r.skillIds.map(intern))
  }
}

/** Takes every changed job out of the maps (facts-changes.ts); the ones still live are folded back in from their fresh rows. Pure. */
export function dropJobSocs(fill: JobSocsFill, changed: ReadonlySet<string>): void {
  const { socs, subs, industries, skills, skillIds } = fill.value
  for (const id of changed) {
    socs.delete(id)
    subs.delete(id)
    industries.delete(id)
    skills.delete(id)
    skillIds.delete(id)
    fill.raw.delete(id)
  }
}

/** Re-derives every job's industry bucket from its stored industry, so a carried snapshot follows this build's buckets. */
export function rebucket(fill: JobSocsFill): void {
  const bucketOf = new Map<string, string | null>()
  fill.value.industries.clear()
  for (const [id, industry] of fill.raw) {
    let b = bucketOf.get(industry)
    if (b === undefined) bucketOf.set(industry, (b = jobIndustryBucket(industry)))
    if (b) fill.value.industries.set(id, b)
  }
}

function interner() {
  const pool = new Map<string, string>()
  return (v: string) => {
    let hit = pool.get(v)
    if (hit === undefined) pool.set(v, (hit = v))
    return hit
  }
}

const jobSocRowsWhere = (where: Prisma.Sql) => prisma.$queryRaw<JobSocRow[]>`
  SELECT "id", "socCode", "subFunction", "industry", "skills", "skillIds" FROM "ExclusiveJobPosting"
  WHERE ${where} AND "archivedAt" IS NULL
    AND ("socCode" IS NOT NULL OR "subFunction" IS NOT NULL OR "industry" IS NOT NULL OR cardinality("skills") > 0 OR cardinality("skillIds") > 0)`

async function readJobSocs(): Promise<JobSocsFill> {
  const intern = interner()
  const bucketOf = new Map<string, string | null>()
  const fill: JobSocsFill = { value: emptyOccupations(), raw: new Map() }
  for (const range of heapRanges(await heapBlockCount('ExclusiveJobPosting'))) foldJobSocRows(fill, await jobSocRowsWhere(heapRangeSql(range)), intern, bucketOf)
  logBoardMemory('job occupations', { socs: fill.value.socs.size, skills: fill.value.skills.size, skillIds: fill.value.skillIds.size })
  return fill
}

/**
 * The last snapshot carried forward to now (facts-changes.ts): every job changed since it was read taken out, the changed jobs that are
 * still live read again and folded back in. Null when there is no snapshot read whole within FACTS_FULL_READ_MS, it has no stored
 * industries, or the changed rows can't be read: the caller reads the whole table.
 */
async function carryJobSocs(): Promise<(JobSocsFill & { fullAt: number }) | null> {
  const manifest = await readManifest('occupations')
  const fullAt = manifest ? manifest.fullAt ?? manifest.at : 0
  if (!manifest || !canCarryForward(fullAt)) return null
  const since = factsSince(manifest.at)
  const changed = await changedJobIds(since)
  if (!changed) return null
  const [fresh, parts] = await Promise.all([jobSocRowsWhere(factsChangedSince(since)), readParts(manifest)])
  const value = parts?.length === 1 ? decodeOccupations(parts[0]) : null
  const raw = parts?.length === 1 ? decodeRawIndustries(parts[0]) : null
  if (!value || !raw) return null
  const fill: JobSocsFill = { value, raw }
  dropJobSocs(fill, idsToReplace(changed, fresh))
  rebucket(fill)
  foldJobSocRows(fill, fresh, interner())
  logBoardMemory('job occupations carried', { socs: value.socs.size, changed: changed.size, fresh: fresh.length })
  return { ...fill, fullAt }
}

/** The occupations now: the last snapshot carried forward when it can be, else a whole read. */
async function readJobSocsNow(): Promise<JobSocsFill & { fullAt: number }> {
  const at = Date.now()
  if (!snapshotsDisabled()) {
    const carried = await carryJobSocs().catch((error) => {
      console.error('Job occupations: carrying the snapshot forward failed, reading the whole table', error)
      return null
    })
    if (carried) return carried
  }
  return { ...(await readJobSocs()), fullAt: at }
}

const emptyOccupations = (): JobOccupations => ({
  socs: new Map<string, string>(),
  subs: new Map<string, string>(),
  industries: new Map<string, string>(),
  skills: new Map<string, readonly string[]>(),
  skillIds: new Map<string, readonly string[]>(),
})

/**
 * A cold instance's first read: the snapshot another instance wrote (board-snapshot.ts),
 * when it is fresh (JOB_SOC_TTL_MS) or the board hasn't changed since it was read — the
 * occupations come with the jobs, so an unchanged board has unchanged occupations; one
 * past the fresh window is served while a fresh read runs, as a warm instance's held
 * copy is. Else the database, and the result is written as the next snapshot.
 */
async function snapshotJobSocs(graceMs = 0): Promise<{ at: number; value: JobOccupations } | null> {
  const [manifest, fingerprint] = await Promise.all([readManifest('occupations'), boardFingerprint()])
  if (!manifest || !snapshotUsable(manifest, fingerprint, { freshMs: JOB_SOC_SNAPSHOT_FRESH_MS + graceMs, otherBuildMaxMs: JOB_SOC_OTHER_BUILD_MAX_MS + graceMs })) return null
  const parts = await readParts(manifest)
  const value = parts?.length === 1 ? decodeOccupations(parts[0]) : null
  return value ? { at: Math.max(manifest.at, Date.now() - JOB_SOC_STALE_MS + 60_000), value } : null
}

async function firstJobSocs(opts: { holdingCopy?: boolean } = {}): Promise<{ at: number; value: JobOccupations }> {
  if (!snapshotsDisabled()) {
    try {
      const hit = await snapshotJobSocs()
      if (hit) return hit
      if (opts.holdingCopy) {
        // Every instance's copy goes stale at about the same time: wait a random moment, then look again, so one instance's read
        // serves the rest instead of each reading the table. Nobody waits on this: the held copy is served meanwhile.
        await new Promise((resolve) => setTimeout(resolve, Math.random() * JOB_SOC_REFRESH_JITTER_MS))
        const again = await snapshotJobSocs()
        if (again) return again
      }
      // Another instance is already reading the replacement: keep serving the last snapshot until it is stored (board-snapshot.ts).
      // A ten-minute lease: a cold read of the occupations is ~29 pages and has taken over six minutes, longer than the default five,
      // and a lease that ran out mid-read let a second instance start the same read.
      if (!(await claimSnapshotRefresh('occupations', 10 * 60_000))) {
        const late = await snapshotJobSocs(REFRESH_GRACE_MS)
        if (late) return late
      }
    } catch (error) {
      console.error('Job occupations: snapshot unreadable, reading the database', error)
    }
  }
  return readAndPublishJobSocs()
}

async function readAndPublishJobSocs(): Promise<{ at: number; value: JobOccupations }> {
  const at = Date.now()
  const fingerprint = snapshotsDisabled() ? null : await boardFingerprint()
  const { value, raw, fullAt } = await readJobSocsNow()
  if (fingerprint) inBackground(() => writeSnapshot('occupations', fingerprint, at, [() => encodeOccupations(value, raw)], value.socs.size, { fullAt }))
  return { at, value }
}

/**
 * The occupations-warm cron (10:50 UTC): reads the occupations from the database and writes the shared snapshot, so the 12:00
 * Job Search Daily finds one under JOB_SOC_SNAPSHOT_FRESH_MS old. Without it the noon run read the table cold (about 29 pages
 * at ~12 s each, over six minutes) and gave up on the board load (2026-11-11, 2026-11-16). Skips the read when a snapshot
 * younger than `skipIfYoungerMs` is already there. Awaits the write, so the snapshot exists when the cron answers.
 */
export async function refreshJobSocsSnapshot(skipIfYoungerMs: number): Promise<{ read: boolean; ageMs?: number; jobs?: number }> {
  if (snapshotsDisabled()) return { read: false }
  const manifest = await readManifest('occupations')
  if (manifest && Date.now() - manifest.at < skipIfYoungerMs) return { read: false, ageMs: Date.now() - manifest.at }
  const at = Date.now()
  const fingerprint = await boardFingerprint()
  const { value, raw, fullAt } = await readJobSocsNow()
  if (fingerprint) await writeSnapshot('occupations', fingerprint, at, [() => encodeOccupations(value, raw)], value.socs.size, { fullAt })
  jobSocs = { at, value: Promise.resolve(value) }
  return { read: true, jobs: value.socs.size }
}

/** Whether this instance already holds the occupations, so reading them costs nothing. */
export const jobSocsHeld = (): boolean => jobSocs !== null && Date.now() - jobSocs.at < JOB_SOC_STALE_MS

/** The occupations of just these jobs (by id, a few hundred): for a saved list, which must not wait for every live job's. */
export async function loadJobSocsFor(ids: readonly string[]): Promise<JobOccupations> {
  const fill: JobSocsFill = { value: emptyOccupations(), raw: new Map() }
  if (ids.length > 0) foldJobSocRows(fill, await jobSocRowsWhere(Prisma.sql`"id" IN (${Prisma.join([...ids])})`))
  return fill.value
}

/** Live job id → O*NET occupation and stored sub-function. */
export function loadJobSocs(): Promise<JobOccupations> {
  const now = Date.now()
  if (jobSocs && now - jobSocs.at < JOB_SOC_TTL_MS) return jobSocs.value
  if (!jobSocsLoading) {
    // A refresh asks the shared snapshot first, like a cold start does: one instance's read serves every instance
    // for ten minutes, and an unchanged board is not read again. Reading the database here on every instance's every
    // refresh (the whole job table, in pages of 20k) was a main source of the Supabase egress overage.
    const next = firstJobSocs({ holdingCopy: jobSocs !== null && now - jobSocs.at < JOB_SOC_STALE_MS })
    jobSocsLoading = next.then((r) => r.value)
    next.then(
      (r) => {
        jobSocs = { at: r.at, value: Promise.resolve(r.value) }
        jobSocsLoading = null
      },
      (error) => {
        console.error('Job occupations: load failed', error)
        jobSocsLoading = null
      }
    )
  }
  if (jobSocs && now - jobSocs.at < JOB_SOC_STALE_MS) return jobSocs.value
  return jobSocsLoading!.catch(emptyOccupations)
}

// ── Member vector ──────────────────────────────────────────────────────────────

export type BreadthCandidate = StageMember & {
  id?: string | null
  primaryFunction?: string | null
  secondaryFunction?: string | null
  targetFunction?: string | null
  resumeLatestJobTitle?: string | null
  industryContext?: string | null
  secondaryIndustryContext?: string | null
  targetIndustries?: string[] | null
  /** Saved sub-function (sub-functions.ts); re-derived on each board view and saved when it changes. */
  subFunction?: string | null
  industryBuckets?: string[] | null
  currentCity?: string | null
  currentState?: string | null
  remotePreference?: string | null
  openToRelocation?: boolean | null
  relocationNotes?: string | null
  /** Use this occupation instead of resolving one (a past profile: personalization/match-compute.ts). */
  socOverride?: string | null
  /** Read for the cities they added (search-expansion.ts): jobs near one count like home (relevance.ts geoRing). */
  searchExpansion?: unknown
} & SkillMatrixInput

const memberSocMemo = new Map<string, { at: number; soc: string | null }>()
const MEMBER_SOC_TTL_MS = 10 * 60_000

async function memberSoc(candidate: BreadthCandidate, sourceRole: string | null): Promise<string | null> {
  const fallback = sourceRole ? onetSocForRole(sourceRole) : null
  if (!candidate.id) return fallback
  const key = `${candidate.id}|${candidate.resumeLatestJobTitle ?? ''}|${candidate.primaryFunction ?? ''}`
  const hit = memberSocMemo.get(key)
  if (hit && Date.now() - hit.at < MEMBER_SOC_TTL_MS) return hit.soc
  const resolved = await resolveCandidateOccupation(candidate.id).catch(() => null)
  // A clear title match (or their own choice) beats the pivot role's stand-in; the function
  // proxy doesn't — the role read from their title is more specific than "their function".
  const soc = resolved?.status === 'resolved' && resolved.source !== 'FUNCTION_PROXY' ? resolved.socCode : (fallback ?? (resolved?.status === 'resolved' ? resolved.socCode : null))
  if (memberSocMemo.size > 5000) memberSocMemo.clear()
  memberSocMemo.set(key, { at: Date.now(), soc })
  return soc
}

/** Everything the classifier needs about one member. No model call; at most two small reads (their occupation), memoised. */
export async function memberBreadthVector(candidate: BreadthCandidate): Promise<MemberBreadthVector> {
  const functions = memberFunctions([candidate.primaryFunction, candidate.secondaryFunction])
  const target = (candidate.targetFunction ?? '').trim()
  const targetFunction = target && !functions.has(target.toLowerCase()) && !/^(general|other)$/i.test(target) ? target.toLowerCase() : null
  const sourceRole = detectSourceRole({ title: candidate.resumeLatestJobTitle, primaryFunction: candidate.primaryFunction })
  const pivotTargets = new Map<string, string>()
  for (const e of edgesFor(sourceRole)) {
    const role = ROLES.get(e.to)
    if (role) pivotTargets.set(role.key, role.label)
  }
  const addedCities = readSearchExpansion(candidate.searchExpansion).cities ?? []
  const [soc, similarity, anchor, skills] = await Promise.all([
    candidate.socOverride !== undefined ? Promise.resolve(candidate.socOverride) : memberSoc(candidate, sourceRole),
    loadSimilarityIndex(),
    homeAnchor(candidate),
    memberSkills(candidate),
    // Jobs are measured against an added city by their coordinates, so the place table is needed even with no home city.
    addedCities.length > 0 ? loadPlaceCoords() : null,
  ])
  // Their current and target industries, read carefully (industry-reading.ts) or as they confirmed.
  const industries = new Set(memberIndustryBuckets(candidate))
  // Their sub-function: their latest title (or occupation) within their primary function, else their secondary one.
  // Their occupation only counts when it was read from a real title: with no title it is a
  // stand-in for their function, and a sub-function from a stand-in would be a guess.
  const hasTitle = !!candidate.resumeLatestJobTitle?.trim()
  const titleSoc = hasTitle ? soc : null
  const subFunction =
    subFunctionFor({ title: candidate.resumeLatestJobTitle, fn: candidate.primaryFunction, soc: titleSoc }) ??
    subFunctionFor({ title: candidate.resumeLatestJobTitle, fn: candidate.secondaryFunction, soc: titleSoc })
  if (candidate.id && (candidate.subFunction ?? null) !== subFunction && candidate.subFunction !== undefined) {
    prisma.candidateProfile.update({ where: { id: candidate.id }, data: { subFunction } }).catch(() => undefined)
  }
  return {
    subFunction,
    socFromTitle: hasTitle,
    stage: memberCareerStage(candidate),
    functions,
    targetFunction,
    targetFunctionLabel: targetFunction ? target : null,
    sourceRole,
    sourceLabel: sourceRole ? (ROLES.get(sourceRole)?.label ?? null) : null,
    pivotTargets,
    pivotTargetsByFunction: pivotTargetIndex([...pivotTargets.keys()].map((k) => [k, ROLES.get(k)?.fn ?? null])),
    soc,
    similar: (soc && similarity.get(soc)) || new Map(),
    functionLabel: candidate.primaryFunction && functions.has(candidate.primaryFunction.trim().toLowerCase()) ? candidate.primaryFunction.trim() : null,
    industries,
    geo: memberGeo({ anchor, currentState: candidate.currentState, remotePreference: candidate.remotePreference, openToRelocation: candidate.openToRelocation, relocationNotes: candidate.relocationNotes, addedCities }),
    vocab: skills.vocab,
    skillIds: skills.ids,
    ...(await occupationBander(soc && hasTitle ? soc : null, skills.keywords)),
  }
}

/** Home's coordinates from their city and state (Census places); null when unknown. */
async function homeAnchor(c: BreadthCandidate): Promise<{ lat: number; lon: number } | null> {
  const city = c.currentCity?.trim()
  const state = c.currentState?.trim().toUpperCase()
  if (!city || !state || !/^[A-Z]{2}$/.test(state)) return null
  const corrected = placeKeys(city).map((k) => PLACE_CORRECTIONS[`${state}|${k}`]).find(Boolean)
  const at = corrected ?? (await placeAt(city, state).catch(() => null))
  if (at) await loadPlaceCoords() // jobs are placed against it; load once per instance
  return at
}

// Census place coordinates (GeoPlace, ~69k rows), held per instance for six hours: the
// geography rings measure each job's city against home.
const PLACES_TTL_MS = 6 * 60 * 60_000
const PLACE_CORRECTIONS: Record<string, { lat: number; lon: number }> = {
  'CA|san francisco': { lat: 37.7749, lon: -122.4194 },
}
let placeCoords: { at: number; value: Promise<Map<string, { lat: number; lon: number }>> } | null = null
let placeCoordsReady: Map<string, { lat: number; lon: number }> | null = null
export function loadPlaceCoords(): Promise<Map<string, { lat: number; lon: number }>> {
  if (!placeCoords || Date.now() - placeCoords.at > PLACES_TTL_MS) {
    // One copy in the shared data cache for a day (2026-11-17 egress: every cold instance read all ~69k rows), as compact
    // [key, lat, lon] entries (~0.7 MB gzipped, under the 2 MB entry cap).
    const value = sharedLoad('place-coords-v1', 24 * 3600, async () => {
      const rows = await prisma.geoPlace.findMany({ select: { state: true, nameKey: true, lat: true, lon: true, population: true }, orderBy: { population: 'asc' } })
      const byKey = new Map<string, [number, number]>()
      // Ascending population: the biggest place of a name wins.
      for (const r of rows) byKey.set(`${r.state}|${r.nameKey}`, [r.lat, r.lon])
      return [...byKey].map(([k, [lat, lon]]) => [k, lat, lon] as [string, number, number])
    }, { reviveDates: false })
      .then((entries) => {
        const m = new Map<string, { lat: number; lon: number }>()
        for (const [k, lat, lon] of entries) m.set(k, { lat, lon })
        // Census centroids that sit far from where people work (San Francisco's includes the Farallon Islands).
        for (const [k, v] of Object.entries(PLACE_CORRECTIONS)) m.set(k, v)
        placeCoordsReady = m
        return m
      })
      .catch((error) => {
        console.error('Place coordinates unavailable:', error)
        placeCoords = null
        return new Map<string, { lat: number; lon: number }>()
      })
    placeCoords = { at: Date.now(), value }
  }
  return placeCoords.value
}

const vocabMemo = new Map<string, { keywords: string[]; vocab: ReadonlySet<string>; ids: ReadonlySet<string> }>()
/**
 * Their skills matrix as keywords; the posting-vocabulary terms it shows (skills-extraction.ts);
 * and the O*NET skills / tools it maps to through the alias layer (careers/skill-aliases.ts).
 */
async function memberSkills(c: BreadthCandidate): Promise<{ keywords: string[]; vocab: ReadonlySet<string>; ids: ReadonlySet<string> }> {
  const keywords = skillTerms(c)
  const key = keywords.join('|')
  const hit = vocabMemo.get(key)
  if (hit) return hit
  const vocab = new Set(SKILL_TERMS.filter((t) => memberHasSkill(t, keywords)).map((t) => t.toLowerCase()))
  // Through the text-safe aliases only (a bare "CRM" on a résumé is not Sugar CRM), the same ones postings are read with.
  const ids = textSkillIds(...keywords)
  const out = { keywords, vocab, ids }
  if (vocabMemo.size > 2000) vocabMemo.clear()
  vocabMemo.set(key, out)
  return out
}

/** Their skills fit to any occupation (O*NET taxonomy), memoised per occupation; null when either side is unknown. */
async function occupationBander(
  memberSocCode: string | null,
  keywords: string[]
): Promise<{ occupationBand: (soc: string) => 'close' | 'good' | 'partial' | 'few' | null; occupationGaps: (soc: string) => string[] }> {
  const taxonomy = memberSocCode ? await getTaxonomy().catch(() => null) : null
  const source = taxonomy && memberSocCode ? (taxonomy.profiles.get(memberSocCode) ?? null) : null
  if (!taxonomy || !source) return { occupationBand: () => null, occupationGaps: () => [] }
  const haveSkillIds = await skillIdsFromKeywords(keywords).catch(() => new Set<string>())
  const memo = new Map<string, SkillsFit>()
  const fitFor = (soc: string) => {
    let fit = memo.get(soc)
    if (!fit) memo.set(soc, (fit = computeSkillsFit({ source, target: taxonomy.profiles.get(soc) ?? null, haveKeywords: keywords, haveSkillIds })))
    return fit
  }
  return {
    occupationBand: (soc) => {
      const fit = fitFor(soc)
      return fit.status === 'mapped' ? fit.band : null
    },
    // The knowledge that occupation leans on more than theirs (O*NET); its tool lists are too noisy to name.
    occupationGaps: (soc) => {
      const fit = fitFor(soc)
      return fit.status === 'mapped' ? fit.knowledgeToBuild : []
    },
  }
}

// ── Job facts ──────────────────────────────────────────────────────────────────

type BreadthRow = { id: string; title: string; targetFunction: string | null; level?: string | null; location?: string | null; targetRemotePolicy?: string | null }

// Per row (rows are shared by every request until the board reloads, and unchanged rows
// survive a reload): the title's function and its readings for the role patterns.
const factsByRow = new WeakMap<BreadthRow, { titleFunction: string; variants: string[] | null; subFn?: string; sub?: string | null }>()

/** A job's side of the classifier. Nothing here depends on the member, so it is worked out once per row. */
export function jobBreadthFacts(row: BreadthRow, occupations: JobOccupations): JobBreadthFacts {
  const { socs, subs } = occupations
  let f = factsByRow.get(row)
  if (!f) factsByRow.set(row, (f = { titleFunction: (inferFunctionFromTitle(row.title) ?? '').toLowerCase(), variants: null }))
  const facts = f
  return {
    titleFunction: facts.titleFunction,
    targetFunction: row.targetFunction,
    soc: socs.get(row.id) ?? null,
    subFunction: (fn) => {
      if (facts.subFn !== fn) {
        const stored = subs.get(row.id)
        const storedFn = stored ? SUB_FUNCTION_BY_KEY.get(stored)?.fn.toLowerCase() : undefined
        facts.sub = stored && (storedFn === fn || (fn === 'people' && storedFn === 'human resources')) ? stored : subFunctionFor({ title: row.title, fn, soc: socs.get(row.id) })
        facts.subFn = fn
      }
      return facts.sub ?? null
    },
    pivotRole: (roles) => {
      facts.variants ??= titleVariants(row.title)
      for (const key of roles) {
        const re = ROLES.get(key)?.titles
        if (re && facts.variants.some((v) => re.test(v))) return key
      }
      return null
    },
  }
}

// ── The board's classifier ─────────────────────────────────────────────────────

/**
 * A job's place on the member's board: its label kind and rank (field, related field,
 * pivot, skills) and the relevance criteria (relevance.ts); the board works out its ring.
 * Null placement = no ring reaches it.
 */
export interface BreadthPlacement {
  rank: number
  cls: JobClass
  crit: JobCriteria
  /** At the member's own career stage (the strictest market tier). */
  sameStage: boolean
}

/** A skills-match occupation this close counts as the member's own (relevance.ts function criterion). */
export const NEAR_TWIN_SCORE = 0.92

/** The job's occupation is the member's own, or a near-identical one. */
function closeOccupation(m: MemberBreadthVector, soc: string | undefined): boolean {
  // A stand-in occupation (no title) says nothing about how close a job is to their own work.
  if (!soc || !m.soc || !m.socFromTitle) return false
  return soc === m.soc || (m.similar.get(soc)?.score ?? 0) >= NEAR_TWIN_SCORE
}

/**
 * Function criterion (relevance.ts): their sub-function or a near-identical occupation.
 * Members with neither on file (no title we can read) fall back to their function — the
 * only thing we know — and the report says so.
 */
function functionMatch(m: MemberBreadthVector, cls: JobClass | null, soc: string | undefined, facts: JobBreadthFacts): FunctionMatch {
  // The title says another function: never theirs, whatever the occupation tag says (the
  // crawler's tag can be wrong: "VP, Product Marketing" tagged as an HR occupation).
  const titleFn = facts.titleFunction || (facts.targetFunction ?? '').trim().toLowerCase()
  const similarEnough = (c: JobClass) => c.kind !== 'skills' || (m.socFromTitle && (c.score ?? 0) >= FUNCTION_RELAX_MIN_SIMILARITY)
  if (titleFn && !m.functions.has(titleFn)) return cls && similarEnough(cls) ? 'adjacent' : 'none'
  const close = closeOccupation(m, soc)
  if (m.subFunction) {
    const sub = SUB_FUNCTION_BY_KEY.get(m.subFunction)
    const jobSub = sub ? facts.subFunction(sub.fn.toLowerCase()) : null
    if (jobSub === m.subFunction) return 'own'
    // Another sub-function of their function (HR business partner for a recruiter): related, not theirs.
    if (jobSub) return 'adjacent'
    if (close) return 'own'
    if (cls?.kind === 'skills') return m.socFromTitle && (cls.score ?? 0) >= FUNCTION_RELAX_MIN_SIMILARITY ? 'adjacent' : 'none'
    return cls ? 'adjacent' : 'none'
  }
  if (close) return 'own'
  if (!cls) return 'none'
  // A job related only through O*NET skill similarity needs a high bar, and a real occupation
  // of theirs to compare (a stand-in for "Operations" matched accountants).
  if (cls.kind === 'skills') return m.socFromTitle && (cls.score ?? 0) >= FUNCTION_RELAX_MIN_SIMILARITY ? 'adjacent' : 'none'
  if (cls.kind !== 'field') return 'adjacent'
  if (m.soc && m.socFromTitle) return 'adjacent' // same function, but not their occupation
  return 'own' // no sub-function or title occupation on file: their function is all we know
}

/**
 * The coordinates of a job's city: each part of the location ("Hybrid, San Francisco",
 * "319 Bernardo Avenue, Mountain View CA 94043") tried as a city in the job's states.
 */
function cityCoords(location: string | null | undefined, states: string[], coords: Map<string, { lat: number; lon: number }>): { lat: number; lon: number }[] {
  if (!location || states.length === 0) return []
  const parts = location.split(/[,;|()/]/).map((p) => p.replace(/\b[A-Z]{2}\b\s*\d{5}(-\d{4})?$|\b\d{5}(-\d{4})?\b|\b[A-Z]{2}$/g, '').trim()).filter((p) => p.length >= 3 && !/\d/.test(p))
  for (const part of parts) {
    for (const st of states) {
      for (const k of placeKeys(part)) {
        const hit = coords.get(`${st}|${k}`)
        if (hit) return [hit]
      }
    }
  }
  return []
}

// A job's place on the map, per location text (locations repeat across the board).
const placeMemo = new Map<string, JobPlace>()
function jobPlace(location: string | null | undefined, remotePolicy: string | null | undefined): JobPlace {
  const key = `${location ?? ''}|${remotePolicy ?? ''}|${placeCoordsReady ? 1 : 0}`
  let hit = placeMemo.get(key)
  if (!hit) {
    const { states, isRemote } = statesFromLocation(location)
    const coords = placeCoordsReady ? cityCoords(location, states, placeCoordsReady) : []
    hit = {
      remote: isRemote || (remotePolicy ?? '').toLowerCase() === 'remote',
      coords: coords.slice(0, 1),
      states,
    }
    if (placeMemo.size > 200_000) placeMemo.clear()
    placeMemo.set(key, hit)
  }
  return hit
}

/**
 * A job's place, read from its location text and — when the board's search index is
 * held — the import's stored states and work arrangement (ncrawl derive.py reads
 * "Hybrid, NYC", "US-TX-Austin", multi-location lists and JobPosting data the text
 * parser here can't). Stored facts only add: states when the text names none, and
 * remote when the stored arrangement says so.
 */
const storedPlaceMemo = new Map<string, JobPlace>()
function jobPlaceOf(row: BreadthRow & { id: string }): JobPlace {
  const base = jobPlace(row.location, row.targetRemotePolicy)
  const facts = storedPlaceFacts(row.id)
  if (!facts) return base
  const addStates = base.states.length === 0 && facts.states.length > 0
  const addRemote = !base.remote && facts.arrangement === 'remote'
  if (!addStates && !addRemote) return base
  const states = addStates ? [...facts.states] : base.states
  const key = `${row.location ?? ''}|${row.targetRemotePolicy ?? ''}|${states.join(',')}|${addRemote ? 1 : 0}|${placeCoordsReady ? 1 : 0}`
  let hit = storedPlaceMemo.get(key)
  if (!hit) {
    const coords = addStates && placeCoordsReady ? cityCoords(row.location, states as string[], placeCoordsReady).slice(0, 1) : base.coords
    hit = { remote: base.remote || addRemote, coords, states }
    if (storedPlaceMemo.size > 200_000) storedPlaceMemo.clear()
    storedPlaceMemo.set(key, hit)
  }
  return hit
}

export interface BreadthClassifier {
  member: MemberBreadthVector
  occupations: JobOccupations
  /** Classified at Wide; null = not on either board. */
  place: (row: BreadthRow) => BreadthPlacement | null
  /**
   * The same placement, never memoised: for a pass over the member's whole market that won't
   * be read again (the market-size count), so it leaves no placement behind for every job.
   */
  placeFresh: (row: BreadthRow) => BreadthPlacement | null
  /** Every criterion for a job, even one on neither board (reports and diagnostics; not memoised). */
  criteria: (row: BreadthRow) => { cls: JobClass | null; crit: JobCriteria }
}

// Placements per member (by what the classifier reads), kept across requests: a member's
// next board view only re-classifies rows that changed. Bounded; dropped with the job-occupation map.
// Each memo can hold a placement for every job in the member's market (the nav badge and the
// market-size count classify the whole level window), so keep few: 200 ran instances out of memory.
const PLACEMENT_MEMO_MAX = 10
const placementMemos = new Map<string, { occupations: JobOccupations; memo: WeakMap<object, BreadthPlacement | null> }>()
function placementMemo(m: MemberBreadthVector, occupations: JobOccupations): WeakMap<object, BreadthPlacement | null> {
  const key = JSON.stringify([
    [...m.functions], m.targetFunction, m.soc, m.subFunction, [...m.pivotTargets.keys()], m.similar.size, [...m.industries], m.stage,
    m.geo ? [m.geo.anchor, m.geo.homeState, m.geo.acceptsRemote, [...m.geo.relocation], m.geo.unknown, m.geo.addedCities.map((c) => c.name)] : null,
    [...(m.vocab ?? [])],
  ])
  const hit = placementMemos.get(key)
  if (hit && hit.occupations === occupations) return hit.memo
  if (placementMemos.size >= PLACEMENT_MEMO_MAX) placementMemos.delete(placementMemos.keys().next().value as string)
  const memo = new WeakMap<object, BreadthPlacement | null>()
  placementMemos.set(key, { occupations, memo })
  return memo
}

/**
 * The classifier for one member, or null when there's nothing to narrow by (no
 * function, occupation or pivot role) — then the board stays as it was, every job in
 * the level window. Per-job placements are memoised on the row for this member.
 */
export async function loadBreadthClassifier(candidate: BreadthCandidate | null | undefined, only?: Promise<JobOccupations>): Promise<BreadthClassifier | null> {
  if (!candidate) return null
  const [member, occupations] = await Promise.all([memberBreadthVector(candidate), only ?? loadJobSocs()])
  if (!hasBreadthBasis(member)) return null
  // `only` (a few jobs' occupations) keeps its own placements: sharing the memo would drop the whole board's.
  const memo = only ? new WeakMap<object, BreadthPlacement | null>() : placementMemo(member, occupations)
  const criteria = (row: BreadthRow): { cls: JobClass | null; crit: JobCriteria } => {
    const facts = jobBreadthFacts(row, occupations)
    const cls = classifyJob(member, facts, 'wide')
    const soc = occupations.socs.get(row.id)
    const geo = member.geo ? geoRing(member.geo, jobPlaceOf(row)) : { ring: 0 as const, note: null }
    const industryName = occupations.industries.get(row.id) ?? null
    return {
      cls,
      crit: {
        fn: functionMatch(member, cls, soc, facts),
        geo: geo ? geo.ring : null,
        geoNote: geo?.note ?? null,
        skills: skillsMatch({
          jobSkills: occupations.skills.get(row.id) ?? [],
          memberVocab: member.vocab ?? new Set(),
          occupationBand: soc && member.occupationBand ? member.occupationBand(soc) : null,
          jobSkillIds: occupations.skillIds.get(row.id),
          memberSkillIds: member.skillIds,
        }),
        industry: industryRelation(member.industries, industryName),
        industryName,
      },
    }
  }
  // The geography ring per job place (jobPlace hands back one object per distinct location).
  const geoByPlace = new Map<JobPlace, ReturnType<typeof geoRing>>()
  const geoOf = (row: BreadthRow): ReturnType<typeof geoRing> => {
    if (!member.geo) return { ring: 0, note: null }
    const place = jobPlaceOf(row)
    let geo = geoByPlace.get(place)
    if (geo === undefined) geoByPlace.set(place, (geo = geoRing(member.geo, place)))
    return geo
  }
  // criteria(row), but the cheap tests first: a job no ring reaches (too far away, the
  // wrong skills, another function) is dropped before the expensive ones are worked out.
  // Most of the board is dropped on geography alone, so a member's first view classifies
  // only the jobs that can show. Same placements as from criteria (scripts/perf/board-cold-parity.ts).
  const placeFresh = (row: BreadthRow): BreadthPlacement | null => {
    const geo = geoOf(row)
    if (!geo) return null
    const soc = occupations.socs.get(row.id)
    const skills = skillsMatch({
      jobSkills: occupations.skills.get(row.id) ?? [],
      memberVocab: member.vocab ?? new Set(),
      occupationBand: soc && member.occupationBand ? member.occupationBand(soc) : null,
      jobSkillIds: occupations.skillIds.get(row.id),
      memberSkillIds: member.skillIds,
    })
    if (skills !== 'strong' && skills !== 'unknown') return null
    const facts = jobBreadthFacts(row, occupations)
    const cls = classifyJob(member, facts, 'wide')
    const fn = functionMatch(member, cls, soc, facts)
    // In some ring at all (the board settles the ring once fit and level are known).
    if (fn === 'none') return null
    const industryName = occupations.industries.get(row.id) ?? null
    const crit: JobCriteria = { fn, geo: geo.ring, geoNote: geo.note ?? null, skills, industry: industryRelation(member.industries, industryName), industryName }
    const kind: JobClass = fn === 'own' && cls?.kind !== 'field' ? { kind: 'field' } : (cls ?? { kind: 'field' })
    return { cls: kind, rank: MATCH_KIND_RANK[kind.kind], crit, sameStage: !!member.stage && stageOfRung(row.level) === member.stage }
  }
  return {
    member,
    occupations,
    criteria,
    place: (row) => {
      const hit = memo.get(row)
      if (hit !== undefined) return hit
      const placed = placeFresh(row)
      memo.set(row, placed)
      return placed
    },
    placeFresh,
  }
}

/**
 * Why each shown job is on the board ("Your field", "Pivot: …", "Skills match: …"), for
 * the full rows the board loaded. Skills matches name the posting's own skills the
 * member shows (skills matrix) before O*NET's shared skills. Jobs neither breadth keeps
 * (a search) get no label.
 */
export function breadthReasonsFor(
  classifier: BreadthClassifier,
  postings: (BreadthRow & { skills: string[]; industry: string | null })[],
  memberKeywords: string[]
): Map<string, MatchReason> {
  const out = new Map<string, MatchReason>()
  const has = (skill: string) => memberHasSkill(skill, memberKeywords)
  for (const p of postings) {
    const placed = classifier.place(p)
    const cls = placed?.cls ?? classifyJob(classifier.member, jobBreadthFacts(p, classifier.occupations), 'wide')
    if (!cls) continue
    const soc = classifier.occupations.socs.get(p.id) ?? null
    const industryBucket = jobIndustryBucket(p.industry)
    out.set(p.id, matchReason(classifier.member, cls, { soc, industryBucket }, has, p.skills))
  }
  return out
}

export type { Breadth }
