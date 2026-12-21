// "Suggested on NextChapter" (owner, 2026-12-21): a region partner (an economic development organization such as One Louisville)
// gets its region suggested to job seekers anywhere on NextChapter who said they would move, when their field is hiring there and
// the pay goes further than where they live now. Not only the people who came in through the organization's own campaigns.
//
// Pure and client-safe: the rules, the words and the counting, so each is unit-tested (src/test/relocation-prompt.test.ts).
// relocation-prompt-server.ts does the reads; src/app/dashboard/relocate/ is the page a prompt opens.
//
// Who sees a prompt: only a member who said they would move (How far would you go: Anywhere, or states that include the region's),
// or who added one of the region's states or cities to their job search. Nobody else, and never someone who already lives in the
// region. The organization sees counts only (each under 10 withheld). A person is shared with it only when they press "Let <org>
// help with my move", which adds them to its list and opens its privacy choices (/i/<org>/welcome), the same consent every other
// member of the organization gives.
//
// How often: one region at a time, in the one Home note slot and at most once a week in the Tuesday Market Update. "Not now" or
// opening it waits a week; "Not interested in <region>" is for good; four emails in a row with no click stop the emails for that region.
// Templated words only: no AI call.

import type { Relocation } from '@/lib/journey/relocation'
import type { SearchExpansion } from '@/lib/profile/search-expansion'
import { reportCountText } from '@/lib/privacy/reporting'

/** Institution.enabledFeatures.suggestedRelocation: true turns it on for a paid, non-demo organization (support admin sets it). */
export const SUGGESTED_RELOCATION_FLAG = 'suggestedRelocation'

/** Whether an organization's region is suggested to real members: a paid plan, not a demo, and the flag on. */
export function suggestedRelocationOn(inst: { isDemo: boolean; plan: string | null | undefined; enabledFeatures: unknown }): boolean {
  if (inst.isDemo || inst.plan === 'FREE') return false
  const f = inst.enabledFeatures as Record<string, unknown> | null | undefined
  return f?.[SUGGESTED_RELOCATION_FLAG] === true
}

/** Fewest jobs that fit the member before the region is suggested. */
export const MIN_MATCHED_JOBS = 5
/** Jobs with a stated pay needed before the note names a dollar figure (else it gives the price difference). */
export const MIN_PAID_JOBS = 3
/** Days "Not now" and opening the prompt hold it back. */
export const SNOOZE_DAYS = 7
/** Emails in a row without a click before the emails stop suggesting that region. */
export const MAX_UNOPENED_EMAILS = 4

export type PromptSource = 'home' | 'email'
export const isPromptSource = (v: unknown): v is PromptSource => v === 'home' || v === 'email'

// ── The member's own record (CandidateProfile.journeyDetails.relocationPrompts, JSON, no new column) ─────────────────

export const PROMPT_STATE_KEY = 'relocationPrompts'

export interface PromptState {
  /** Regions the member said no to, for good. */
  notInterested: string[]
  /** Nothing is suggested before this time ("Not now", or the member opened one). */
  snoozedUntil: string | null
  /** Emails sent with a region's prompt since the member last opened one, by region. */
  emailed: Record<string, number>
  /** The week (isoWeek) the last email prompt went out, so the email carries one a week at most. */
  emailWeek: string | null
  /** The member let the organization help with their move. */
  optedIn: { region: string; orgId: string; at: string } | null
}

export const EMPTY_PROMPT_STATE: PromptState = { notInterested: [], snoozedUntil: null, emailed: {}, emailWeek: null, optedIn: null }

export function promptStateOf(journeyDetails: unknown): PromptState {
  const v = (journeyDetails as Record<string, unknown> | null | undefined)?.[PROMPT_STATE_KEY] as Partial<PromptState> | undefined
  if (!v || typeof v !== 'object') return { ...EMPTY_PROMPT_STATE, emailed: {} }
  const emailed: Record<string, number> = {}
  if (v.emailed && typeof v.emailed === 'object') for (const [k, n] of Object.entries(v.emailed)) if (typeof n === 'number' && n > 0) emailed[k] = Math.min(99, Math.floor(n))
  const o = v.optedIn
  return {
    notInterested: Array.isArray(v.notInterested) ? [...new Set(v.notInterested.filter((s): s is string => typeof s === 'string'))].slice(0, 20) : [],
    snoozedUntil: typeof v.snoozedUntil === 'string' ? v.snoozedUntil : null,
    emailed,
    emailWeek: typeof v.emailWeek === 'string' ? v.emailWeek : null,
    optedIn: o && typeof o === 'object' && typeof o.region === 'string' && typeof o.orgId === 'string' ? { region: o.region, orgId: o.orgId, at: typeof o.at === 'string' ? o.at : '' } : null,
  }
}

const addDays = (now: Date, days: number) => new Date(now.getTime() + days * 86_400_000).toISOString()

/** "Not now", or the member opened the prompt: nothing for a week, and the email count for that region starts again. */
export function snoozed(s: PromptState, region: string, now = new Date()): PromptState {
  const emailed = { ...s.emailed }
  delete emailed[region]
  return { ...s, snoozedUntil: addDays(now, SNOOZE_DAYS), emailed }
}

/** "Not interested in <region>": never again for that region. */
export const notInterested = (s: PromptState, region: string): PromptState => ({ ...s, notInterested: [...new Set([...s.notInterested, region])] })

/** One more email carried the region's prompt this week. */
export function emailedOnce(s: PromptState, region: string, now = new Date()): PromptState {
  return { ...s, emailWeek: isoWeek(now), emailed: { ...s.emailed, [region]: (s.emailed[region] ?? 0) + 1 } }
}

export const optedIn = (s: PromptState, region: string, orgId: string, now = new Date()): PromptState => ({ ...s, optedIn: { region, orgId, at: now.toISOString() } })

/** Whether a region may be suggested now, on this surface. */
export function mayPrompt(s: PromptState, region: string, source: PromptSource, now = new Date()): boolean {
  if (s.notInterested.includes(region)) return false
  if (s.optedIn?.region === region) return false
  if (s.snoozedUntil && new Date(s.snoozedUntil).getTime() > now.getTime()) return false
  if (source === 'email') {
    if (s.emailWeek === isoWeek(now)) return false
    if ((s.emailed[region] ?? 0) >= MAX_UNOPENED_EMAILS) return false
  }
  return true
}

// ── Who is open to the region ─────────────────────────────────────────────────────────────────────────────────────

export interface RegionPlace {
  slug: string
  states: string[]
}

/**
 * Whether the member said they would move to the region, or already search there: "Anywhere", states that include one of the
 * region's, or a state or city of the region added to their job search. `livesInRegion` (the caller's county test) rules out
 * people who are already there.
 */
export function openToRegion(m: { relocation: Relocation; expansion: SearchExpansion; livesInRegion: boolean }, region: RegionPlace): boolean {
  if (m.livesInRegion) return false
  const inRegion = (st: string) => region.states.includes(st)
  if (m.relocation.scope === 'ANYWHERE') return true
  if (m.relocation.scope === 'STATES' && (m.relocation.states ?? []).some(inRegion)) return true
  if (m.expansion.states.some(inRegion)) return true
  return (m.expansion.cities ?? []).some((c) => inRegion(c.state))
}

// ── Matching and picking ──────────────────────────────────────────────────────────────────────────────────────────

/** One partner region, worked out for one member. */
export interface RegionMatch {
  region: string
  orgId: string
  orgSlug: string
  /** "One Louisville". */
  orgName: string
  /** "Louisville": the anchor town, for the note's title. */
  town: string
  /** "Greater Louisville": the board's name. */
  regionName: string
  /** The member's field as the note says it ("finance"). */
  occupation: string
  /** Region jobs that fit the member (the board's fit score: strong or good). */
  jobs: number
  /** The middle of the stated pay of those jobs, a year; null under MIN_PAID_JOBS. */
  medianPay: number | null
  /** That pay as the same buying power where the member lives now; null without both price levels. */
  payAtHome: number | null
  /** "Chicago": where the member lives now. */
  homeName: string
  /** Price level there against home, as a percent difference (-10 = 10% lower). */
  priceDiff: number
}

/** The pay goes at least as far there: the region's prices are not higher than home's. */
export const payComparesWell = (m: Pick<RegionMatch, 'priceDiff'>) => m.priceDiff <= 0

export const qualifies = (m: RegionMatch) => m.jobs >= MIN_MATCHED_JOBS && payComparesWell(m)

/** Monday-based week number since 1970, the same for everyone in a given week. */
export function weekIndex(now = new Date()): number {
  return Math.floor((now.getTime() / 86_400_000 + 3) / 7)
}
/** The week's key ("w2972") for "already sent this week". */
export const isoWeek = (now = new Date()) => `w${weekIndex(now)}`

function hash(s: string): number {
  let h = 0
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0
  return h
}

/**
 * The one region to suggest this week. Regions are ranked by how many jobs fit the member; every region within half of the best
 * takes a turn, one a week, starting at a different place for each member (so no partner is always first), and a clearly weaker
 * match never pushes out a strong one.
 */
export function pickPrompt(matches: RegionMatch[], memberId: string, now = new Date()): RegionMatch | null {
  const ok = matches.filter(qualifies).sort((a, b) => b.jobs - a.jobs || a.region.localeCompare(b.region))
  if (!ok.length) return null
  const close = ok.filter((m) => m.jobs * 2 >= ok[0].jobs)
  return close[(weekIndex(now) + hash(memberId)) % close.length]
}

export function median(nums: number[]): number | null {
  const xs = nums.filter((n) => Number.isFinite(n) && n > 0).sort((a, b) => a - b)
  if (!xs.length) return null
  const mid = Math.floor(xs.length / 2)
  return xs.length % 2 ? xs[mid] : Math.round((xs[mid - 1] + xs[mid]) / 2)
}

// ── Words ─────────────────────────────────────────────────────────────────────────────────────────────────────────

const usd = (n: number) => `$${(Math.round(n / 1000) * 1000).toLocaleString('en-US')}`

/** Where a prompt opens: the member's page for the region, marked with where it was seen. */
export const suggestedHref = (region: string, source: PromptSource) => `/dashboard/relocate/${region}?s=${source}`

/** The field as a phrase: "Finance" → "finance", "Data & Analytics" → "data and analytics". */
export const occupationPhrase = (fn: string) => fn.replace(/&/g, 'and').replace(/\s+/g, ' ').trim().toLowerCase()

export function promptTitle(m: RegionMatch): string {
  return `${m.town} is hiring in ${m.occupation}: ${m.jobs.toLocaleString('en-US')} open jobs that fit you`
}

/** The pay line: the dollar figure when there is one, else the price difference. */
export function payLine(m: RegionMatch): string {
  if (m.medianPay && m.payAtHome && m.payAtHome > m.medianPay) return `A typical ${usd(m.medianPay)} there is worth about ${usd(m.payAtHome)} where you live now, in ${m.homeName}.`
  if (m.priceDiff < 0) return `Everyday prices there run about ${Math.abs(m.priceDiff)}% lower than in ${m.homeName}, so the same pay goes further.`
  return `Everyday prices there are about the same as in ${m.homeName}.`
}

export interface PromptCopy {
  title: string
  why: string
  startLabel: string
  startHref: string
  whyDetail: string
  notInterestedLabel: string
}

export function promptCopy(m: RegionMatch, source: PromptSource): PromptCopy {
  return {
    title: promptTitle(m),
    why: `${payLine(m)} ${m.orgName} helps people who move there.`,
    startLabel: 'See the jobs and the help',
    startHref: suggestedHref(m.region, source),
    whyDetail: `You said you would move for the right role, and ${m.town} has ${m.jobs.toLocaleString('en-US')} open jobs that fit your ${m.occupation} background. ${m.orgName}, the region’s economic development organization, asked NextChapter to suggest it. It does not see who you are unless you choose to let it help.`,
    notInterestedLabel: `Not interested in ${m.town}`,
  }
}

// ── What the organization sees ────────────────────────────────────────────────────────────────────────────────────

/** Distinct people, for the organization's reports. */
export interface SuggestedCounts {
  prompted: number
  clicked: number
  optedIn: number
  moved: number
}

export interface SuggestedLine { key: keyof SuggestedCounts; label: string; text: string; note: string }

export const SUGGESTED_TITLE = 'Suggested on NextChapter'
export const SUGGESTED_NOTE = 'Job seekers anywhere on NextChapter who said they would move, whose field is hiring in your region. Counted on its own: not part of your campaign links or sign-ups.'

/** The four counts as a report prints them: each under 10 withheld, no one named. */
export function suggestedLines(c: SuggestedCounts): SuggestedLine[] {
  return [
    { key: 'prompted', label: 'Shown your region', text: reportCountText(c.prompted), note: 'On their Home page or in their weekly email.' },
    { key: 'clicked', label: 'Opened it', text: reportCountText(c.clicked), note: 'Looked at the jobs and the help with moving.' },
    { key: 'optedIn', label: 'Asked for your help moving', text: reportCountText(c.optedIn), note: 'Joined your list and made their privacy choices.' },
    { key: 'moved', label: 'Moved (address confirmed)', text: reportCountText(c.moved), note: 'From the mover check-ins.' },
  ]
}

/** The demo's figures (a demo organization never suggests anything to real people), labeled Sample where they show. */
export const SAMPLE_SUGGESTED: SuggestedCounts = { prompted: 1240, clicked: 186, optedIn: 41, moved: 12 }

/** The demo's sample member, for the preview of what a job seeker sees. */
export const SAMPLE_MATCH: RegionMatch = {
  region: 'louisville-ky', orgId: 'sample', orgSlug: 'sample', orgName: 'One Louisville', town: 'Louisville', regionName: 'Greater Louisville',
  occupation: 'finance', jobs: 42, medianPay: 92_000, payAtHome: 102_000, homeName: 'Chicago', priceDiff: -10,
}
