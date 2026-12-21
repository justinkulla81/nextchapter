// Rapid response onboarding, pure parts (owner brief, 2026-12-21: "we also want rapid response to be able to onboard
// candidates"). A worker who signs up on a rapid response page, or is invited from the employer's roster, gets a NextChapter
// account tied to the organization, and starts the question flow (docs/onboarding-flow.md) with the layoff already answered:
// "Where you are" is "I was laid off", the last day is the notice's effective date, and the place is the notice's. Nothing is
// asked twice and no step is added. Client-safe: no database.

import type { AccessToken } from '@/lib/higher-ed/workspaces'
import { personPreset } from './access-presets'

/** journeyDetails key holding the layoff a member came in through. */
export const RAPID_DETAILS_KEY = 'rapidResponse'

/** Staff may send one reminder per person per this many days. */
export const REMINDER_GAP_DAYS = 7
const DAY = 86_400_000

/** Org feed milestones: the first sign-up, then these many people onboarded (owner brief, 2026-12-21). */
export const ONBOARDED_MILESTONES = [10, 25, 50] as const

/** Who may create a rapid response and onboard its roster: admins, the full colleague seat and the "Rapid response team" preset. */
export const ROSTER_ROLES: AccessToken[] = ['INSTITUTION_ADMIN', 'WORKFORCE_PARTNER', 'EMPLOYER_RELATIONS', 'EXEC_ED']

export function canOnboardRoster(tokens: ReadonlySet<string> | readonly string[], readOnly = false): boolean {
  if (readOnly) return false
  const has = (t: string) => (Array.isArray(tokens) ? tokens.includes(t) : (tokens as ReadonlySet<string>).has(t))
  return ROSTER_ROLES.some(has)
}

/** The role a person preset gives, so a test (and the access page) can say whether that preset can onboard a roster. */
export function presetCanOnboardRoster(presetKey: string): boolean {
  const p = personPreset(presetKey)
  return !!p && ROSTER_ROLES.includes(p.role as AccessToken)
}

/** Whether a reminder may go now, given the last email this person got for the offer (invite or reminder). */
export function reminderDue(lastSentAt: Date | null, now = new Date()): boolean {
  return !lastSentAt || now.getTime() - lastSentAt.getTime() >= REMINDER_GAP_DAYS * DAY
}

/** When the next reminder may go, for the disabled button's explanation. */
export function nextReminderAt(lastSentAt: Date | null): Date | null {
  return lastSentAt ? new Date(lastSentAt.getTime() + REMINDER_GAP_DAYS * DAY) : null
}

/** The milestone a count just reached, if any: 1 is the first sign-up, then 10, 25 and 50 onboarded. */
export function milestoneReached(kind: 'signed_up' | 'onboarded', before: number, after: number): number | null {
  const marks = kind === 'signed_up' ? [1] : [...ONBOARDED_MILESTONES]
  const hit = marks.filter((m) => before < m && after >= m)
  return hit.length ? hit[hit.length - 1] : null
}

// ── Pre-fill ───────────────────────────────────────────────────────────────

export interface RapidContext {
  rapidResponseId: string
  institutionId: string
  slug: string
  orgName: string
  employer: string
  warnNoticeId: string | null
  noticeDate: Date | null
  /** The layoff's effective date (the last day worked, when it has passed). */
  effectiveDate: Date | null
  /** Two-letter state: the notice's, else the organization's region. */
  state: string | null
  county: string | null
}

export interface RapidPrefill {
  /** The "Where you are" answer: always "I was laid off". */
  situation: 'just_laid_off'
  /** The bundle answers the first step would have posted (whereYouAreWrites reads them). */
  answers: { situation: 'just_laid_off'; lastDayWorked?: string; startTiming: 'now' }
  /** journeyDetails written with the answer: the layoff, and the place for the Where step (arrived-from.ts). */
  details: Record<string, unknown>
  /** Profile fields filled only when empty. */
  profile: { currentState?: string }
}

const ymd = (d: Date) => d.toISOString().slice(0, 10)

/** What a rapid response member's onboarding starts with, so they never retype the layoff. Pure. */
export function rapidPrefill(ctx: RapidContext, now = new Date()): RapidPrefill {
  const last = ctx.effectiveDate && ctx.effectiveDate.getTime() <= now.getTime() ? ymd(ctx.effectiveDate) : undefined
  const state = ctx.state && /^[A-Z]{2}$/.test(ctx.state.toUpperCase()) ? ctx.state.toUpperCase() : null
  return {
    situation: 'just_laid_off',
    answers: { situation: 'just_laid_off', startTiming: 'now', ...(last ? { lastDayWorked: last } : {}) },
    details: {
      [RAPID_DETAILS_KEY]: {
        id: ctx.rapidResponseId,
        institutionId: ctx.institutionId,
        slug: ctx.slug,
        org: ctx.orgName,
        employer: ctx.employer,
        warnNoticeId: ctx.warnNoticeId,
        noticeDate: ctx.noticeDate ? ymd(ctx.noticeDate) : null,
        effectiveDate: ctx.effectiveDate ? ymd(ctx.effectiveDate) : null,
        startedAt: now.toISOString(),
      },
      ...(state ? { arrivedFrom: { state, area: ctx.county, boardId: null, situation: 'just_laid_off' } } : {}),
    },
    profile: state ? { currentState: state } : {},
  }
}

/** The layoff a profile came in through, read back from journeyDetails. */
export function rapidOf(journeyDetails: unknown): { id: string; institutionId: string; employer: string; slug: string } | null {
  const v = (journeyDetails as Record<string, unknown> | null)?.[RAPID_DETAILS_KEY] as Record<string, unknown> | undefined
  if (!v || typeof v.id !== 'string' || typeof v.institutionId !== 'string') return null
  return { id: v.id, institutionId: v.institutionId, employer: String(v.employer ?? ''), slug: String(v.slug ?? '') }
}

// ── Progress ───────────────────────────────────────────────────────────────

export const PROGRESS_STEPS = [
  { key: 'invited', label: 'Invited' },
  { key: 'opened', label: 'Opened' },
  { key: 'signedUp', label: 'Signed up' },
  { key: 'resume', label: 'Résumé uploaded' },
  { key: 'plan', label: 'Plan made' },
  { key: 'applied', label: 'Applied to jobs' },
  { key: 'hired', label: 'Hired' },
] as const
export type ProgressKey = (typeof PROGRESS_STEPS)[number]['key']

export interface ProgressPerson {
  memberId: string
  name: string
  email: string
  title: string | null
  invitedAt: Date | null
  openedAt: Date | null
  lastEmailAt: Date | null
  signedUp: boolean
  /** Search detail is shown to staff only when the person shares it (SHARE_SEARCH_DETAIL_WITH_CAREER). */
  sharesSearch: boolean
  resume: boolean
  plan: boolean
  applied: boolean
  /** Only with the person's SHARE_OUTCOME consent. */
  hired: boolean
  suppressed: boolean
}

/** The furthest step a person has reached, for the row's status. */
export function furthestStep(p: ProgressPerson): ProgressKey | null {
  if (p.hired) return 'hired'
  if (p.applied) return 'applied'
  if (p.plan) return 'plan'
  if (p.resume) return 'resume'
  if (p.signedUp) return 'signedUp'
  if (p.openedAt) return 'opened'
  if (p.invitedAt) return 'invited'
  return null
}

/** Counts for each step; a later step counts toward every earlier one (a person who applied also signed up). */
export function progressCounts(people: ProgressPerson[]): Record<ProgressKey, number> {
  const order = PROGRESS_STEPS.map((s) => s.key)
  const out = Object.fromEntries(order.map((k) => [k, 0])) as Record<ProgressKey, number>
  for (const p of people) {
    const f = furthestStep(p)
    if (!f) continue
    const reached = order.indexOf(f)
    // Invited and opened are the organization's own facts: anyone signed up was invited and opened.
    for (let i = 0; i <= reached; i++) out[order[i]]++
  }
  return out
}

/** Who has not started (invited, not signed up, not unsubscribed): the reminder's audience. */
export function notStarted(people: ProgressPerson[]): ProgressPerson[] {
  return people.filter((p) => !p.signedUp && !p.suppressed && !!p.invitedAt)
}

/**
 * The summary staff may send outside the organization (the employer, the board, a funder): counts only, each held back under
 * the reporting minimum (src/lib/privacy/reporting.ts), never a name.
 */
export function shareableSummary(employer: string, counts: Record<ProgressKey, number>, countText: (n: number) => string, retraining?: RetrainingSeats | null): string {
  return [
    `${employer} layoff, NextChapter onboarding:`,
    `Invited: ${countText(counts.invited)}`,
    `Signed up: ${countText(counts.signedUp)}`,
    `Made a plan: ${countText(counts.plan)}`,
    ...(retraining ? [`Retraining seats offered: ${countText(retraining.offered)}`, `Retraining seats started: ${countText(retraining.started)}`] : []),
    `Hired: ${countText(counts.hired)}`,
  ].join('\n')
}

/**
 * Retraining seats for one layoff (src/lib/workforce/ai-retraining.ts): offered = people whose plan showed them a seat (their role is
 * highly AI-exposed and the organization's catalog has a short course), started = people who opened it. Distinct people. Staff see the
 * exact counts; anything shared outside the staff holds back counts under the reporting minimum (10).
 */
export interface RetrainingSeats { offered: number; started: number }

/** The use-based price of a retraining seat: charged for each person who starts. Staff views only, never a public page. */
export const RETRAINING_SEAT_USD = 250

/** What the started seats cost the organization at the use-based seat price. */
export const seatsCost = (started: number, priceUsd: number) => started * priceUsd
