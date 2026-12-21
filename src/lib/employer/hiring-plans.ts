// Employer hiring plans (owner, 2026-12-21): the one source of truth for what a member company of a customer organization
// (an economic development org, a chamber, a workforce board) gets on each plan, what it costs, and the gate the features
// use. Pure data and rules; no database here (the stored plan is read in ./hiring-plan-server.ts).
//
// There is no payment system: a plan is set by NextChapter staff or by the customer organization's admin, and "Upgrade" sends
// a request, never a checkout. Prices appear only inside the portal and admin. The website shows plans, not prices
// (docs/specs/plans-and-pricing-structure.md, src/test/no-public-prices.test.ts): never import the price helpers into a
// public page. Outplacement stays per seat and is never bundled into a hiring plan.

export type HiringPlanKey = 'FREE' | 'HIRING' | 'HIRING_PRO'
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
  // Hiring
  | 'shared_people'
  | 'featured_jobs'
  | 'applicant_tracker'
  | 'talent_search'
  | 'hiring_report'
  // Hiring Pro
  | 'multi_location'
  | 'pay_data'
  | 'branded_careers'
  | 'relocation_incentives'
  | 'outplacement_discount'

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
  outplacement_discount: '10% off outplacement seats',
}

/** A feature label mid-sentence: first letter lowercased, names like Dossier left as written. */
export const lowerFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1)

export interface HiringPlan {
  key: HiringPlanKey
  label: string
  /** One line on who it is for. */
  blurb: string
  /** What this plan adds over the one below it, in order. */
  adds: HiringFeature[]
  /** List prices in whole dollars; null for Free. Portal and admin only. */
  price: { MONTH: number; YEAR: number } | null
}

export const HIRING_PLANS: HiringPlan[] = [
  {
    key: 'FREE',
    label: 'Free',
    blurb: 'For every employer the organization invites.',
    adds: ['post_jobs', 'company_profile', 'relocation_pledge', 'shared_movers', 'mover_note', 'introductions', 'job_stats', 'career_site_jobs'],
    price: null,
  },
  {
    key: 'HIRING',
    label: 'Hiring',
    blurb: 'For an employer hiring through the board every month.',
    adds: ['shared_people', 'featured_jobs', 'applicant_tracker', 'talent_search', 'hiring_report'],
    price: { MONTH: 150, YEAR: 1500 },
  },
  {
    key: 'HIRING_PRO',
    label: 'Hiring Pro',
    blurb: 'For an employer with several sites and hiring teams: several locations and users, pay and competitor data, and relocation help for new hires.',
    adds: ['multi_location', 'pay_data', 'branded_careers', 'relocation_incentives', 'outplacement_discount'],
    price: { MONTH: 400, YEAR: 4000 },
  },
]

const RANK: Record<HiringPlanKey, number> = { FREE: 0, HIRING: 1, HIRING_PRO: 2 }

export function isHiringPlan(v: unknown): v is HiringPlanKey {
  return v === 'FREE' || v === 'HIRING' || v === 'HIRING_PRO'
}
export const isBilling = (v: unknown): v is Billing => v === 'MONTH' || v === 'YEAR'

export function hiringPlan(key: HiringPlanKey): HiringPlan {
  return HIRING_PLANS.find((p) => p.key === key)!
}

/** The lowest plan that includes a feature. */
export function planFor(feature: HiringFeature): HiringPlanKey {
  return HIRING_PLANS.find((p) => p.adds.includes(feature))!.key
}

/** The gate: does this plan include the feature? Every plan includes everything below it. */
export function planAllows(plan: HiringPlanKey, feature: HiringFeature): boolean {
  return RANK[plan] >= RANK[planFor(feature)]
}

/** Every feature a plan includes, lowest plan's first. */
export function featuresOf(plan: HiringPlanKey): HiringFeature[] {
  return HIRING_PLANS.filter((p) => RANK[p.key] <= RANK[plan]).flatMap((p) => p.adds)
}

/** Plans above this one, for the "Upgrade" choices. */
export function upgradesFrom(plan: HiringPlanKey): HiringPlan[] {
  return HIRING_PLANS.filter((p) => RANK[p.key] > RANK[plan])
}

/** The largest member discount an organization can set on Hiring and Hiring Pro. */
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

/** The price of a paid plan for one employer; null for Free. A member rate applies automatically when the employer is a member. */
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

/** Outplacement is sold per seat, never bundled (portal and admin only). Hiring Pro takes 10% off. */
export const OUTPLACEMENT_SEATS = [
  { key: 'CORE', label: 'Core', price: 895 },
  { key: 'PLUS', label: 'Plus', price: 2450 },
  { key: 'PREMIUM', label: 'Premium', price: 7450 },
] as const
export const PRO_OUTPLACEMENT_DISCOUNT_PCT = 10

export function seatPrice(price: number, plan: HiringPlanKey): number {
  return planAllows(plan, 'outplacement_discount') ? Math.round(price * (1 - PRO_OUTPLACEMENT_DISCOUNT_PCT / 100)) : price
}

export const usd = (n: number) => n.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 })
export const billingLabel = (b: Billing) => (b === 'MONTH' ? 'a month' : 'a year')
