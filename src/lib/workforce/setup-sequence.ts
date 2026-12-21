// First-login setup for a workforce organization's administrator (owner brief, 2026-12-21; order changed the same day to
// organization, people, region, markets, campaign, rules, partners): the program builder, one step on screen at a time. Each step is done when its data exists, so the sequence resumes wherever the admin
// left it; a step can be skipped (kept in Institution.enabledFeatures.setupSkipped) and opened again with ?step=<key>.
//
// This is the step registry: SETUP_STEPS is the ordered list of step definitions (id, title, why, how, completion check, payoff).
// Saved progress per org is the data each check reads plus enabledFeatures.setupSkipped. Each step's on-screen body is registered
// by id in src/components/higher-ed/SetupSequence.tsx (STEP_BODIES). To add a step: a definition here, a body there.
// Pure and client-safe.

export const SETUP_STEP_KEYS = ['org', 'people', 'region', 'markets', 'industries', 'campaign', 'rules', 'partners'] as const
export type SetupStepKey = (typeof SETUP_STEP_KEYS)[number]

export const isSetupStepKey = (v: unknown): v is SetupStepKey => typeof v === 'string' && (SETUP_STEP_KEYS as readonly string[]).includes(v)

export const MAX_TRACKED_MARKETS = 8

export interface SetupFacts {
  /** Logo or color set, or the organization step saved in the program builder. */
  orgSaved: boolean
  region: { label: string; radiusMiles: number | null } | null
  trackedMarkets: string[]
  /** NAICS sectors in enabledFeatures.trackedIndustries (src/lib/workforce/industries.ts); optional for callers that predate the step. */
  trackedIndustries?: string[]
  campaigns: number
  rulesSaved: boolean
  otherStaff: number
  staffRoles: boolean
  /** People on the team send list (enabledFeatures.setupDrafts.staff), not sent yet. */
  staffDrafted: number
  partnersInvited: number
  partnersJoined: number
  memberCompanies: number
  /** Organizations and companies on the partner and member send lists, not sent yet. */
  partnersDrafted: number
}

export interface SetupStep {
  key: SetupStepKey
  title: string
  why: string
  // How it works, in one line: what happens when they do it.
  how: string
  done: boolean
  // What the admin has once the step is done, in one line: the payoff.
  payoff: string | null
}

const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`

interface StepDef {
  key: SetupStepKey
  title: string
  why: (f: SetupFacts) => string
  how: string
  done: (f: SetupFacts) => boolean
  payoff: (f: SetupFacts) => string
}

/** The registry, in the owner's order (2026-12-21): organization, people, region, markets, campaign, rules, partners. */
export const SETUP_STEPS: StepDef[] = [
  {
    key: 'org',
    title: 'Your organization',
    why: () => 'Your name, logo, color and what you do. Every page your people, employers and partners open carries it.',
    how: 'Check what is filled in, add a logo and a color, and save.',
    done: (f) => f.orgSaved,
    payoff: () => 'Your name and logo are on every page your people see.',
  },
  {
    key: 'people',
    title: 'Your team',
    why: (f) => (f.staffRoles ? 'The colleagues who work the program with you.' : 'The free plan has one administrator. Inviting colleagues is part of the paid plan.'),
    how: 'Paste a list or upload a spreadsheet and pick what each person can see and do. Nothing is sent until you press Send on your to-do list.',
    done: (f) => f.otherStaff > 0 || f.staffDrafted > 0,
    payoff: (f) => [f.otherStaff ? `${plural(f.otherStaff, 'colleague')} invited` : null, f.staffDrafted ? `${plural(f.staffDrafted, 'person', 'people')} on your send list` : null].filter(Boolean).join(', ') + '.',
  },
  {
    key: 'region',
    title: 'Your region',
    why: () => 'The counties you serve and the jobs you care about. Jobs, layoff alerts and grants are counted from here.',
    how: 'Pick your counties. The jobs, layoffs and colleges in them are counted as you choose.',
    done: (f) => !!f.region,
    payoff: (f) => `Jobs within ${f.region?.radiusMiles ?? 50} miles of ${f.region?.label} rank first.`,
  },
  {
    key: 'markets',
    title: 'Your markets',
    why: () => 'The cities you recruit from. For each, switch on what you want to follow: layoffs, jobs, pay, incentives, retraining.',
    how: 'Search for a city and add it. Each switch shows its first numbers as you turn it on.',
    done: (f) => f.trackedMarkets.length > 0,
    payoff: (f) => `Tracking ${plural(f.trackedMarkets.length, 'market')}.`,
  },
  {
    // Sits with the markets: the same question (whom do we recruit?) asked by industry instead of by city (owner, 2026-12-21).
    key: 'industries',
    title: 'Pick the industries you recruit from',
    why: () => 'Your region’s biggest industries, by jobs and against the US. When one of them has a layoff anywhere in the country, you see the open jobs here those workers fit.',
    how: 'Keep the suggested industries or pick your own, up to six. Each layoff in them comes with a landing page, a campaign link and drafted posts.',
    done: (f) => (f.trackedIndustries?.length ?? 0) > 0,
    payoff: (f) => `Tracking ${plural(f.trackedIndustries?.length ?? 0, 'industry', 'industries')}.`,
  },
  {
    key: 'campaign',
    title: 'Your campaign',
    why: () => 'A page of your live jobs for the people in one market, with a tracked link for your ads.',
    how: 'Start one for a market, change the headline, and open the link on your phone to see your visit counted.',
    done: (f) => f.campaigns > 0,
    payoff: (f) => `${plural(f.campaigns, 'campaign')} running.`,
  },
  {
    key: 'rules',
    title: 'Your rules',
    why: () => 'A few choices about job posts, applicants, partner updates and sign-in. The safest option is already picked.',
    how: 'Change any choice. What it means shows beside it.',
    done: (f) => f.rulesSaved,
    payoff: () => 'Your rules are set.',
  },
  {
    key: 'partners',
    title: 'Your partners',
    why: () => 'Counties, colleges, your workforce board, neighboring chambers and your member companies. Each gets its own page in your network, free.',
    how: 'Paste or upload your partners and members. Nothing is sent until you press Send on your to-do list.',
    done: (f) => f.partnersInvited > 0 || f.memberCompanies > 0 || f.partnersDrafted > 0,
    payoff: (f) =>
      [
        f.partnersInvited ? `${plural(f.partnersInvited, 'organization')} invited${f.partnersJoined ? `, ${f.partnersJoined.toLocaleString()} joined` : ''}` : null,
        f.memberCompanies ? `${plural(f.memberCompanies, 'member company', 'member companies')} on your list` : null,
        f.partnersDrafted ? `${f.partnersDrafted.toLocaleString()} on your send list` : null,
      ].filter(Boolean).join(', ') + '.',
  },
]

export function setupSteps(f: SetupFacts): SetupStep[] {
  return SETUP_STEPS.map((d) => {
    const done = d.done(f)
    return { key: d.key, title: d.title, why: d.why(f), how: d.how, done, payoff: done ? d.payoff(f) : null }
  })
}

/**
 * The step on screen: the one asked for (?step=), else the first step neither done nor skipped. Null when every step is done
 * or skipped, which is when the sequence gives way to the full checklist.
 */
export function currentSetupStep(steps: SetupStep[], skipped: readonly string[], requested?: string | null): SetupStepKey | null {
  if (isSetupStepKey(requested)) return requested
  return steps.find((s) => !s.done && !skipped.includes(s.key))?.key ?? null
}

/** The step after this one that still needs doing (skipped steps included, so "Next" never jumps past one silently). */
export function nextSetupStep(steps: SetupStep[], from: SetupStepKey): SetupStepKey | null {
  const i = steps.findIndex((s) => s.key === from)
  return steps.slice(i + 1).find((s) => !s.done)?.key ?? steps.slice(0, i).find((s) => !s.done)?.key ?? null
}

/** The list stored in enabledFeatures.setupSkipped, cleaned of anything that is not a step key. */
export function readSkipped(v: unknown): SetupStepKey[] {
  return Array.isArray(v) ? v.filter(isSetupStepKey) : []
}

/** The CBSA codes stored in enabledFeatures.trackedMarkets: five digits each, unique, at most MAX_TRACKED_MARKETS. */
export function readTrackedMarkets(v: unknown): string[] {
  if (!Array.isArray(v)) return []
  return [...new Set(v.filter((x): x is string => typeof x === 'string' && /^\d{5}$/.test(x)))].slice(0, MAX_TRACKED_MARKETS)
}

/** The market tracker for a set of metros (the tracker reads ?markets=<cbsa,...>). */
export const marketTrackerPath = (cbsas: string[]) => `/demo/louisville-talent?markets=${cbsas.join(',')}`
