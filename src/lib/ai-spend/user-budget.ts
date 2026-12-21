// The per-member monthly AI budget for logged-in job seekers. Pure (no database), so it is tested on its own; the counters
// and the gate live in user-scope.ts.
//
// Every model call a member's own action or background job makes is priced from its reported token usage (price.ts) and
// added to that member's total for the calendar month (New York time). Past the budget, the member's calls move to the
// lighter model (org-pool.ts lighterModel); past USER_HARD_STOP_MULTIPLE x the budget they pause:
//   - an on-demand feature (a click: job fit, cover note, interview answer) is not run, and the member is told plainly;
//   - a background call (daily email copy, weekly focus) is not run, and the caller falls back to its non-AI template;
//   - sign-up résumé parsing and the Market Reality Report (mode "never_block") may go SIGNUP_GRACE_USD past the member's
//     pause point; they still count, and the organization pool below is hard for them too.
//
// Defaults: $5 a member a month, $25 for a paying or coached member. Change them with AI_USER_MONTHLY_CAP_USD and
// AI_PAID_USER_MONTHLY_CAP_USD.

export type AiCallMode = 'on_demand' | 'background' | 'never_block'

export const DEFAULT_USER_CAP_USD = 5
export const DEFAULT_PAID_USER_CAP_USD = 25
/** A member's calls pause at this multiple of their cap (between the cap and this, they use the lighter model). */
export const USER_HARD_STOP_MULTIPLE = 1.5

/** Counter unit: a ten-thousandth of a dollar, so a $5 budget is 50,000 and an Int column holds over $200k. */
export const UNITS_PER_USD = 10_000

const positiveNumber = (v: string | undefined, fallback: number): number => {
  const n = Number.parseFloat(v ?? '')
  return Number.isFinite(n) && n > 0 ? n : fallback
}

export function userCapsFromEnv(env: Record<string, string | undefined> = process.env): { freeUsd: number; paidUsd: number } {
  const freeUsd = positiveNumber(env.AI_USER_MONTHLY_CAP_USD, DEFAULT_USER_CAP_USD)
  // A paid cap below the free one would punish paying members: never lower than the free cap.
  const paidUsd = Math.max(freeUsd, positiveNumber(env.AI_PAID_USER_MONTHLY_CAP_USD, DEFAULT_PAID_USER_CAP_USD))
  return { freeUsd, paidUsd }
}

export const usdToUnits = (usd: number): number => Math.max(0, Math.round(usd * UNITS_PER_USD))
export const unitsToUsd = (units: number): number => units / UNITS_PER_USD

/** Calendar month (YYYY-MM) in New York, the same boundary the daily emails and the free-tool cap use. */
export const monthKey = (now = new Date()): string => now.toLocaleDateString('en-CA', { timeZone: 'America/New_York' }).slice(0, 7)

/** The first day of the next month, the day the budget resets, as "January 1". */
export function resetDateLabel(now = new Date()): string {
  const [y, m] = monthKey(now).split('-').map(Number)
  const next = new Date(Date.UTC(m === 12 ? y + 1 : y, m === 12 ? 0 : m, 1, 12))
  return next.toLocaleDateString('en-US', { month: 'long', day: 'numeric', timeZone: 'UTC' })
}

/** What the member is told when an on-demand feature is not run. Says what happened, when it resets and what still works. */
export function userCapMessage(now = new Date()): string {
  return `You've used this month's AI help; it resets on ${resetDateLabel(now)}. Your matches and saved work are still here.`
}

/** The ApiUsageCounter key for a member's month. One row per member per month. */
export const USER_COST_SERVICE = 'ai-user-cost'
export const userCostPeriod = (userId: string, month: string): string => `${month}:${userId}`

/** The ApiUsageCounter key for a feature's month, so "what does each feature cost us" is one row per feature per month. */
export const featureCostService = (feature: string): string => `ai-feature-cost:${feature}`

/**
 * Whether a call may run. Pure: spent is the member's month so far in units, paid says whether the higher cap applies.
 * Sign-up work (never_block) has SIGNUP_GRACE_USD more room. The per-call reservation (user-scope.ts reserveAiCall) is the hard check;
 * this is the cheap one on the way into a feature.
 */
export function userCapDecision(input: { spentUnits: number; paid: boolean; mode: AiCallMode; caps: { freeUsd: number; paidUsd: number } }): boolean {
  return input.spentUnits < usdToUnits(userHardStopUsd(input.paid ? input.caps.paidUsd : input.caps.freeUsd, input.mode))
}

export type AiBudgetReason = 'user' | 'org' | 'system' | 'unpriced' | 'unavailable'

/** What the member is told for each refusal. Says what happened and what still works, never an error code. */
export function budgetMessage(reason: AiBudgetReason, now = new Date()): string {
  if (reason === 'user') return userCapMessage(now)
  if (reason === 'org') return `Your program's AI help is paused until ${resetDateLabel(now)}. Your matches and saved work are still here.`
  return 'This AI help is not available right now. Try again in a few minutes. Your matches and saved work are still here.'
}

/** Thrown when a model call is refused before it starts: the member's or the program's budget, an unpriced model, or a counter that could not be read. */
export class AiBudgetError extends Error {
  readonly userMessage: string
  readonly feature: string
  readonly reason: AiBudgetReason
  constructor(feature: string, reason: AiBudgetReason = 'user', now = new Date()) {
    const message = budgetMessage(reason, now)
    super(message)
    this.name = 'AiBudgetError'
    this.userMessage = message
    this.feature = feature
    this.reason = reason
  }
}

/** Kept for callers written against the first name. */
export const AiUserCapError = AiBudgetError
export type AiUserCapError = AiBudgetError

/** The refusal behind an error, if there is one. The SDK wraps an error thrown before a stream starts in its own (as `cause`). */
export function aiBudgetErrorOf(e: unknown): AiBudgetError | null {
  let cur: unknown = e
  for (let i = 0; i < 5 && cur; i++) {
    if (cur instanceof AiBudgetError) return cur
    if (cur instanceof Error && cur.name === 'AiBudgetError' && 'userMessage' in cur) return cur as AiBudgetError
    cur = cur instanceof Error ? (cur as Error & { cause?: unknown }).cause : undefined
  }
  return null
}

/** The plain message for the member when an error is a budget refusal, else null. */
export const aiBudgetMessage = (e: unknown): string | null => aiBudgetErrorOf(e)?.userMessage ?? null

export const isAiUserCapError = (e: unknown): e is AiBudgetError => aiBudgetErrorOf(e) !== null

// ── System pool ──────────────────────────────────────────────────────────────
// Crons, batch and admin jobs: every model call made outside a member's scope. Its own monthly ceiling, default $1,000,
// set with AI_SYSTEM_MONTHLY_CAP_USD. Past it, those jobs' model calls are refused until the month turns.

export const DEFAULT_SYSTEM_CAP_USD = 1_000
export const SYSTEM_COST_SERVICE = 'ai-system-cost'

export function systemCapFromEnv(env: Record<string, string | undefined> = process.env): number {
  return positiveNumber(env.AI_SYSTEM_MONTHLY_CAP_USD, DEFAULT_SYSTEM_CAP_USD)
}

// ── Organization pool ────────────────────────────────────────────────────────
// The sum of AI cost for members attributed to an organization's program (an InstitutionMember linked to their account)
// is held to the organization's monthly budget (org-pool.ts: lighter model past it, paused at the hard stop). Default $300; NextChapter admins set it per organization
// (https://launchyournextchapter.com/support/admin/ai-spend), stored in AiOrgBudget.

export const DEFAULT_ORG_CAP_USD = 300
export const ORG_COST_SERVICE = 'ai-org-cost'
export const orgCostPeriod = (orgId: string, month: string): string => `${month}:${orgId}`

export function orgCapFromEnv(env: Record<string, string | undefined> = process.env): number {
  return positiveNumber(env.AI_ORG_MONTHLY_CAP_USD, DEFAULT_ORG_CAP_USD)
}

/** Sign-up work (never_block) may go past the member's pause point by at most this much, so re-uploads cannot spend without limit. */
export const SIGNUP_GRACE_USD = 2

/** Where a member's calls pause: USER_HARD_STOP_MULTIPLE x their cap, plus SIGNUP_GRACE_USD for sign-up work. */
export const userHardStopUsd = (capUsd: number, mode: AiCallMode): number => capUsd * USER_HARD_STOP_MULTIPLE + (mode === 'never_block' ? SIGNUP_GRACE_USD : 0)
