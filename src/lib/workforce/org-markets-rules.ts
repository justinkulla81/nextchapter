// Pure parts of an organization's tracked markets (see ./org-markets.ts).

/** Dallas, Nashville and Chicago: the markets an economic development organization tracks until it picks its own. */
export const DEFAULT_TRACKED_MARKETS = ['19100', '34980', '16980']

/** Institution.enabledFeatures.trackedMarkets as CBSA codes; null when it is not set (or not a list), so the caller picks a default. */
export function readTrackedMarkets(enabledFeatures: unknown): string[] | null {
  const v = (enabledFeatures as { trackedMarkets?: unknown } | null)?.trackedMarkets
  if (!Array.isArray(v)) return null
  // Accept plain codes or { cbsa } objects, whichever the market picker stores.
  const codes = v.map((x) => (typeof x === 'string' ? x : x && typeof x === 'object' && typeof (x as { cbsa?: unknown }).cbsa === 'string' ? (x as { cbsa: string }).cbsa : null))
  return [...new Set(codes.filter((c): c is string => !!c && /^\d{5}$/.test(c)))]
}

/**
 * The markets an organization tracks, as every screen should read them: the stored list when there is one (an empty stored
 * list means she chose none), else Dallas, Nashville and Chicago for an economic development organization, else none. The
 * reports, the feed, Admin and the weekly email all read this one rule, so they never disagree about her markets.
 */
export function trackedMarketCodes(enabledFeatures: unknown, orgType: string | null | undefined): string[] {
  return readTrackedMarkets(enabledFeatures) ?? (orgType === 'ECONOMIC_DEVELOPMENT' ? DEFAULT_TRACKED_MARKETS : [])
}

/** A metro's states from its figure ("KY-IN" → ["KY", "IN"]). */
export function metroStates(m: { states: string; st: string }): string[] {
  const list = (m.states || m.st || '').split('-').map((s) => s.trim()).filter((s) => /^[A-Z]{2}$/.test(s))
  return list.length ? list : m.st ? [m.st] : []
}

/** "Louisville/Jefferson County" → "Louisville", "Dallas-Fort Worth-Arlington" → "Dallas". */
export const shortMetroName = (name: string) => name.split(/[-–]/)[0].replace(/\/.*$/, '').trim()
