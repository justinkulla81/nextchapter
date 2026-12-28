// Employer hiring plans (owner, 2026-12-21): the one source of truth for what a member company of a customer organization
// (an economic development org, a chamber, a workforce board) gets on each plan, what it costs, and the gate the features
// use. Pure data and rules; no database here (the stored plan is read in ./hiring-plan-server.ts).
//
// There is no payment system: a plan is set by NextChapter staff or by the customer organization's admin, and "Upgrade" sends
// a request, never a checkout. Prices appear only inside the portal and admin. The website shows plans, not prices
// (docs/specs/plans-and-pricing-structure.md, src/test/no-public-prices.test.ts): never import the price helpers into a
// public page. Outplacement is per departing person; Learning and development and Enterprise are
// agreed with NextChapter ("Ask for pricing"); no price is set for them here.

export type HiringPlanKey = 'FREE' | 'HIRING' | 'OUTPLACEMENT' | 'LEARNING' | 'ENTERPRISE'
export type Billing = 'MONTH' | 'YEAR'

export type HiringFeature =
  // Free (invited by a customer organization)
  | 'post_jobs'
  | 'company_profile'
  | 'relocation_pledge'
  | 'shared_movers'
  | 'mover_note'
  | 'introductions'
  | 'job_stats'
  | 'career_site_jobs'
  // Hiring (owner, 2026-12-21: the one hiring plan; everything that was Hiring Pro is in it)
  | 'shared_people'
  | 'featured_jobs'
  | 'applicant_tracker'
  | 'talent_search'
  | 'hiring_report'
  | 'multi_location'
  | 'pay_data'
  | 'branded_careers'
  | 'relocation_incentives'
  // Outplacement (the employer side's Outplacement section, src/lib/employer/sections.ts)
  | 'outplacement_seats'
  | 'outplacement_roster'
  | 'outplacement_scorecard'
  | 'compliance_pack'
  // Learning and development (the employer side's Employees section: learning and retention)
  | 'ai_skills_training'
  | 'skills_gap'
  | 'promotion_prep'
  | 'internal_roles'

export const FEATURE_LABELS: Record<HiringFeature, string> = {
  post_jobs: 'Post jobs on the region’s board, with the organization’s approval',
  company_profile: 'A company profile',
  relocation_pledge: 'The relocation pledge and badge',
  shared_movers: 'How many people who chose to share match your jobs, and how many are moving here (a count)',
  mover_note: 'A monthly note on interested relocators',
  introductions: 'Introductions from the organization’s staff',
  job_stats: 'Views and applications for each job',
  // Owner decision 2026-12-21: we read every employer's jobs for free, so no plan gates or sells it.
  career_site_jobs: 'Jobs on your own career site are read for free',
  // Owner decision 2026-12-21: on Free a member employer sees counts only; who the people are unlocks on Hiring.
  shared_people: 'See the Dossiers of the people who chose to share, and ask each for an introduction',
  featured_jobs: 'Featured and pinned jobs',
  applicant_tracker: 'An applicant tracker for each job, with the Dossier of each applicant from the board who shares it',
  talent_search: 'Search job seekers who opted in, including people moving to the region',
  hiring_report: 'A hiring report, with jobs filled through the board, and an export',
  multi_location: 'Several locations and users',
  pay_data: 'Pay and competitor hiring data for your roles',
  branded_careers: 'A careers page in your own branding',
  relocation_incentives: 'Help with relocation incentives for new hires',
  outplacement_seats: 'Outplacement seats for the people you lay off: their job market, a weekly plan, coaching and a Dossier they keep',
  outplacement_roster: 'A roster of everyone enrolled and where they are',
  outplacement_scorecard: 'An outcomes scorecard, reported without names',
  compliance_pack: 'A compliance pack for your legal team',
  ai_skills_training: 'AI skills training and courses for your people',
  skills_gap: 'A view of your team’s skills gap against local jobs',
  promotion_prep: 'Promotion and raise preparation',
  internal_roles: 'Internal roles, so people move inside the company before they look outside',
}

/** A feature label mid-sentence: first letter lowercased, names like Dossier left as written. */
export const lowerFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1)

/** How a plan is priced: no charge, a set monthly or yearly price, per departing person, or agreed with NextChapter. */
export type PlanPricing = 'free' | 'fixed' | 'per_seat' | 'ask'

export interface HiringPlan {
  key: HiringPlanKey
  label: string
  /** One line on who it is for. */
  blurb: string
  /** What this plan adds over Free, in order (Enterprise adds nothing of its own: it is the plans in `includes`). */
  adds: HiringFeature[]
  /** The paid plans this one is made of (Enterprise). */
  includes: HiringPlanKey[]
  pricing: PlanPricing
  /** List prices in whole dollars, for a 'fixed' plan only. Portal and admin only. */
  price: { MONTH: number; YEAR: number } | null
}

export const HIRING_PLANS: HiringPlan[] = [
  {
    key: 'FREE',
    label: 'Free',
    blurb: 'For every employer the organization invites.',
    adds: ['post_jobs', 'company_profile', 'relocation_pledge', 'shared_movers', 'mover_note', 'introductions', 'job_stats', 'career_site_jobs'],
    includes: [],
    pricing: 'free',
    price: null,
  },
  {
    key: 'HIRING',
    label: 'Hiring',
    blurb: 'For an employer hiring through the board: see who is interested, track applicants and hire people moving here.',
    adds: ['shared_people', 'featured_jobs', 'applicant_tracker', 'talent_search', 'hiring_report', 'multi_location', 'pay_data', 'branded_careers', 'relocation_incentives'],
    includes: [],
    pricing: 'fixed',
    price: { MONTH: 150, YEAR: 1500 },
  },
  {
    key: 'OUTPLACEMENT',
    label: 'Outplacement',
    blurb: 'For an employer with a layoff: support for the people leaving, with reporting for HR and legal.',
    adds: ['outplacement_seats', 'outplacement_roster', 'outplacement_scorecard', 'compliance_pack'],
    includes: [],
    pricing: 'per_seat',
    price: null,
  },
  {
    key: 'LEARNING',
    label: 'Learning and development',
    blurb: 'For an employer growing the people it has: AI skills training, the skills gap, promotions and internal moves.',
    adds: ['ai_skills_training', 'skills_gap', 'promotion_prep', 'internal_roles'],
    includes: [],
    pricing: 'ask',
    price: null,
  },
  {
    key: 'ENTERPRISE',
    label: 'Enterprise',
    blurb: 'Hiring, Outplacement and Learning and development together.',
    adds: [],
    includes: ['HIRING', 'OUTPLACEMENT', 'LEARNING'],
    pricing: 'ask',
    price: null,
  },
]

export const PLAN_KEYS: HiringPlanKey[] = HIRING_PLANS.map((p) => p.key)

export function isHiringPlan(v: unknown): v is HiringPlanKey {
  return typeof v === 'string' && (PLAN_KEYS as string[]).includes(v)
}
export const isBilling = (v: unknown): v is Billing => v === 'MONTH' || v === 'YEAR'

/**
 * A stored plan value as a plan. HIRING_PRO was folded into Hiring (owner, 2026-12-21): a row or request that still says it
 * reads as Hiring. Anything unknown reads as null.
 */
export function readPlan(v: unknown): HiringPlanKey | null {
  if (v === 'HIRING_PRO') return 'HIRING'
  return isHiringPlan(v) ? v : null
}

/** Stored values that mean Hiring is included (the old Hiring Pro value too), for SQL filters. */
export const PLANS_WITH_HIRING_SQL = ['HIRING', 'HIRING_PRO', 'ENTERPRISE'] as const

export function hiringPlan(key: HiringPlanKey): HiringPlan {
  return HIRING_PLANS.find((p) => p.key === key)!
}

/** The plans a plan is made of, itself included (Enterprise: Hiring, Outplacement, Learning and development). */
function parts(plan: HiringPlanKey): HiringPlan[] {
  const p = hiringPlan(plan)
  return [p, ...p.includes.map(hiringPlan)]
}

/** The lowest plan that includes a feature: Free, or the one paid plan that sells it. */
export function planFor(feature: HiringFeature): HiringPlanKey {
  return HIRING_PLANS.find((p) => p.adds.includes(feature))!.key
}

/** Every feature a plan includes: Free's, then its own (Enterprise: all three paid plans'). */
export function featuresOf(plan: HiringPlanKey): HiringFeature[] {
  const own = plan === 'FREE' ? [] : parts(plan).flatMap((p) => p.adds)
  return [...hiringPlan('FREE').adds, ...own]
}

/** The gate: does this plan include the feature? Every plan includes Free; Enterprise includes every paid plan. */
export function planAllows(plan: HiringPlanKey, feature: HiringFeature): boolean {
  return featuresOf(plan).includes(feature)
}

/** Plans that include everything this one has and more, for the "Ask for" choices (from Hiring, only Enterprise). */
export function upgradesFrom(plan: HiringPlanKey): HiringPlan[] {
  const have = featuresOf(plan)
  return HIRING_PLANS.filter((p) => p.key !== plan && p.key !== 'FREE' && have.every((f) => planAllows(p.key, f)))
}

/** The largest member discount an organization can set on Hiring. */
export const MAX_MEMBER_DISCOUNT_PCT = 50

export function cleanDiscount(raw: unknown): number {
  const n = Math.round(Number(raw))
  if (!Number.isFinite(n) || n <= 0) return 0
  return Math.min(n, MAX_MEMBER_DISCOUNT_PCT)
}

export interface PlanPrice {
  list: number
  /** What this employer pays: the list price less the member discount when it is a member. */
  pays: number
  discountPct: number
}

/** The price of a plan with a set price (Hiring) for one employer; null for Free and for plans priced per seat or on request. A member rate applies automatically when the employer is a member. */
export function priceFor(plan: HiringPlanKey, billing: Billing, opts: { member: boolean; memberDiscountPct: number }): PlanPrice | null {
  const p = hiringPlan(plan).price
  if (!p) return null
  const list = p[billing]
  const discountPct = opts.member ? cleanDiscount(opts.memberDiscountPct) : 0
  return { list, pays: Math.round(list * (1 - discountPct / 100)), discountPct }
}

/** Two months free on a year: what a yearly plan saves against twelve monthly payments. */
export function yearlySaving(plan: HiringPlanKey): number {
  const p = hiringPlan(plan).price
  return p ? p.MONTH * 12 - p.YEAR : 0
}

/**
 * Outplacement is priced per departing person (docs/specs/plans-and-pricing-structure.md; portal and admin only), with a volume
 * discount on the seats in one contract. Seats themselves are set up on an outplacement contract
 * (src/lib/admin/outplacement-contracts.ts).
 */
export const OUTPLACEMENT_SEATS = [
  { key: 'CORE', label: 'Core', price: 895 },
  { key: 'PLUS', label: 'Plus', price: 2450 },
  { key: 'PREMIUM', label: 'Premium', price: 7450 },
] as const
/** Volume discounts, largest first: 25% at 250 seats, 18% at 100, 10% at 25. */
export const OUTPLACEMENT_VOLUME_DISCOUNTS = [
  { seats: 250, pct: 25 },
  { seats: 100, pct: 18 },
  { seats: 25, pct: 10 },
] as const

/** The volume discount for a number of seats in one contract. */
export function outplacementDiscountPct(seats: number): number {
  return OUTPLACEMENT_VOLUME_DISCOUNTS.find((d) => seats >= d.seats)?.pct ?? 0
}

/** One seat's price at a contract's size. */
export function seatPrice(price: number, seats = 1): number {
  return Math.round(price * (1 - outplacementDiscountPct(seats) / 100))
}

export const usd = (n: number) => n.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 })
export const billingLabel = (b: Billing) => (b === 'MONTH' ? 'a month' : 'a year')
