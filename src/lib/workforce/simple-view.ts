// Settings › Features › Simple view (owner brief, 2026-12-24: One Louisville is one staff member and a part-time intern). On, the
// navigation hides the pages an organization has nothing of its own on yet: no records it made there and no feature switched on
// for them. Home, Talent, Jobs, Reports and Settings are never hidden. Only the navigation changes: a hidden page's address still
// opens it (the page route never reads this), and switching Simple view off brings every page back. Stored as
// Institution.enabledFeatures.portalFeatures.simpleView. Pure: the counts come from simple-view-data.ts.

import type { PortalFeature } from './portal-features'

/** Sections Simple view never hides, whatever is in them. */
export const SIMPLE_VIEW_PROTECTED = ['orghome', 'talent', 'jobs', 'reports', 'settings'] as const

/** What the organization has of its own: one indexed count each (simple-view-data.ts), plus its settings. */
export interface SimpleViewSignals {
  memberCompanies: number
  partners: number
  referrals: number
  layoffResponses: number
  introductions: number
  /** It chose markets to recruit from or compare with (trackedMarketCodes). */
  trackedMarkets: number
}

export const NO_SIGNALS: SimpleViewSignals = { memberCompanies: 0, partners: 0, referrals: 0, layoffResponses: 0, introductions: 0, trackedMarkets: 0 }

type Rule = { why: string; keep: (s: SimpleViewSignals, f: Partial<Record<PortalFeature, boolean>>) => boolean }

const members: Rule = { why: 'no member companies yet', keep: (s) => s.memberCompanies > 0 }
const partners: Rule = { why: 'no partners yet', keep: (s) => s.partners > 0 || s.referrals > 0 }
const general = (what: string): Rule => ({ why: `${what} only, nothing of yours on it`, keep: () => false })
const markets: Rule = { why: 'no markets chosen yet', keep: (s) => s.trackedMarkets > 0 }

// Every optional page of the sections Simple view may hide. A page not listed stays.
const RULES: Record<string, Record<string, Rule>> = {
  employers: {
    members, plans: members, value: members,
    hiring: general('General hiring data'),
    layoffs: { why: 'no layoff responses yet', keep: (s, f) => s.layoffResponses > 0 || !!f.rapidResponse },
    introductions: { why: 'no introductions yet', keep: (s) => s.introductions > 0 },
  },
  partners: {
    universities: partners, views: partners, workforce: partners, other: partners, related: partners, connections: partners, referrals: partners, groups: partners,
    suggested: general('Organizations we found near you'),
  },
  market: {
    hiring: general('General hiring data'), local: general('General labor market data'), ai: general('General AI data'),
    peers: markets, elsewhere: markets,
  },
  region: {
    incentives: { why: 'used for business attraction, which is off', keep: (_s, f) => !!f.businessAttraction },
  },
}

export function simpleViewOn(enabledFeatures: unknown): boolean {
  return (enabledFeatures as { portalFeatures?: { simpleView?: unknown } } | null | undefined)?.portalFeatures?.simpleView === true
}

/** enabledFeatures with Simple view set; every other setting is kept as it was. */
export function withSimpleView(enabledFeatures: unknown, on: boolean): Record<string, unknown> {
  const base = (enabledFeatures && typeof enabledFeatures === 'object' ? enabledFeatures : {}) as Record<string, unknown>
  return { ...base, portalFeatures: { ...((base.portalFeatures as Record<string, unknown> | undefined) ?? {}), simpleView: on } }
}

/** Why Simple view hides this page from the navigation, or null when it shows. Protected sections always show. */
export function simpleViewHides(section: string, tab: string, s: SimpleViewSignals, features: Partial<Record<PortalFeature, boolean>> = {}): string | null {
  if ((SIMPLE_VIEW_PROTECTED as readonly string[]).includes(section)) return null
  const rule = RULES[section]?.[tab]
  return rule && !rule.keep(s, features) ? rule.why : null
}

/** A section's tabs as the navigation shows them: all of them when Simple view is off. */
export function navTabs<T extends { key: string }>(section: string, tabs: T[], view: { on: boolean; signals: SimpleViewSignals; features?: Partial<Record<PortalFeature, boolean>> }): T[] {
  return view.on ? tabs.filter((t) => !simpleViewHides(section, t.key, view.signals, view.features)) : tabs
}
