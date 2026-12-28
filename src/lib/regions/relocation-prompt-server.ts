import 'server-only'
import { prisma } from '@/lib/prisma'
import { memoTtl } from '@/lib/db/heavy'
import { captureServerEvent } from '@/lib/posthog/server'
import { costsFor, pctDiff, shortName, valueInHomeDollars } from '@/lib/market/area-costs'
import { currentMetro } from '@/lib/workforce/metro-compare-data'
import { parseRelocation } from '@/lib/journey/relocation'
import { readSearchExpansion } from '@/lib/profile/search-expansion'
import { FIT_CANDIDATE_SELECT } from '@/lib/jobs/job-fit-bucket'
import { metroTownName, regionCountyOf, type RegionJob } from './region-board'
import { loadRegionView } from './region-board-server'
import { rankForMember } from './region-fit-server'
import { regionForOrg } from './region-org'
import type { RegionConfig } from './regions'
import {
  MIN_PAID_JOBS, SAMPLE_SUGGESTED, beforeShow, emailedThisWeek, mayPrompt, median, occupationPhrase, openToRegion, pickPrompt, promptStateOf, suggestedRelocationOn,
  type PromptEvent, type PromptSource, type PromptState, type RegionMatch, type SuggestedCounts,
} from './relocation-prompt'

// Database side of "Suggested on NextChapter" (rules in relocation-prompt.ts).
//
// Data use:
//   - The partner organizations: one read of the Institution rows with the flag on (a handful, ~1 KB each), held ten minutes per instance.
//   - The region's jobs: the region board's shared snapshot (region-board-server.ts, held an hour across instances), read anyway by
//     the board; the member's fit is worked out in memory with no read of its own.
//   - Home: nothing more for a member who said they would not move (the check reads the profile Home already has). For one who would,
//     the snapshot above and no row of their own. One small JSON write when they press Not now, Not interested or Let <org> help.
//   - Tuesday Market Update, only when a partner is live: one id query over the week's recipients (~40 B a row) and the profiles of
//     those open to moving (at most 2,000 × ~1.5 KB; 43 people on 2026-12-21), then one small JSON write per email that carries it.
//   - The organization's report: one grouped count over AnalyticsEvent by (event, createdAt) for the period (~4 rows back), one count
//     of MoverCheckIn rows. Under 0.01 GB a day in all.

type FitProfile = Parameters<typeof rankForMember>[2]
export type PromptProfile = FitProfile & { id: string; journeyDetails: unknown; isSampleData?: boolean | null }

export interface LivePartner {
  id: string
  slug: string
  name: string
  region: RegionConfig
}

/** Real, paid organizations with the flag on, and the region each one's board covers. Demo organizations are never here. */
export const livePartners = memoTtl(10 * 60_000, () => 'all', async (): Promise<LivePartner[]> => {
  const rows = await prisma.institution.findMany({
    where: { isDemo: false, enabledFeatures: { path: ['suggestedRelocation'], equals: true } },
    select: { id: true, slug: true, name: true, programBrandName: true, plan: true, isDemo: true, enabledFeatures: true },
    take: 50,
  })
  const out: LivePartner[] = []
  for (const r of rows) {
    if (!suggestedRelocationOn(r)) continue
    const region = regionForOrg(r.enabledFeatures)
    if (region && !out.some((p) => p.region.slug === region.slug)) out.push({ id: r.id, slug: r.slug, name: r.programBrandName ?? r.name, region })
  }
  return out
})

export async function livePartnerFor(regionSlug: string): Promise<LivePartner | null> {
  return (await livePartners().catch(() => [])).find((p) => p.region.slug === regionSlug) ?? null
}

const NOT_A_FIELD = new Set(['general', 'other', ''])
function fieldOf(p: Pick<FitProfile, 'targetFunction' | 'primaryFunction'>): string | null {
  for (const f of [p.targetFunction, p.primaryFunction]) if (f && !NOT_A_FIELD.has(f.trim().toLowerCase())) return f
  return null
}

/** The quick test on the profile alone (no read): did the member say they would move, or add other places to their search? */
export function mightMove(p: Pick<FitProfile, 'openToRelocation' | 'searchExpansion'> & { journeyDetails: unknown; isSampleData?: boolean | null }): boolean {
  if (p.isSampleData) return false
  const r = parseRelocation(p.journeyDetails, p.openToRelocation)
  if (r.scope === 'ANYWHERE' || r.scope === 'STATES') return true
  const e = readSearchExpansion(p.searchExpansion)
  return e.states.length > 0 || (e.cities ?? []).length > 0
}

/** One partner's region worked out for one member, or null when it cannot be suggested to them at all. */
async function matchFor(p: PromptProfile, partner: LivePartner): Promise<RegionMatch | null> {
  return (await matchWithJobs(p, partner))?.match ?? null
}

/** The match and the jobs that fit, strongest first (the page shows the first few). */
async function matchWithJobs(p: PromptProfile, partner: LivePartner): Promise<{ match: RegionMatch; fits: RegionJob[]; homeCbsa: string } | null> {
  const region = partner.region
  const lives = !!regionCountyOf(region, p.currentState ?? null, p.currentCity ?? null)
  const relocation = parseRelocation(p.journeyDetails, p.openToRelocation)
  if (!openToRegion({ relocation, expansion: readSearchExpansion(p.searchExpansion), livesInRegion: lives }, region)) return null
  const field = fieldOf(p)
  if (!field || !region.homeCbsa) return null
  const homeMetro = await currentMetro(p.currentCity ?? null, p.currentState ?? null).catch(() => null)
  const home = homeMetro ? costsFor({ metroCode: homeMetro.cbsa }) : null
  const here = costsFor({ metroCode: region.homeCbsa })
  if (!homeMetro || homeMetro.cbsa === region.homeCbsa || !home?.rpp || !here?.rpp) return null
  const view = (await loadRegionView(region)).filter((j) => !j.intern)
  const fits = rankForMember(view, view, p).filter((x) => x.fit === 'strong' || x.fit === 'good').map((x) => x.job)
  const paid = fits.filter((j) => j.payLow || j.payTop).map((j) => ((j.payLow ?? j.payTop!) + (j.payTop ?? j.payLow!)) / 2)
  const med = paid.length >= MIN_PAID_JOBS ? median(paid) : null
  const match: RegionMatch = {
    region: region.slug,
    orgId: partner.id,
    orgSlug: partner.slug,
    orgName: partner.name,
    town: region.name.replace(/^Greater /, ''),
    regionName: region.name,
    occupation: occupationPhrase(field),
    jobs: fits.length,
    medianPay: med,
    payAtHome: med ? valueInHomeDollars(med, home, here) : null,
    homeName: metroTownName(shortName(home.name)),
    priceDiff: pctDiff(home.rpp, here.rpp) ?? 0,
  }
  return { match, fits, homeCbsa: homeMetro.cbsa }
}

/**
 * One region for the member's own page (/dashboard/relocate/<region>): the match and its best-fitting jobs, whether or not it is
 * the region picked this week. Null when the region has no live partner or does not fit the member (they would move, the field hires).
 */
export async function loadRegionMatch(p: PromptProfile, regionSlug: string): Promise<{ match: RegionMatch; fits: RegionJob[]; homeCbsa: string } | null> {
  if (!mightMove(p)) return null
  const partner = await livePartnerFor(regionSlug)
  if (!partner) return null
  const r = await matchWithJobs(p, partner).catch(() => null)
  return r && r.match.jobs > 0 ? r : null
}

/** A region picked to show, with the member's record as it will be once it is shown (beforeShow in relocation-prompt.ts). */
export interface PromptPick {
  match: RegionMatch
  state: PromptState
  changed: boolean
  events: PromptEvent[]
}

/**
 * The region to suggest to this member now on this surface, or null. Every partner region is worked out, then one is picked. A
 * region that goes quiet instead (4 weeks with no response, or an ignored check-in) is saved as quiet at once and the next is tried.
 * Showing the pick is the caller's to record (commitShown / markEmailed), since Home may show another note.
 */
export async function loadRelocationPrompt(p: PromptProfile, source: PromptSource, now = new Date()): Promise<PromptPick | null> {
  if (!mightMove(p)) return null
  const partners = await livePartners().catch(() => [] as LivePartner[])
  if (!partners.length) return null
  let state = promptStateOf(p.journeyDetails)
  let matches = (await Promise.all(partners.filter((x) => mayPrompt(state, x.region.slug, source, now)).map((x) => matchFor(p, x).catch(() => null)))).filter((m): m is RegionMatch => !!m)
  let quieted = false
  for (let i = 0; i < partners.length; i++) {
    const pick = pickPrompt(matches, p.id, now)
    if (!pick) break
    const d = beforeShow(state, pick.region, now)
    if (d.show) {
      if (quieted) await savePromptState(p.id, state).catch(() => null)
      return { match: { ...pick, checkin: d.checkin }, state: d.state, changed: d.changed, events: d.events }
    }
    state = d.state
    quieted = true
    recordEvents(p.id, pick, source, d.events)
    matches = matches.filter((m) => m.region !== pick.region)
  }
  if (quieted) await savePromptState(p.id, state).catch(() => null)
  return null
}

function recordEvents(candidateId: string, m: RegionMatch, source: PromptSource, events: PromptEvent[]) {
  for (const e of events) {
    if (e.kind === 'quieted') captureServerEvent(candidateId, 'relocation_prompt_quieted', { ...promptProps(m, source), weeksIgnored: e.weeksIgnored, checkinNumber: e.checkinNumber, final: e.final })
    else captureServerEvent(candidateId, 'relocation_prompt_checkin_shown', { ...promptProps(m, source), checkinNumber: e.checkinNumber })
  }
}

/** Home showed the pick: its week is counted (and a check-in recorded), and the shown event for the organization's report. */
export async function commitShown(candidateId: string, pick: PromptPick, source: PromptSource): Promise<void> {
  if (pick.changed) await savePromptState(candidateId, pick.state)
  recordEvents(candidateId, pick.match, source, pick.events)
  recordPromptShown(candidateId, pick.match, source)
}

/** The PostHog properties every prompt event carries. */
export const promptProps = (m: Pick<RegionMatch, 'region' | 'orgId' | 'occupation' | 'jobs' | 'checkin'>, source: PromptSource) => ({ region: m.region, orgId: m.orgId, source, occupation: m.occupation, jobs: m.jobs, checkin: m.checkin ?? null })

export function recordPromptShown(candidateId: string, m: RegionMatch, source: PromptSource) {
  captureServerEvent(candidateId, 'relocation_prompt_shown', promptProps(m, source))
}

/** The member's own record (journeyDetails.relocationPrompts, PROMPT_STATE_KEY), written as one JSON key so nothing else is touched. */
export async function savePromptState(candidateId: string, state: PromptState): Promise<void> {
  await prisma.$executeRaw`UPDATE "CandidateProfile" SET "journeyDetails" = jsonb_set(COALESCE("journeyDetails", '{}'::jsonb), '{relocationPrompts}', ${JSON.stringify(state)}::jsonb, true) WHERE id = ${candidateId}`
}

// ── The Tuesday Market Update ────────────────────────────────────────────────────────────────────────────────────

/**
 * This week's prompt for each of the week's recipients who may get one: nothing at all (no read) while no partner is live. One id
 * query finds the people open to moving; only their profiles are read.
 */
export type EmailPrompt = PromptPick

export async function relocationPromptsForEmail(candidateIds: string[], now = new Date()): Promise<Map<string, EmailPrompt>> {
  const out = new Map<string, EmailPrompt>()
  if (!candidateIds.length || !(await livePartners().catch(() => [])).length) return out
  const open = await prisma.$queryRaw<{ id: string }[]>`
    SELECT id FROM "CandidateProfile"
    WHERE id = ANY(${candidateIds}::text[]) AND "isSampleData" = false
      AND ("openToRelocation" = true
        OR jsonb_array_length(CASE WHEN jsonb_typeof("searchExpansion"->'states') = 'array' THEN "searchExpansion"->'states' ELSE '[]'::jsonb END) > 0
        OR jsonb_array_length(CASE WHEN jsonb_typeof("searchExpansion"->'cities') = 'array' THEN "searchExpansion"->'cities' ELSE '[]'::jsonb END) > 0)
    LIMIT 2000`
  if (!open.length) return out
  const profiles = await prisma.candidateProfile.findMany({ where: { id: { in: open.map((r) => r.id) } }, select: { id: true, journeyDetails: true, isSampleData: true, ...FIT_CANDIDATE_SELECT }, take: 2000 })
  for (const p of profiles) {
    const pick = await loadRelocationPrompt(p, 'email', now).catch(() => null)
    if (pick) out.set(p.id, pick)
  }
  return out
}

/** After the email went out with the prompt: its week counted (shared with Home), one email a week, and the events. */
export async function markEmailed(candidateId: string, e: EmailPrompt, now = new Date()) {
  await commitShown(candidateId, { ...e, state: emailedThisWeek(e.state, now), changed: true }, 'email')
}

// ── What the organization sees ───────────────────────────────────────────────────────────────────────────────────

/**
 * Distinct people shown the organization's region, who opened it and who asked for its help in the period, and of everyone who
 * asked, how many confirmed a move to the region by address in the period. Counts only; the report withholds under 10.
 */
export async function suggestedCounts(institutionId: string, from: Date, to: Date): Promise<SuggestedCounts> {
  const [events, moved] = await Promise.all([
    prisma.$queryRaw<{ event: string; n: number }[]>`
      SELECT event, count(DISTINCT "distinctId")::int AS n FROM "AnalyticsEvent"
      WHERE event IN ('relocation_prompt_shown', 'relocation_prompt_clicked', 'relocation_prompt_opted_in')
        AND "createdAt" >= ${from} AND "createdAt" < ${to} AND properties->>'orgId' = ${institutionId}
      GROUP BY event`.catch(() => []),
    prisma.$queryRaw<{ n: number }[]>`
      SELECT count(DISTINCT m."memberId")::int AS n FROM "MoverCheckIn" m
      WHERE m."institutionId" = ${institutionId} AND m.moved = 'yes' AND m."addressInRegion" = true
        AND m."answeredAt" >= ${from} AND m."answeredAt" < ${to}
        AND m."memberId" IN (
          SELECT properties->>'memberId' FROM "AnalyticsEvent"
          WHERE event = 'relocation_prompt_opted_in' AND properties->>'orgId' = ${institutionId}
        )`.catch(() => [{ n: 0 }]),
  ])
  const n = (e: string) => events.find((r) => r.event === e)?.n ?? 0
  return { prompted: n('relocation_prompt_shown'), clicked: n('relocation_prompt_clicked'), optedIn: n('relocation_prompt_opted_in'), moved: moved[0]?.n ?? 0 }
}

/** The organization's counts for a report: sample figures for a demo, nothing when the feature is off, else the counts. */
export async function suggestedFor(inst: { id: string; isDemo: boolean; plan: string | null; enabledFeatures: unknown }, from: Date, to: Date): Promise<{ counts: SuggestedCounts; sample: boolean } | null> {
  if (inst.isDemo) {
    return { counts: SAMPLE_SUGGESTED, sample: true }
  }
  if (!suggestedRelocationOn(inst)) return null
  return { counts: await suggestedCounts(inst.id, from, to), sample: false }
}
