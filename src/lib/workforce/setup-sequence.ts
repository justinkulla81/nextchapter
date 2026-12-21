// First-login setup for a workforce organization's administrator (owner brief, 2026-12-21): the launch checklist as a short
// sequence, one step on screen at a time. Each step is done when its data exists, so the sequence resumes wherever the admin
// left it; a step can be skipped (kept in Institution.enabledFeatures.setupSkipped) and opened again with ?step=<key>.
//
// This is the step registry: SETUP_STEPS is the ordered list of step definitions (id, title, why, how, completion check, payoff).
// Saved progress per org is the data each check reads plus enabledFeatures.setupSkipped. Each step's on-screen body is registered
// by id in src/components/higher-ed/SetupSequence.tsx (STEP_BODIES). To add a step: a definition here, a body there.
// Pure and client-safe.

export const SETUP_STEP_KEYS = ['region', 'markets', 'industries', 'branding', 'team', 'partners', 'members'] as const
export type SetupStepKey = (typeof SETUP_STEP_KEYS)[number]

export const isSetupStepKey = (v: unknown): v is SetupStepKey => typeof v === 'string' && (SETUP_STEP_KEYS as readonly string[]).includes(v)

export const MAX_TRACKED_MARKETS = 8

export interface SetupFacts {
  region: { label: string; radiusMiles: number | null } | null
  trackedMarkets: string[]
  /** NAICS sectors in enabledFeatures.trackedIndustries (src/lib/workforce/industries.ts); optional for callers that predate the step. */
  trackedIndustries?: string[]
  branded: boolean
  otherStaff: number
  staffRoles: boolean
  partnersInvited: number
  partnersJoined: number
  memberCompanies: number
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

/** The registry, in order. */
export const SETUP_STEPS: StepDef[] = [
  {
    key: 'region',
    title: 'Set your region',
    why: () => 'A city and the miles around it. Local jobs rank first for your people, and a hire there counts as kept.',
    how: 'Pick a city and a radius. Every job list and report starts from it.',
    done: (f) => !!f.region,
    payoff: (f) => `Jobs within ${f.region?.radiusMiles ?? 50} miles of ${f.region?.label} rank first.`,
  },
  {
    key: 'markets',
    title: 'Pick the markets you track',
    why: () => 'The metros you recruit from, compete with or send people to. You see their jobs, pay, cost of living and layoffs next to yours.',
    how: 'Search for a metro and add it. Its first numbers show as soon as you save.',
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
    key: 'branding',
    title: 'Add your logo and color',
    why: () => 'Every page your people, employers and partners open carries your name, not ours.',
    how: 'Upload a logo and pick a color. Everyone sees it on their next page.',
    done: (f) => f.branded,
    payoff: () => 'Your logo and color are on every page your people see.',
  },
  {
    key: 'team',
    title: 'Invite your team',
    why: (f) => (f.staffRoles ? 'Your colleagues work the same people, companies and partners with you.' : 'The free plan has one administrator. Inviting colleagues is part of the paid plan.'),
    how: 'Paste a list or upload a spreadsheet, pick what each person can see and do, check the preview, then send. Nothing goes out before you press send.',
    done: (f) => f.otherStaff > 0,
    payoff: (f) => `${plural(f.otherStaff, 'colleague')} invited.`,
  },
  {
    key: 'partners',
    title: 'Invite your partners',
    why: () => 'Counties, colleges, neighboring chambers and economic development partners. Each gets its own page in your network, free.',
    how: 'Paste or upload your partners. Each contact gets an invitation; a partner without one gets a link for you to send.',
    done: (f) => f.partnersInvited > 0,
    payoff: (f) => `${plural(f.partnersInvited, 'organization')} invited${f.partnersJoined ? `, ${f.partnersJoined.toLocaleString()} joined` : ''}.`,
  },
  {
    key: 'members',
    title: 'Import your member companies',
    why: () => 'Your member list as a spreadsheet. Their layoffs and openings show up for you first.',
    how: 'Upload your member directory. Companies already on your list are left as they are.',
    done: (f) => f.memberCompanies > 0,
    payoff: (f) => `${plural(f.memberCompanies, 'member company', 'member companies')} on your list.`,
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
