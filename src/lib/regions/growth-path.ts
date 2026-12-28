// The growth path to Complete (owner, 2026-12-21): a chamber or economic development organization's member employers join free, and
// Complete unlocks at no extra cost once enough of them are active. Pure and client-safe; the reads are in ./growth-path-server.ts.
//
// The threshold: 5% of the organization's member companies, never fewer than 25 (One Louisville, about 980 members: 50). NextChapter
// support can set an exact number per contract (enabledFeatures.growthPath.threshold). Active: a member company that did at least one
// of these itself in the last 90 days: posted a job through NextChapter, claimed (connected its hiring login) or edited its company
// profile, made the relocation pledge, or opened a Dossier shared through Get noticed. Jobs we read from its career site never count.
//
// Reaching the threshold never switches Complete on by itself: it opens an admin to-do for NextChapter support (the contract sets the
// term) and the plan page says "Complete is unlocking". Essentials reporting is never gated by any of this.

import { isRegionalProgramOrg } from './program-org-types'

export const GROWTH_ACTIVE_DAYS = 90
export const GROWTH_SHARE = 0.05
export const GROWTH_MIN = 25

/** The org types the growth path applies to. */
export const growthPathApplies = (orgType: string | null | undefined) => isRegionalProgramOrg(orgType)

/** The default threshold for a member count: 5%, rounded up, never fewer than 25. */
export const defaultGrowthThreshold = (members: number) => Math.max(GROWTH_MIN, Math.ceil(Math.max(0, members) * GROWTH_SHARE))

export interface GrowthPathSetting {
  /** An exact number set by NextChapter support for a contract; null: the default from the member count. */
  threshold: number | null
  /** When the organization first reached its threshold (ISO); set once, so the page keeps saying "unlocking" until Complete is on. */
  reachedAt: string | null
}

/** enabledFeatures.growthPath, read leniently. */
export function readGrowthPath(enabledFeatures: unknown): GrowthPathSetting {
  const g = (enabledFeatures as { growthPath?: { threshold?: unknown; reachedAt?: unknown } } | null)?.growthPath
  const t = g?.threshold
  return {
    threshold: typeof t === 'number' && Number.isInteger(t) && t > 0 ? t : null,
    reachedAt: typeof g?.reachedAt === 'string' ? g.reachedAt : null,
  }
}

export const growthThreshold = (members: number, setting: GrowthPathSetting) => setting.threshold ?? defaultGrowthThreshold(members)

export interface GrowthPathView {
  active: number
  threshold: number
  /** Reached (now, or recorded earlier) and Complete is not on yet. */
  unlocking: boolean
  /** A sample (the demo), never real counts. */
  sample: boolean
}

/** The demo organization's sample: 37 of 50. */
export const DEMO_GROWTH_PATH: GrowthPathView = { active: 37, threshold: 50, unlocking: false, sample: true }

export const growthPathHeadline = (v: Pick<GrowthPathView, 'active' | 'threshold'>) =>
  `${Math.min(v.active, v.threshold).toLocaleString('en-US')} of ${v.threshold.toLocaleString('en-US')} member employers active · Complete unlocks at ${v.threshold.toLocaleString('en-US')}`

export const GROWTH_ACTIVE_LINE =
  'Active means a member employer, in the last 90 days, posted a job here, claimed or edited its company profile, made the relocation pledge, or opened a Dossier. Jobs we read from its career site don’t count.'

export const GROWTH_UNLOCKING_LINE = 'Complete is unlocking. We’ll switch it on within a day.'

/** The admin to-do's dedupe key (CrmTask.sourceRef): one per organization, ever. */
export const growthTaskRef = (orgId: string) => `growth-path:${orgId}`

/** The PostHog events. */
export const GROWTH_VIEWED_EVENT = 'growth_path_viewed'
export const GROWTH_REACHED_EVENT = 'growth_path_threshold_reached'
