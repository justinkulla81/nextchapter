// "Moving to <region>?": the one optional question a region sign-up answers at the Where step (docs/onboarding-flow.md, step 4).
// Pure and client-safe. Kept on CandidateProfile.journeyDetails.relocationIntent (JSON, no new column).
//
// Who sees it: the region's organization sees only counts, and only cells of MIN_CELL people or more (aggregateRelocation). A person's
// own answer is shown to an organization by name only when that person turned on SHARE_NEEDS for it (the same switch that shows the
// "Moving here" track and the help they need; src/lib/workforce/people-crm.ts), never otherwise (relocationForOrg).

export const RELOCATION_INTENT_KEY = 'relocationIntent'

export const INTENTS = [
  { value: 'yes', label: 'Yes' },
  { value: 'maybe', label: 'Maybe' },
  { value: 'no', label: 'No' },
] as const
export const TIMINGS = [
  { value: '0_3', label: '0–3 months' },
  { value: '3_6', label: '3–6 months' },
  { value: '6_12', label: '6–12 months' },
  { value: 'not_sure', label: 'Not sure' },
] as const
export const HOUSEHOLDS = [
  { value: 'just_me', label: 'Just me' },
  { value: 'partner_job', label: 'With a partner who also needs a job' },
  { value: 'family', label: 'With family' },
] as const

/** "Have you lived in the <region> area before?" (owner, 2026-12-21): asked after a yes or maybe, optional. Yes makes them a returner. */
export const LIVED_BEFORE = [
  { value: 'yes', label: 'Yes' },
  { value: 'no', label: 'No' },
] as const

export type Intent = (typeof INTENTS)[number]['value']
export type LivedBefore = (typeof LIVED_BEFORE)[number]['value']
export type Timing = (typeof TIMINGS)[number]['value']
export type Household = (typeof HOUSEHOLDS)[number]['value']

export interface RelocationIntent {
  region: string
  intent: Intent
  /** Only asked after a yes or maybe. */
  timing: Timing | null
  household: Household | null
  /** Lived in the region before (a returner on a yes). Only asked after a yes or maybe; null when skipped. */
  livedBefore: LivedBefore | null
  /** Where the sign-up came from: the region's board or a campaign link. */
  source: 'board' | 'campaign'
  at: string
}

/** The form's field names (hidden inputs the adjacent buttons set). */
export const RELOCATION_FIELDS = { intent: 'relocIntent', timing: 'relocTiming', household: 'relocHousehold', livedBefore: 'relocLivedBefore' } as const

const pick = <T extends string>(list: readonly { value: T }[], v: unknown): T | null => (typeof v === 'string' && list.some((o) => o.value === v) ? (v as T) : null)

/** The answer the form posted, or null when the question was skipped. Timing, household and lived-before are dropped after a no. */
export function relocationIntentFrom(get: (name: string) => unknown, region: string, source: 'board' | 'campaign', now = new Date()): RelocationIntent | null {
  const intent = pick(INTENTS, get(RELOCATION_FIELDS.intent))
  if (!intent) return null
  const moving = intent !== 'no'
  return {
    region,
    intent,
    timing: moving ? pick(TIMINGS, get(RELOCATION_FIELDS.timing)) : null,
    household: moving ? pick(HOUSEHOLDS, get(RELOCATION_FIELDS.household)) : null,
    livedBefore: moving ? pick(LIVED_BEFORE, get(RELOCATION_FIELDS.livedBefore)) : null,
    source,
    at: now.toISOString(),
  }
}

/** The saved answer, read back; null when there is none or it is malformed. */
export function relocationIntentOf(journeyDetails: unknown): RelocationIntent | null {
  const v = (journeyDetails as Record<string, unknown> | null)?.[RELOCATION_INTENT_KEY] as Partial<RelocationIntent> | undefined
  if (!v || typeof v !== 'object' || typeof v.region !== 'string') return null
  const intent = pick(INTENTS, v.intent)
  if (!intent) return null
  return {
    region: v.region,
    intent,
    timing: pick(TIMINGS, v.timing),
    household: pick(HOUSEHOLDS, v.household),
    livedBefore: pick(LIVED_BEFORE, v.livedBefore),
    source: v.source === 'campaign' ? 'campaign' : 'board',
    at: typeof v.at === 'string' ? v.at : '',
  }
}

/** Smallest group an organization is shown a count for. */
export const MIN_CELL = 10

/** A count, or null when fewer than MIN_CELL people are in it (shown as "fewer than 10"). */
export type Cell = number | null
const cell = (n: number): Cell => (n >= MIN_CELL ? n : null)

export interface RelocationAggregate {
  /** People who answered; null below MIN_CELL, and then every other count is withheld too. */
  answered: Cell
  intent: Record<Intent, Cell>
  /** Among yes and maybe. */
  timing: Record<Timing, Cell>
  household: Record<Household, Cell>
}

/**
 * What an organization may see of its region's answers: counts only, each withheld below MIN_CELL. Below MIN_CELL answers in all,
 * nothing is shown, so a small total cannot be split by subtraction. A cell that could be worked out from the total and the shown
 * cells is withheld too (complementary suppression): when exactly one cell in a group is small, the next smallest is withheld with it.
 */
export function aggregateRelocation(rows: Pick<RelocationIntent, 'intent' | 'timing' | 'household'>[]): RelocationAggregate {
  const intent = { yes: 0, maybe: 0, no: 0 } as Record<Intent, number>
  const timing = { '0_3': 0, '3_6': 0, '6_12': 0, not_sure: 0 } as Record<Timing, number>
  const household = { just_me: 0, partner_job: 0, family: 0 } as Record<Household, number>
  for (const r of rows) {
    intent[r.intent]++
    if (r.intent !== 'no') {
      if (r.timing) timing[r.timing]++
      if (r.household) household[r.household]++
    }
  }
  const total = rows.length
  const hideAll = total < MIN_CELL
  const group = <K extends string>(counts: Record<K, number>): Record<K, Cell> => {
    const out = {} as Record<K, Cell>
    const keys = Object.keys(counts) as K[]
    for (const k of keys) out[k] = hideAll ? null : cell(counts[k])
    // Exactly one hidden non-zero cell could be worked out from the others: hide the smallest shown one too.
    const hidden = keys.filter((k) => out[k] === null && counts[k] > 0)
    if (!hideAll && hidden.length === 1) {
      const next = keys.filter((k) => out[k] !== null && counts[k] > 0).sort((a, b) => counts[a] - counts[b])[0]
      if (next) out[next] = null
    }
    return out
  }
  return { answered: hideAll ? null : total, intent: group(intent), timing: group(timing), household: group(household) }
}

/** One person's answer as an organization may see it: only with their SHARE_NEEDS consent for that organization. */
export function relocationForOrg(answer: RelocationIntent | null, sharesNeeds: boolean): RelocationIntent | null {
  return sharesNeeds ? answer : null
}

export const labelOf = <T extends string>(list: readonly { value: T; label: string }[], v: T | null) => list.find((o) => o.value === v)?.label ?? null
