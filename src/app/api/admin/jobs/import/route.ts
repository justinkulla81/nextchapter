import { after, NextResponse, type NextRequest } from 'next/server'
import { prisma } from '@/lib/prisma'
import { displayCompanyName } from '@/lib/text/org-name-match'
import { cleanJobLocation as cleanLocation, parsePostedDate as postedDate, screenImportedJob } from '@/lib/jobs/import-screen'
import { fullDescriptionOf, skillsFrom } from '@/lib/jobs/posting-text'
import { linkPostingsToCompanies } from '@/lib/companies/posting-company'
import { atOneAddress } from '@/lib/jobs/one-address'
import { boardEmployerOverride } from '@/lib/jobs/board-employer-overrides'
import { isBearerAuthorized } from '@/lib/auth/bearer-secret'
import { buildOpeningRow, closeArchivedOpenings, upsertOpenings, type OpeningRow } from '@/lib/companies/job-openings'
import { applyMarketPay } from '@/lib/companies/hiring-index'
import { canonicalIndustry, importOptionalFields, importSpecFields, importText } from '@/lib/jobs/import-optional-fields'
import { functionLabelForTitle } from '@/lib/jobs/job-functions'
import { subFunctionFor } from '@/lib/jobs/sub-functions'
import { textSkillIds } from '@/lib/careers/text-skill-ids'
import { inferFunctionFromTitle } from '@/lib/jobs/infer-job-function'
import { isEmployerSector } from '@/lib/jobs/employer-sector'
import { parseRequirementFlags, requirementTagsFor } from '@/lib/jobs/requirements'
import { notOpenToUsResidents } from '@/lib/jobs/foreign-remote'
import { importAiSkillFields } from '@/lib/skills/ai-skills'
import { importPostingSignalFields } from '@/lib/jobs/posting-signals'
import { statesFromLocation, US_STATE_CODES } from '@/lib/pay/market-pay'
import { parseYearsRequired } from '@/lib/jobs/years-required'
import { Prisma } from '@prisma/client'
import { reconcileBoardLightRows } from '@/lib/jobs/board-light-rows'
import { importBenefitsFields } from '@/lib/jobs/benefits'
import { writeJobBenefits } from '@/lib/jobs/great-employers-data'
import { isUsLocation } from '@/lib/jobs/us-location'
import { employerAliasPlace } from '@/lib/jobs/employer-place-aliases'
import { isInternshipJob } from '@/lib/jobs/work-type'
import { INTERNSHIP_LEVEL, professionalInternship } from '@/lib/internships/professional'
import { DIRECT_MAX_AGE_DAYS, FRESH_DAYS_DEFAULT, FRESH_DAYS_SENIOR, seniorWindowLevels } from '@/lib/jobs/job-status'
import { levelsInGroup, SENIORITY_GROUPS } from '@/lib/jobs/job-seniority'
import { stampVerified } from '@/lib/jobs/liveness-store'
import { archiveInBatches } from '@/lib/jobs/archive-in-batches'
import { isAdzunaUrl, planCollapses, type CollapsePlan, type PrimaryRow } from '@/lib/jobs/direct-replacement'
import { recordExternalRun } from '@/lib/cron/run'
import { recordRelocationMentions } from '@/lib/workforce/relocation-network-server'

const levelsInAnyGroup = () => SENIORITY_GROUPS.flatMap((g) => levelsInGroup(g.key))

export const maxDuration = 300

// Bulk-import endpoint for the external `ncrawl` pipeline's import-jobs.py
// script — the only write path into ExclusiveJobPosting that accepts many
// records in one call (every other path, admin form and the ATS feed cron,
// writes one job at a time or from a hardcoded company list). Upserts on
// `url` (see the @unique on ExclusiveJobPosting.url).
//
// Every job is screened the same way NextChapter's own ATS feed screens:
// US (or remote) only, and manager-and-up plus senior individual roles
// (job-seniority.ts — the same rules ncrawl applies at crawl time). Its
// stored `level` is our own classification of the title, never the
// sender's, so every automated source is levelled identically.
//
// A full sync comes in two steps, since tens of thousands of jobs don't fit
// one request: batches of `jobs` (each confirming its rows), then one
// `finalizeSync` call that archives every 'ncrawl' row the run didn't
// confirm. The old single-call `fullSync: true` still works for small runs.
const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000

// A finalize that would archive more than this share of the live ncrawl
// rows almost always means a broken crawl, not a market that emptied —
// refuse unless the caller passes `force`.
const MAX_ARCHIVE_SHARE = 0.5

/** A per-source finalize names at most this many sources per call. */
const MAX_FINALIZE_SOURCES = 1_000
/**
 * A per-source finalize with fewer live rows than this is not held to the over-half check: one small employer closing most of its
 * openings is normal, and the check is there to catch a broken crawl, which shows across many sources.
 */
const SCOPED_GUARD_MIN_LIVE = 200

interface ImportJobInput {
  title: string
  companyName: string
  location?: string | null
  url: string
  description?: string | null
  level?: string | null
  sourceCategory?: string | null
  badges?: string[]
  salaryMin?: number | null
  salaryMax?: number | null
  salaryCurrency?: string | null
  postedAt?: string | null
  sourceCount?: number | null
  sourceName?: string | null
  industry?: string | null
  // Posted on a school/district board (ncrawl k12 sources): bare
  // "Superintendent" there is the district head.
  schoolContext?: boolean
  // USAJOBS Pathways Recent Graduates hiring path (ncrawl recent_graduate): a GS-5/7(/9) posting is entry-level.
  pathwaysRecentGraduates?: boolean
  // One-board fields, from ncrawl derive.py. All optional: an older exporter that
  // doesn't send them leaves the stored values untouched (see rowData).
  employmentType?: string | null // employment_type_norm
  payPeriod?: string | null // salary_period
  paySource?: string | null // salary_source
  workArrangement?: string | null // work_arrangement
  compensationType?: string | null // paid | equity_only | unpaid
  // Structured benefits (ncrawl benefits_json / benefits_strong). Optional: an
  // exporter that doesn't send them leaves stored benefits untouched.
  benefitsJson?: unknown // compact JSON string or object (src/lib/jobs/benefits.ts)
  benefitsStrong?: unknown // 0/1 or boolean
  // Location parts and ids (ncrawl derive.py), all optional like the fields above:
  // loc_city / loc_state (US 2-letter) / loc_country (ISO-2), every listed
  // location (locations_json → locationStates), the source's own job and
  // requisition ids, the repost key and the description hash.
  locationCity?: string | null
  locationState?: string | null
  locationCountry?: string | null
  locations?: string[] | null
  locationStatesList?: string[] | null // loc_states: every US state the crawler resolved, primary first
  externalJobId?: string | null
  requisitionId?: string | null
  repostKey?: string | null
  descHash?: string | null
  // The crawler's row id (ncrawl jobs.fingerprint): the stable link crawler backfills join on.
  crawlerFingerprint?: string | null
  // O*NET-SOC occupation matched by the crawler (optional like the fields above).
  socCode?: string | null
  socTitle?: string | null
  // Times the crawler saw this listing close and come back (jobs.reopen_count).
  reopenCount?: number | null
  // The same role seen before / listed twice (crawler repost_groups.py): times it came
  // back, its original first-seen date (ISO), how many other copies this one stands
  // for, and — on a second copy — the url of the copy shown. A second copy is never
  // put on the board: it is archived as 'duplicate' (a current job, not a past one).
  repostCount?: number | null
  repostFirstSeenAt?: string | null
  duplicateCount?: number | null
  duplicateOf?: string | null
  // The person the source names as the job's contact or poster (ncrawl jobs.recruiter_name).
  // Optional like the fields above: left out, the stored value is untouched.
  recruiterName?: string | null
  // The crawler's function code (engineering, data_ai, …; ncrawl taxonomy + function_fallback),
  // stored as its display label in targetFunction (job-functions.ts). Optional like the fields above.
  function?: string | null
  // private | government | non-profit | academia (ncrawl/sector.py). Optional.
  employerSector?: string | null
  // Hard requirements read from the full posting (ncrawl/requirements.py): a list of
  // { flag, …, evidence }. Optional; an empty list clears what the row held.
  requirementFlags?: unknown
  // AI skills read from the full posting (ncrawl/ai_skills.py): taxonomy item ids, their groups,
  // and the AI tools / certifications the text names. Optional; left out, the stored values stay.
  aiSkillGroups?: unknown
  aiSkillItems?: unknown
  aiToolsNamed?: unknown
  aiCertsNamed?: unknown
  // Who the posting says it welcomes (ncrawl/posting_signals.py): career_changer_welcome /
  // ai_upskilled_welcome / high_eq. Optional; left out, the stored value stays; [] clears it.
  postingSignals?: unknown
  // The phrase that set postingSignals' no_experience_ok (ncrawl/entry_signals.py); null clears it. Optional.
  noExperiencePhrase?: unknown
  // The phrase that set postingSignals' training_provided (ncrawl/entry_signals.py); null clears it. Optional.
  trainingPhrase?: unknown
  // The broader AI-exposed metric (ai_profile): exposed, which rules fired, any AI mention, and
  // the text the AI fields were read from (full | twin | excerpt). Optional, like the above.
  aiExposed?: unknown
  aiExposureWhy?: unknown
  aiMention?: unknown
  aiBasis?: unknown
  // When the crawler last confirmed the posting is up (ISO; ncrawl jobs.last_seen or a live
  // liveness check, whichever is later). Stored as lastVerifiedAt; optional.
  lastVerifiedAt?: string | null
  // From the employer's own careers site / ATS (ncrawl master-list.py direct_listing): never
  // aged out by posted date while the crawl still sends it. Optional; left out, the row keeps it.
  directListing?: boolean
  // Bulk imports from employers' job systems (scripts/jobsreport/import): 'bulk_import' marks new rows so the crawler's full-sync
  // finalize (addedBy 'ncrawl') never archives them. Honoured on create only; any other value is ignored.
  addedBy?: 'bulk_import'
}

interface ImportRequestBody {
  jobs?: ImportJobInput[]
  dryRun?: boolean
  // Single-call full sync: archive every 'ncrawl' row whose url isn't in
  // this batch. A --limit test run or a partial batch MUST leave this
  // false/omitted, or it will archive every real listing that just isn't
  // in the small test batch.
  fullSync?: boolean
  // Batched full sync, last step: archive every 'ncrawl' row not confirmed
  // since `startedAt` (the moment the run's first batch was sent).
  /**
   * `sourceNames` (up to MAX_FINALIZE_SOURCES exact sourceName values) finalizes only those sources: a crawl split over days finalizes
   * each day's sources as it finishes them. Without it, every ncrawl row is in scope (a full sync).
   */
  finalizeSync?: { startedAt: string; force?: boolean; sourceNames?: string[] }
  // Daily refresh of bulk-imported jobs (scripts/jobsreport/import): the urls the employer's system still lists. Stamps the
  // 'bulk_import' rows among them confirmed and live again, writes nothing else, reads no posting text, and answers with the urls it
  // held (the sender posts the rest in full).
  confirmUrls?: string[]
  // Professional internships are kept (stored with employmentType 'internship') unless this is false.
  keepInternships?: boolean
}

function isValidJob(job: unknown): job is ImportJobInput {
  if (!job || typeof job !== 'object') return false
  const j = job as Record<string, unknown>
  return typeof j.title === 'string' && j.title.trim().length > 0 && typeof j.companyName === 'string' && j.companyName.trim().length > 0 && typeof j.url === 'string' && j.url.trim().length > 0
}

// internship: a professional internship or co-op kept by professionalInternship (stored with employmentType 'internship').
type Screened = { job: ImportJobInput; level: string; internship?: boolean }

function screen(jobs: unknown[], keepInternships = true) {
  const kept: Screened[] = []
  const skipped: { url: string | null; reason: string }[] = []
  const seen = new Set<string>()
  for (const job of jobs) {
    if (!isValidJob(job)) {
      skipped.push({ url: (job as { url?: string })?.url ?? null, reason: 'missing required field (title, companyName, or url)' })
      continue
    }
    if (seen.has(job.url)) continue
    seen.add(job.url)
    // We don't carry Adzuna's listings (owner, 2026-12-29): their terms need a paid plan and a credit on every advert.
    if (isAdzunaUrl(job.url)) {
      skipped.push({ url: job.url, reason: 'Adzuna listing' })
      continue
    }
    // Internships are a journey of the core product (owner, 2026-12-21; docs/internship-journey.md): a professional one
    // (degree-track field, professionalInternship) is kept nationally with employmentType 'internship' at the entry level,
    // for the student board, the Higher Ed portals and org boards that opt in. The mid-career member board, alumni jobs
    // and job-search emails still drop that type (notInternshipWhere, isInternshipJob). Other internships stay out.
    // keepInternships: false (or NATIONAL_INTERNSHIPS=off) turns it off for a run.
    if (isInternshipJob({ title: job.title, employmentType: job.employmentType }) || professionalInternship(job.title)) {
      const location = cleanLocation(job.location)
      if (keepInternships && professionalInternship(job.title) && isUsLocation(location)) {
        kept.push({ job, level: INTERNSHIP_LEVEL, internship: true })
      } else {
        skipped.push({ url: job.url, reason: keepInternships ? 'internship outside a degree-track field (or outside the US)' : 'internship (internships off for this run)' })
      }
      continue
    }
    const verdict = screenImportedJob(job.title, job.location, { schoolContext: job.schoolContext === true, recentGraduate: job.pathwaysRecentGraduates === true, description: job.description, companyName: job.companyName })
    if (!verdict.keep) {
      skipped.push({ url: job.url, reason: verdict.reason })
      continue
    }
    kept.push({ job, level: verdict.level })
  }
  return { kept, skipped }
}

// The salary columns are 32-bit integers; a garbled source value ("142037156822")
// used to fail the whole row. Anything that can't be a salary is dropped instead.
function storableSalary(n: number | null | undefined): number | null {
  return typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 2_147_483_647 ? Math.round(n) : null
}

// The years-of-experience requirement, read from the FULL description the sender
// sent; null when the text names none. Left out when
// there is no description, so a row keeps what it holds.
function yearsRequiredOf(description: string | null | undefined) {
  if (!description?.trim()) return {}
  const years = parseYearsRequired(description)
  return { yearsRequired: years ? (years as unknown as Prisma.InputJsonValue) : Prisma.DbNull }
}

// The record is worked out once per job and kept for the request: the steps below ask for it 2 to 5 times each, and it reads the full
// posting text every time (skills, requirements, years, pay), which made this route a fifth of the site's CPU (2026-12-29). Treat the
// result as read-only; copy it before changing it.
const rowDataCache = new WeakMap<Screened, ReturnType<typeof buildRowData>>()
function rowData(k: Screened): Readonly<ReturnType<typeof buildRowData>> {
  let data = rowDataCache.get(k)
  if (!data) {
    data = buildRowData(k)
    rowDataCache.set(k, data)
  }
  return data
}

function buildRowData(k: Screened) {
  const base = baseRowData(k)
  // A campus or office name the crawler could not place ("Belknap Campus", "HQ_Louisville"): the town it stands for.
  if (base.locationState) return base
  const alias = employerAliasPlace(k.job.url, k.job.location)
  return alias
    ? { ...base, locationCity: alias.city, locationState: alias.state, locationCountry: 'US', locationStates: base.locationStates?.length ? base.locationStates : [alias.state] }
    : base
}

function baseRowData({ job, level, internship }: Screened) {
  const optional = importOptionalFields(job)
  const skills = skillsFrom(job.title, job.description)
  const sentFunction = 'function' in job && job.function !== undefined ? functionLabelForTitle(job.function, job.title) : null
  return {
    // Sub-function (sub-functions.ts): allowlisted title patterns / O*NET codes within the job's function.
    subFunction: subFunctionFor({
      title: job.title,
      fn: sentFunction ?? inferFunctionFromTitle(job.title.trim()),
      soc: (optional as { socCode?: string | null }).socCode ?? null,
    }),
    ...optional,
    ...importSpecFields(job, (l) => statesFromLocation(l).states, US_STATE_CODES),
    ...yearsRequiredOf(job.description),
    ...('recruiterName' in job && job.recruiterName !== undefined ? { recruiterName: importText(job.recruiterName, 120) } : {}),
    title: job.title.trim(),
    // A board the crawler files under the wrong employer (board-employer-overrides.ts) takes its owner's name.
    companyName: boardEmployerOverride(job.url) ?? displayCompanyName(job.companyName.trim()),
    location: cleanLocation(job.location),
    // The full posting text (capped at 50k characters), not an excerpt: aggregator feeds
    // (Jooble, Talent.com) and Google for Jobs want the employer's whole description.
    description: fullDescriptionOf(job.description),
    skills,
    // O*NET skills / tools the full posting names (text-skill-ids.ts): the board's skills criterion.
    skillIds: [...textSkillIds(job.title, job.description, skills.join(' , '))].sort(),
    level,
    sourceCategory: job.sourceCategory?.trim() || null,
    badges: job.badges ?? [],
    salaryMin: storableSalary(job.salaryMin),
    salaryMax: storableSalary(job.salaryMax),
    salaryCurrency: job.salaryCurrency?.trim() || null,
    postedAt: postedDate(job.postedAt),
    sourceCount: typeof job.sourceCount === 'number' && job.sourceCount > 0 ? job.sourceCount : null,
    sourceName: job.sourceName?.trim() || null,
    industry: canonicalIndustry(job.industry),
    ...('function' in job && job.function !== undefined ? { targetFunction: functionLabelForTitle(job.function, job.title) } : {}),
    ...('employerSector' in job && job.employerSector !== undefined
      ? { employerSector: isEmployerSector(job.employerSector) ? job.employerSector : null }
      : {}),
    ...requirementFieldsOf(job),
    // AI skills (ai-skills.ts): known ids only; groups follow from the items.
    ...importAiSkillFields(job),
    // Posting signals (posting-signals.ts): known ids only.
    ...importPostingSignalFields(job),
    ...('noExperiencePhrase' in job && job.noExperiencePhrase !== undefined
      ? { noExperiencePhrase: typeof job.noExperiencePhrase === 'string' && job.noExperiencePhrase.trim() ? job.noExperiencePhrase.trim().slice(0, 240) : null }
      : {}),
    ...('trainingPhrase' in job && job.trainingPhrase !== undefined
      ? { trainingPhrase: typeof job.trainingPhrase === 'string' && job.trainingPhrase.trim() ? job.trainingPhrase.trim().slice(0, 240) : null }
      : {}),
    ...(typeof job.directListing === 'boolean' ? { directListing: job.directListing } : {}),
    ...(internship ? { employmentType: 'internship' } : {}),
  }
}

// Requirement flags as sent, validated (requirements.ts), plus the tag string the
// board filters on. Left out when the sender didn't send them, so a row keeps what it holds.
function requirementFieldsOf(job: ImportJobInput) {
  if (!('requirementFlags' in job) || job.requirementFlags === undefined) return {}
  const flags = parseRequirementFlags(job.requirementFlags)
  // Ours, not the crawler's: a posting for people outside the US ("Remote from Latin America"; foreign-remote.ts).
  if (!flags.some((f) => f.flag === 'outside_us') && notOpenToUsResidents(`${job.title} ${job.description ?? ''}`)) flags.push({ flag: 'outside_us' })
  return {
    requirementFlags: flags.length ? (flags as unknown as Prisma.InputJsonValue) : Prisma.DbNull,
    requirementTags: requirementTagsFor(flags),
  }
}

type RowData = ReturnType<typeof rowData>

// Prisma.DbNull (a JSON column set to SQL NULL) reads back as null, and jsonb
// hands objects back with its own key order — compare with keys sorted.
function comparable(v: unknown): string {
  const norm = (x: unknown): unknown => {
    if (x === Prisma.DbNull || x === undefined || x === null) return null
    if (Array.isArray(x)) return x.map(norm)
    if (x instanceof Date) return x.toISOString()
    if (typeof x === 'object') return Object.fromEntries(Object.keys(x as object).sort().map((k) => [k, norm((x as Record<string, unknown>)[k])]))
    return x
  }
  return JSON.stringify(norm(v))
}

function changed(before: Record<string, unknown>, after: RowData): boolean {
  return (Object.keys(after) as (keyof RowData)[]).some((k) => comparable(before[k]) !== comparable(after[k]))
}

// The company's job-opening history (CompanyJobOpening) and each job's market pay.
// Best-effort: a history write must never fail the import itself.
// Market pay is priced here only for `priceUrls`: jobs new to the board, jobs whose content changed and jobs that just got their
// company (so their opening is new). A job seen again unchanged already carries its price, and an opening whose fields change is
// repriced by the nightly hiring-index pass (it reprices openings updated since the last run). Pricing every job in every batch was
// ~1,000 statements a day that changed ~32 rows each: #41 and #59 by database time in the 2026-11-18 statement stats.
async function recordOpenings(kept: Screened[], companyIdOf: (k: Screened) => string | null, now: Date, priceUrls: Set<string>) {
  try {
    const rows: OpeningRow[] = []
    for (const k of kept) {
      const companyId = companyIdOf(k)
      if (!companyId) continue
      const data = rowData(k)
      const row = buildOpeningRow({ ...data, url: k.job.url }, companyId, 'import', { firstSeenAt: now, lastSeenAt: now, closedAt: null })
      if (row) rows.push(row)
    }
    await upsertOpenings(rows)
    const toPrice = rows.map((r) => r.url).filter((u) => priceUrls.has(u))
    if (toPrice.length > 0) await applyMarketPay(toPrice)
  } catch (error) {
    console.error('jobs import: could not record company openings', error)
  }
}

// Structured benefits, for the jobs whose sender included them. Stored with raw
// SQL once the columns exist (great-employers-data.ts); best-effort, like the
// opening history — a benefits write must never fail the import.
async function recordBenefits(kept: Screened[]) {
  try {
    const rows = kept.flatMap((k) => {
      const f = importBenefitsFields(k.job)
      return 'benefitsStrong' in f ? [{ url: k.job.url, benefits: f.benefits ?? null, benefitsStrong: f.benefitsStrong ?? null }] : []
    })
    for (let i = 0; i < rows.length; i += 1000) await writeJobBenefits(rows.slice(i, i + 1000))
  } catch (error) {
    console.error('jobs import: could not record benefits', error)
  }
}

// A second copy of a listed role (job-status.ts 'duplicate'): a copy already on the
// board is archived with closeReason 'duplicate' (its company-history row follows at the
// next finalize or the nightly hiring index — closeArchivedOpenings); a new one is not created. Confirmed, so finalize leaves it be.
// duplicateOfId keeps the row that replaced it, so a bad batch can be undone (src/lib/jobs/direct-replacement.ts).
async function collapseDuplicates(plan: CollapsePlan, now: Date): Promise<number> {
  if (plan.collapse.length === 0) return 0
  let count = 0
  for (let i = 0; i < plan.collapse.length; i += 500) {
    const part = plan.collapse.slice(i, i + 500)
    count += await prisma.$executeRaw`
      UPDATE "ExclusiveJobPosting" p
      SET "archivedAt" = ${now}, "closeReason" = 'duplicate', "lastConfirmedAt" = ${now}, "duplicateOfId" = COALESCE(NULLIF(v.pid, ''), p."duplicateOfId")
      FROM unnest(${part.map((c) => c.url)}::text[], ${part.map((c) => c.primaryId ?? '')}::text[]) AS v(url, pid)
      WHERE p.url = v.url AND p."addedBy" = 'ncrawl'
        AND (p."archivedAt" IS NULL OR p."closeReason" IS DISTINCT FROM 'duplicate' OR (v.pid <> '' AND p."duplicateOfId" IS DISTINCT FROM v.pid))`
  }
  return count
}

// Which second copies may be collapsed now: a third party's copy (Jooble and the like) only into a direct row that is on the board,
// open and verified in the last 14 days, up to a per-request cap. The rest stay as normal rows (see below).
async function planDuplicateCollapses(duplicates: Screened[], now: Date): Promise<CollapsePlan> {
  if (duplicates.length === 0) return planCollapses([], new Map(), now)
  const dupUrls = duplicates.map((k) => k.job.url)
  const primaryUrls = [...new Set(duplicates.map((k) => (k.job.duplicateOf as string).trim()))]
  const [existingDups, primaries] = await Promise.all([
    prisma.exclusiveJobPosting.findMany({ where: { url: { in: dupUrls } }, select: { url: true, sourceCategory: true } }),
    prisma.exclusiveJobPosting.findMany({ where: { url: { in: primaryUrls } }, select: { id: true, url: true, archivedAt: true, lastVerifiedAt: true, directListing: true, sourceCategory: true } }),
  ])
  const existingByDupUrl = new Map(existingDups.map((e) => [e.url, e]))
  const primariesByUrl = new Map<string, PrimaryRow>(primaries.map((p) => [p.url, p]))
  return planCollapses(
    duplicates.map((k) => ({ url: k.job.url, duplicateOf: (k.job.duplicateOf as string).trim(), existing: existingByDupUrl.get(k.job.url) ?? null })),
    primariesByUrl,
    now,
  )
}

// The crawler's "last seen up" time for a job, never in the future.
function verifiedAtOf(k: Screened): Date | null {
  const v = k.job.lastVerifiedAt
  if (typeof v !== 'string' || !v) return null
  const d = new Date(v)
  return Number.isNaN(d.getTime()) || d.getTime() > Date.now() + 60_000 ? null : d
}

async function closeOpeningsSafely() {
  try {
    await closeArchivedOpenings()
  } catch (error) {
    console.error('jobs import: could not close archived openings', error)
  }
}

// Archives every ncrawl row the run didn't confirm and records WHY (job-status.ts):
// past its freshness window (director and above 60 days, others 30, from the posted
// date or else the import date; a direct employer listing only past the 365-day
// backstop) → 'aged_out', since the crawl's export drops it even if it is still up;
// otherwise the employer stopped listing it → 'removed'. The same rows the old
// updateMany archived, one batch at a time (see archive-in-batches.ts).
async function archiveStaleBatch(startedAt: Date, now: Date, limit: number, sourceNames: string[] | null): Promise<number> {
  const senior = seniorWindowLevels(levelsInAnyGroup())
  return prisma.$executeRaw`
    UPDATE "ExclusiveJobPosting"
    SET "archivedAt" = ${now},
        "closeReason" = CASE
          WHEN COALESCE("postedAt", "createdAt") < ${now}::timestamp - make_interval(days => CASE WHEN "directListing" THEN ${DIRECT_MAX_AGE_DAYS}::int WHEN "level" = ANY(${senior}::text[]) THEN ${FRESH_DAYS_SENIOR}::int ELSE ${FRESH_DAYS_DEFAULT}::int END)
          THEN 'aged_out' ELSE 'removed' END
    WHERE "id" IN (
      SELECT "id" FROM "ExclusiveJobPosting"
      WHERE "addedBy" = 'ncrawl' AND "archivedAt" IS NULL
        AND ("lastConfirmedAt" IS NULL OR "lastConfirmedAt" < ${startedAt})
        ${sourceNames ? Prisma.sql`AND "sourceName" = ANY(${sourceNames}::text[])` : Prisma.empty}
      LIMIT ${limit}
    )
  `
}

async function finalize(startedAt: Date, force: boolean, dryRun: boolean, sourceNames: string[] | null = null) {
  // Per-source (sourceNames): only those sources' live ncrawl rows are in scope, through ExclusiveJobPosting_ncrawl_live_source_idx
  // (prisma/manual/exclusive-job-posting-ncrawl-source-idx.sql).
  const scope = { addedBy: 'ncrawl', archivedAt: null, ...(sourceNames ? { sourceName: { in: sourceNames } } : {}) }
  const stale = { ...scope, OR: [{ lastConfirmedAt: null }, { lastConfirmedAt: { lt: startedAt } }] }
  const [live, wouldArchive] = await Promise.all([prisma.exclusiveJobPosting.count({ where: scope }), prisma.exclusiveJobPosting.count({ where: stale })])
  const scopeLabel = sourceNames ? `live ncrawl jobs in these ${sourceNames.length} sources` : 'live ncrawl jobs'
  const guarded = !sourceNames || live >= SCOPED_GUARD_MIN_LIVE
  if (!force && guarded && live > 0 && wouldArchive / live > MAX_ARCHIVE_SHARE) {
    return NextResponse.json(
      {
        error: `Refusing to archive ${wouldArchive} of ${live} ${scopeLabel} (over ${MAX_ARCHIVE_SHARE * 100}%). That usually means the crawl broke. Check the run, then re-send with force: true if the drop is real.`,
        wouldArchive,
        live,
        ...(sourceNames ? { sources: sourceNames.length } : {}),
      },
      { status: 409 }
    )
  }
  if (dryRun) return NextResponse.json({ dryRun: true, wouldArchive, live, ...(sourceNames ? { sources: sourceNames.length } : {}) })
  const now = new Date()
  const { archived: archivedCount, done } = await archiveInBatches((limit) => archiveStaleBatch(startedAt, now, limit, sourceNames))
  // Out of time with rows left: the caller finalizes again with the same startedAt and this picks up where it stopped.
  if (!done) return NextResponse.json({ archived: archivedCount, live: live - archivedCount, done: false, ...(sourceNames ? { sources: sourceNames.length } : {}) })
  // A per-source finalize leaves the openings and the board copy to the nightly jobs: the company hiring index closes the openings of
  // postings archived since its last run, and triggers keep the board's narrow copy in step. The full close and reconcile below read
  // every archived posting, too heavy to run after each of many small finalizes a day.
  if (sourceNames) return NextResponse.json({ archived: archivedCount, live: live - archivedCount, done: true, sources: sourceNames.length })
  await closeOpeningsSafely()
  // The board's narrow copy of this table is kept in step by triggers; after a
  // full sync, check it (and repair any drift) once the response is sent.
  after(() =>
    reconcileBoardLightRows()
      .then((r) => console.log('jobs import: board light rows reconciled', r))
      .catch((error) => console.error('jobs import: board light rows reconcile failed', error))
  )
  return NextResponse.json({ archived: archivedCount, live: live - archivedCount, done: true })
}

/**
 * Each real finalize leaves a ledger row (job ncrawl-finalize, src/lib/cron/schedule.ts EXTERNAL_JOBS): OK when it archived (or archived a
 * batch and will be called again), FAILED when it was refused or threw. The watchdog emails when it fails or when none has run for 7 days,
 * because until one runs the listings the crawl dropped stay live. A dry run is not recorded.
 */
async function finalizeRecorded(startedAt: Date, force: boolean, dryRun: boolean, sourceNames: string[] | null): Promise<Response> {
  if (dryRun) return finalize(startedAt, force, dryRun, sourceNames)
  const began = new Date()
  try {
    const response = await finalize(startedAt, force, dryRun, sourceNames)
    const text = await response.clone().text().catch(() => '')
    let message: string | null = null
    try {
      message = (JSON.parse(text) as { error?: string }).error ?? null
    } catch {}
    await recordExternalRun('ncrawl-finalize', {
      status: response.ok ? 'OK' : 'FAILED',
      startedAt: began,
      error: response.ok ? null : `Responded ${response.status}: ${message ?? text}`,
      detail: text,
    })
    return response
  } catch (error) {
    await recordExternalRun('ncrawl-finalize', { status: 'FAILED', startedAt: began, error: error instanceof Error ? error.message : String(error) })
    throw error
  }
}

export async function POST(request: NextRequest) {
  const authHeader = request.headers.get('authorization')
  if (!isBearerAuthorized(authHeader, process.env.NC_ATS_API_KEY) && !isBearerAuthorized(authHeader, process.env.NC_IMPORT_KEY_CLOUD)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  let body: ImportRequestBody
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
  }

  if (Array.isArray(body.confirmUrls)) {
    const urls = body.confirmUrls.filter((u): u is string => typeof u === 'string' && u.length > 0 && u.length < 2000).slice(0, 5000)
    const now = new Date()
    const held = urls.length && body.dryRun
      ? await prisma.$queryRaw<{ url: string }[]>`
          SELECT "url" FROM "ExclusiveJobPosting"
          WHERE "url" = ANY(${urls}::text[]) AND "addedBy" = 'bulk_import'
            AND ("archivedAt" IS NULL OR "closeReason" IN ('removed', 'aged_out'))`
      : urls.length
      ? await prisma.$queryRaw<{ url: string }[]>`
          UPDATE "ExclusiveJobPosting"
          SET "lastVerifiedAt" = ${now}, "lastConfirmedAt" = ${now},
              "archivedAt" = CASE WHEN "closeReason" IN ('removed', 'aged_out') THEN NULL ELSE "archivedAt" END,
              "closeReason" = CASE WHEN "closeReason" IN ('removed', 'aged_out') THEN NULL ELSE "closeReason" END
          WHERE "url" = ANY(${urls}::text[]) AND "addedBy" = 'bulk_import'
            AND ("archivedAt" IS NULL OR "closeReason" IN ('removed', 'aged_out'))
          RETURNING "url"`
      : []
    return NextResponse.json({ sent: urls.length, confirmed: held.length, confirmedUrls: held.map((r) => r.url) })
  }

  if (body.finalizeSync) {
    const startedAt = new Date(body.finalizeSync.startedAt)
    if (Number.isNaN(startedAt.getTime())) {
      return NextResponse.json({ error: 'finalizeSync.startedAt must be an ISO timestamp' }, { status: 400 })
    }
    const raw = body.finalizeSync.sourceNames
    let sourceNames: string[] | null = null
    if (raw !== undefined) {
      if (!Array.isArray(raw) || raw.some((n) => typeof n !== 'string' || !n.trim())) {
        return NextResponse.json({ error: 'finalizeSync.sourceNames must be a list of source names (sourceName as sent with each job)' }, { status: 400 })
      }
      sourceNames = [...new Set(raw)]
      if (sourceNames.length === 0 || sourceNames.length > MAX_FINALIZE_SOURCES) {
        return NextResponse.json({ error: `finalizeSync.sourceNames must name 1 to ${MAX_FINALIZE_SOURCES} sources; split a longer list over several calls` }, { status: 400 })
      }
    }
    return finalizeRecorded(startedAt, !!body.finalizeSync.force, !!body.dryRun, sourceNames)
  }

  if (!Array.isArray(body.jobs)) {
    return NextResponse.json({ error: '"jobs" must be an array' }, { status: 400 })
  }
  body.jobs = atOneAddress(body.jobs)

  const screened = screen(body.jobs, body.keepInternships !== false && process.env.NATIONAL_INTERNSHIPS !== 'off')
  const skipped = screened.skipped
  // Second copies of a role already listed elsewhere: collapsed, never on the board.
  const isDuplicate = (k: Screened) => typeof k.job.duplicateOf === 'string' && !!k.job.duplicateOf.trim() && k.job.duplicateOf.trim() !== k.job.url
  const duplicates = screened.kept.filter(isDuplicate)
  const collapsePlan = await planDuplicateCollapses(duplicates, new Date())
  const collapseUrls = new Set(collapsePlan.collapse.map((c) => c.url))
  // A duplicate whose collapse is blocked (its direct row is not yet live) stays an ordinary row: confirmed and updated as usual,
  // so the finalize step does not archive a job that may still be open.
  const kept = screened.kept.filter((k) => !isDuplicate(k) || !collapseUrls.has(k.job.url))
  const urls = kept.map((k) => k.job.url)
  const existing = await prisma.exclusiveJobPosting.findMany({
    where: { url: { in: urls } },
    select: {
      id: true, url: true, title: true, companyName: true, location: true, description: true, skills: true, level: true,
      sourceCategory: true, badges: true, salaryMin: true, salaryMax: true, salaryCurrency: true,
      postedAt: true, sourceCount: true, sourceName: true, industry: true, companyId: true,
      employmentType: true, payPeriod: true, paySource: true, workArrangement: true, compensationType: true,
      locationCity: true, locationState: true, locationCountry: true, locationStates: true, externalJobId: true,
      requisitionId: true, repostKey: true, descHash: true, crawlerFingerprint: true, yearsRequired: true, socCode: true, socTitle: true, reopenCount: true,
      repostCount: true, repostFirstSeenAt: true, duplicateCount: true, recruiterName: true,
      targetFunction: true, employerSector: true, requirementFlags: true, requirementTags: true, subFunction: true, skillIds: true,
      aiSkillGroups: true, aiSkillItems: true, aiToolsNamed: true, aiCertsNamed: true, postingSignals: true, noExperiencePhrase: true, trainingPhrase: true, directListing: true,
      aiExposed: true, aiExposureWhy: true, aiMention: true, aiBasis: true,
      archivedAt: true, closeReason: true,
    },
  })
  const existingByUrl = new Map(existing.map((e) => [e.url, e]))
  const toCreate = kept.filter((k) => !existingByUrl.has(k.job.url))
  // A posting our liveness check found dead (closeReason 'expired_checked': the crawler's
  // check, or a member's click) stays closed unless the crawler has seen it up since.
  const staysClosed = (k: Screened) => {
    const e = existingByUrl.get(k.job.url)
    if (!e?.archivedAt || e.closeReason !== 'expired_checked') return false
    const seen = verifiedAtOf(k)
    return !seen || seen <= e.archivedAt
  }
  const toUpdate = kept.filter((k) => existingByUrl.has(k.job.url) && !staysClosed(k))

  if (body.dryRun) {
    return NextResponse.json({
      dryRun: true,
      wouldCreate: toCreate.length,
      wouldUpdate: toUpdate.length,
      wouldCollapse: collapsePlan.collapse.length,
      wouldCollapseThirdParty: collapsePlan.guardedCollapses,
      collapseBlocked: collapsePlan.blocked,
      wouldArchive: body.fullSync
        ? await prisma.exclusiveJobPosting.count({ where: { addedBy: 'ncrawl', archivedAt: null, url: { notIn: urls } } })
        : 0,
      skipped,
    })
  }

  const now = new Date()
  const expiresAt = new Date(now.getTime() + THIRTY_DAYS_MS)

  // Every job is tied to its directory Company: new rows at create, older rows that
  // were never linked on their next import.
  const unlinked = toUpdate.filter((k) => !existingByUrl.get(k.job.url)!.companyId)
  const companyIds = await linkPostingsToCompanies([...toCreate, ...unlinked].map((k) => rowData(k).companyName))

  if (toCreate.length > 0) {
    await prisma.exclusiveJobPosting.createMany({
      data: toCreate.map((k) => ({
        ...rowData(k),
        companyId: companyIds.get(rowData(k).companyName) ?? null,
        url: k.job.url,
        addedBy: k.job.addedBy === 'bulk_import' ? 'bulk_import' : 'ncrawl',
        source: 'ats_feed',
        status: 'approved',
        postingType: 'direct',
        contactName: null,
        expiresAt,
        lastConfirmedAt: now,
        lastVerifiedAt: verifiedAtOf(k),
      })),
      skipDuplicates: true,
    })
  }

  // Every row still in the feed is reconfirmed in one statement; only rows
  // whose content actually changed get their own update.
  let edits: Screened[] = []
  if (toUpdate.length > 0) {
    await prisma.exclusiveJobPosting.updateMany({
      where: { id: { in: toUpdate.map((k) => existingByUrl.get(k.job.url)!.id) } },
      data: { archivedAt: null, closeReason: null, expiresAt, lastConfirmedAt: now },
    })
    for (const k of unlinked) {
      const companyId = companyIds.get(rowData(k).companyName)
      if (companyId) await prisma.exclusiveJobPosting.updateMany({ where: { url: k.job.url, companyId: null }, data: { companyId } })
    }
    // A payload with no usable posting date (none, or one still to come) keeps the date the row has: without one the job sorts last.
    const editData = (k: Screened) => ({ ...rowData(k), postedAt: rowData(k).postedAt ?? existingByUrl.get(k.job.url)!.postedAt })
    edits = toUpdate.filter((k) => changed(existingByUrl.get(k.job.url)!, editData(k)))
    for (let i = 0; i < edits.length; i += 100) {
      await prisma.$transaction(
        edits.slice(i, i + 100).map((k) => {
          const data = editData(k)
          // A payload with no description (an older exporter) must not erase one we already hold.
          if (!data.description) {
            delete (data as { description?: unknown }).description
            delete (data as { skills?: unknown }).skills
          }
          return prisma.exclusiveJobPosting.update({ where: { url: k.job.url }, data })
        })
      )
    }
  }

  // lastVerifiedAt only ever moves forward (stampVerified keeps the later of the two).
  await stampVerified(toUpdate.flatMap((k) => {
    const at = verifiedAtOf(k)
    return at ? [{ url: k.job.url, at }] : []
  }))
  const collapsed = await collapseDuplicates(collapsePlan, now)
  const priceUrls = new Set([...toCreate, ...edits, ...unlinked].map((k) => k.job.url))
  // An internship is not a job opening: the hiring index and company opening history leave it out.
  await recordOpenings(kept.filter((k) => !staysClosed(k) && !k.internship), (k) => existingByUrl.get(k.job.url)?.companyId ?? companyIds.get(rowData(k).companyName) ?? null, now, priceUrls)
  await recordBenefits(kept)
  // "Relocation assistance mentioned" (relocation-network.ts): only new or changed jobs, whose full text is in this payload. Fails soft.
  await recordRelocationMentions([...toCreate, ...edits].map((k) => ({ url: k.job.url, description: k.job.description })))

  let archived = 0
  if (body.fullSync) {
    const result = await prisma.exclusiveJobPosting.updateMany({
      where: { addedBy: 'ncrawl', archivedAt: null, url: { notIn: urls } },
      // Small single-call runs only; the batched finalize below tells removed from aged out.
      data: { archivedAt: new Date(), closeReason: 'removed' },
    })
    archived = result.count
    await closeOpeningsSafely()
  }

  return NextResponse.json({ created: toCreate.length, updated: toUpdate.length, archived, collapsed, collapseBlocked: collapsePlan.blocked, skipped })
}
