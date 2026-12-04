import type { CrmLeadQuality, CrmEligibility, CrmWarmth } from '@prisma/client'

/**
 * Priority scoring.
 *
 * Lead QUALITY is your judgement of fit — set by hand, rarely changes.
 * Lead PRIORITY is how much something deserves attention this week, and it
 * depends on things that move on their own: deadlines approaching,
 * conversations going cold. Conflating the two is why the `Priority` column
 * in the source spreadsheets went stale — a number typed in July can't know a
 * window closed in September.
 *
 * Recomputed nightly by scripts/crm/recompute-scores.ts.
 */

export const QUALITY_WEIGHT: Record<CrmLeadQuality, number> = {
  A: 1.0,
  B: 0.7,
  C: 0.4,
  D: 0.1,
  // Not zero: an ungraded lead should still surface for triage, otherwise
  // nothing you haven't already judged ever reaches the queue.
  UNGRADED: 0.3,
}

/**
 * Applied as a MULTIPLIER, not a subtraction.
 *
 * A subtraction lets an ineligible funder with a deadline in nine days climb
 * the queue on urgency alone. At x0.1 nothing NextChapter cannot actually
 * receive money from can outrank something winnable, whatever else is true
 * about it — while still being kept and searchable.
 */
export const ELIGIBILITY_MULTIPLIER: Record<CrmEligibility, number> = {
  FOR_PROFIT_ELIGIBLE: 1.0,
  PARTNER_OR_RESEARCH: 0.5,
  UNKNOWN: 0.8,
  NONPROFIT_ONLY: 0.1,
  NOT_APPLICABLE: 1.0,
}

export interface ScoreInput {
  quality: CrmLeadQuality
  eligibility: CrmEligibility
  /** Strength of the best known route in: 1 direct, 0.6 routed, 0.2 cold. */
  warmPath: number
  /** Soonest real deadline, or null. Prose-only deadlines contribute nothing. */
  nextDueAt: Date | null
  /** A date promised to another person — outranks an internal reminder. */
  committedFollowUpAt: Date | null
  /** 0-1 position through the pipeline. */
  stageProgress: number
  /**
   * Days to satisfy a stated precondition before this is even applicable.
   * A grant you could win in three weeks and one that first needs six months
   * of establishing a state presence are not the same opportunity.
   */
  preconditionLeadTimeDays?: number | null
  /**
   * Soonest close among open federal grants this organization could apply for
   * (or partner on). Null when none is inside the window. A smaller signal than
   * the organization's own deadline: a national grant matches every board and
   * college at once, so it nudges rather than reorders.
   */
  fundingCloseAt?: Date | null
  /**
   * Named people we could write to at this organization. More than one is a better shot (another way in when one goes quiet).
   * Opportunities only.
   */
  contactCount?: number
  /** Most recent touch of any kind, or null if never contacted. Not scored (owner, 2026-12-04: most leads are people he
   * does not know yet, so "never contacted" is the normal state, not a fault). */
  lastTouchedAt: Date | null
  /** Used as the staleness floor when nothing has ever been logged. */
  createdAt: Date
  now?: Date
  /**
   * How well-known this contact is to you personally — set by hand (a
   * LinkedIn connection degree, or your own judgement), separate from
   * `warmPath`'s org-level "who do we know there" signal. Person-only;
   * opportunities never pass this. Folded into warmPath as an additional
   * source of the same underlying thing (a real route in), not averaged —
   * a confirmed 1st-degree connection shouldn't be diluted by an absent
   * `connectedAt` from the LinkedIn export.
   */
  warmth?: CrmWarmth
  /**
   * True once you've actually categorized this person (a contact type is
   * set) — the difference between a bare row a sweep created and one you've
   * looked at and made a call on. Person-only.
   */
  isCategorized?: boolean
  /**
   * When they last wrote to us (an inbound email). Someone who replied this fortnight is a live conversation and outranks an
   * identical contact who has never answered. Person-only.
   */
  repliedAt?: Date | null
}

export interface ScoreBreakdown {
  score: number
  quality: number
  warmPath: number
  deadline: number
  funding: number
  momentum: number
  /** Always 0 since 2026-12-04; kept so stored breakdowns still read. */
  staleness: number
  contacts: number
  multiplier: number
  precondition: number
  curation: number
  engagement: number
}

const DAY = 86_400_000

/**
 * How much a precondition should cost.
 *
 * Capped at 0.6 so a long runway discounts rather than disqualifies. Kept here
 * rather than imported so the scoring module stays free of other dependencies.
 */
function preconditionPenalty(leadTimeDays: number | null | undefined): number {
  if (!leadTimeDays || leadTimeDays <= 0) return 0
  return Math.min(0.6, leadTimeDays / 365)
}

/** 1.0 inside 14 days, 0.5 inside 60, 0 beyond. Past-due counts as maximum. */
export function deadlineUrgency(due: Date | null, now: Date): number {
  if (!due) return 0
  const days = (due.getTime() - now.getTime()) / DAY
  if (days <= 14) return 1
  if (days <= 60) return 0.5
  return 0
}

/**
 * Staleness rises with days since the last touch, capped at 90.
 *
 * Never-contacted deliberately measures from when the record was created, not
 * from zero: a lead sitting untouched for two months is stale whether or not
 * anyone has written to it. The Microsoft outplacement lead sat 67 days.
 */
export function staleness(lastTouchedAt: Date | null, createdAt: Date, now: Date): number {
  const from = lastTouchedAt ?? createdAt
  const days = Math.max(0, (now.getTime() - from.getTime()) / DAY)
  return Math.min(days, 90) / 90
}

/** Points a matched open grant can add; the organization's own deadline is worth 20. */
export const FUNDING_WEIGHT = 6

export function computePriority(input: ScoreInput): ScoreBreakdown {
  const now = input.now ?? new Date()

  // A promise made to a person is treated as a deadline in its own right, and
  // a broken one is worse than a missed opportunity — so it takes the higher
  // of the two urgencies rather than averaging them away.
  const urgency = Math.max(
    deadlineUrgency(input.nextDueAt, now),
    deadlineUrgency(input.committedFollowUpAt, now)
  )

  const quality = 35 * (QUALITY_WEIGHT[input.quality] ?? 0.3)
  const warmPath = 20 * clamp01(Math.max(input.warmPath, warmthToPathStrength(input.warmth)))
  const deadline = 20 * urgency
  const funding = FUNDING_WEIGHT * deadlineUrgency(input.fundingCloseAt ?? null, now)
  const momentum = 15 * clamp01(input.stageProgress)
  // Named people to write to: one is worth 5, two 8, three or more 10. Time since the last contact is not scored.
  const n = input.contactCount ?? 0
  const contacts = n >= 3 ? 10 : n === 2 ? 8 : n === 1 ? 5 : 0
  // A flat bump, not a percentage of anything else — the point is that a row
  // you've actually categorized should never rank BELOW an identical, still-
  // ungraded one, which a multiplier on an already-small base can't
  // guarantee.
  const curation = input.isCategorized ? 5 : 0

  // A reply in the last two weeks is worth 10, in the last two months 5.
  const repliedDays = input.repliedAt ? (now.getTime() - input.repliedAt.getTime()) / DAY : Infinity
  const engagement = repliedDays <= 14 ? 10 : repliedDays <= 60 ? 5 : 0

  const base = quality + warmPath + deadline + funding + momentum + curation + engagement + contacts
  const multiplier = ELIGIBILITY_MULTIPLIER[input.eligibility] ?? 1
  // A discount, not a disqualification: a valuable program with a long
  // runway should still surface, just below one you could act on this month.
  const precondition = 1 - preconditionPenalty(input.preconditionLeadTimeDays)
  const score = Math.max(0, Math.round(base * multiplier * precondition * 10) / 10)

  return { score, quality, warmPath, deadline, funding, momentum, staleness: 0, contacts, multiplier, precondition, curation, engagement }
}

/** The score's reasons in words, largest first: "deadline in 9 days · warm path · replied 3 days ago · quality A". */
export function priorityWhy(b: ScoreBreakdown, input: ScoreInput, extra: string[] = []): string {
  const now = input.now ?? new Date()
  const days = (d: Date) => Math.round((d.getTime() - now.getTime()) / DAY)
  const due = [input.nextDueAt, input.committedFollowUpAt].filter((d): d is Date => !!d).sort((a, c) => a.getTime() - c.getTime())[0]
  const n = (k: number) => `${k} day${k === 1 ? '' : 's'}`
  const parts: [number, string][] = []
  if (b.deadline > 0 && due) parts.push([b.deadline, days(due) < 0 ? `overdue by ${n(-days(due))}` : days(due) === 0 ? 'due today' : `due in ${n(days(due))}`])
  if (b.engagement > 0 && input.repliedAt) parts.push([b.engagement, `replied ${n(Math.max(0, -days(input.repliedAt)))} ago`])
  if (b.warmPath >= 12) parts.push([b.warmPath, 'warm path in'])
  if (b.momentum >= 5) parts.push([b.momentum, 'well along the pipeline'])
  if (b.funding > 0) parts.push([b.funding, 'an open grant they can apply for'])
  if (b.contacts > 0) parts.push([b.contacts, input.contactCount === 1 ? '1 named contact' : `${input.contactCount} named contacts`])
  if (input.quality !== 'UNGRADED') parts.push([b.quality, `quality ${input.quality}`])
  const out = parts.sort((x, y) => y[0] - x[0]).map(([, t]) => t)
  if (b.multiplier < 1) out.push('eligibility limits it')
  return [...out, ...extra].join(' · ') || 'no strong signal yet'
}

/**
 * `connectedAt` (from the LinkedIn export) is the only warm-path signal
 * `warmPathFromContacts` knows about; `warmth` is the newer, more general
 * field (also set from the browser extension's connection-degree scrape) and
 * deserves the same weight for the same underlying fact — a real 1st-degree
 * connection is a real 1st-degree connection regardless of which import path
 * recorded it.
 */
function warmthToPathStrength(warmth: CrmWarmth | undefined): number {
  switch (warmth) {
    case 'HOT': return 1
    case 'WARM': return 0.6
    case 'COLD': return 0.2
    default: return 0
  }
}

function clamp01(n: number): number {
  return Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0
}

/**
 * Warm-path strength inferred from who you already know there.
 *
 * `connectedAt` is only ever set from your own LinkedIn export, so it means a
 * genuine first-degree connection rather than a guess.
 */
export function warmPathFromContacts(contacts: { connectedAt: Date | null }[]): number {
  if (contacts.length === 0) return 0.2
  return contacts.some((c) => c.connectedAt) ? 1 : 0.6
}

const PATH_STRENGTH: Record<string, number> = {
  STRONG: 1, MEDIUM: 0.7, WEAK: 0.45, UNVERIFIED: 0.35,
}

/**
 * Warm-path strength from recorded routes in.
 *
 * A path that has actually produced an introduction is the strongest signal
 * there is; one that was declined is worth nothing and must not keep
 * inflating the score. Deliberately takes the BEST live route rather than
 * averaging — one strong path is not weakened by three speculative ones.
 */
export function warmPathFromIntroPaths(
  paths: { strength: string; status: string }[]
): number {
  const live = paths.filter((p) => p.status !== 'DECLINED')
  if (live.length === 0) return 0
  return Math.max(
    ...live.map((p) => (p.status === 'INTRO_MADE' ? 1 : PATH_STRENGTH[p.strength] ?? 0.35))
  )
}

/** The best evidence available: a recorded route, or who you know there. */
export function bestWarmPath(
  contacts: { connectedAt: Date | null }[],
  paths: { strength: string; status: string }[]
): number {
  return Math.max(warmPathFromContacts(contacts), warmPathFromIntroPaths(paths))
}
