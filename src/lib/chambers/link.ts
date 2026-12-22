/**
 * Pure rules for tying a chamber to the economic development orgs and CRM organization it belongs with (refresh.ts uses them;
 * the tests check them on the Louisville case, 2026-12-22).
 */

/** Hosts that are not a chamber's own site (a social page, a site builder, chamber software, a city's site): never used to match. */
export const SHARED_HOST = /(^|\.)(facebook|linkedin|instagram|twitter|x|google|wix|wixsite|weebly|godaddy|yahoo|gmail|squarespace|wordpress|blogspot|business\.site|growthzoneapp|chambermaster|memberclicks|wildapricot)\.|\.gov$|(^|\.)(ci|co|city|town)\.[a-z.-]+\.us$/

export const domainOf = (url: string | null | undefined): string | null => {
  if (!url) return null
  try {
    return new URL(/^https?:/i.test(url) ? url : `https://${url}`).hostname.toLowerCase().replace(/^(www\d?|home|web)\./, '')
  } catch { return null }
}

/** The chamber's own domain, or null for a shared host. */
export const ownDomain = (url: string | null | undefined): string | null => {
  const d = domainOf(url)
  return d && !SHARED_HOST.test(d) ? d : null
}

/**
 * The economic development orgs in a chamber's area, best partner first: the one serving the chamber's own county, then one in its
 * own state, then one across a state line (Louisville's partner is One Louisville, not One Southern Indiana), then by name.
 */
export function orderPartners(
  ids: string[],
  chamber: { fips: string | null; state: string },
  edo: (id: string) => { state: string; name: string; counties: Set<string> } | undefined,
): string[] {
  const rank = (id: string) => { const e = edo(id); return chamber.fips && e?.counties.has(chamber.fips) ? 0 : e?.state === chamber.state ? 1 : 2 }
  return [...new Set(ids)].sort((a, b) => rank(a) - rank(b) || (edo(a)?.name ?? '').localeCompare(edo(b)?.name ?? ''))
}
