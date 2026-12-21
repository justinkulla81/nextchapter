import 'server-only'
import type { MetroStat } from '@/lib/rankings/metro-places'
import { getMetroStats, ownMetroFor } from './peer-compare-data'
import { DEFAULT_TRACKED_MARKETS, metroStates, readTrackedMarkets } from './org-markets-rules'

// An organization's region (its own metro) and the markets it tracks (Institution.enabledFeatures.trackedMarkets, a list of CBSA
// codes), as metro figures. Reads the stored 'metro-stats' figure only (one row, held an hour per instance).

export interface OrgMarkets {
  region: MetroStat | null
  tracked: MetroStat[]
}

export async function orgMarkets(inst: { profile: unknown; enabledFeatures: unknown; orgType?: string | null }): Promise<OrgMarkets> {
  const fig = await getMetroStats()
  if (!fig?.metros.length) return { region: null, tracked: [] }
  const byCbsa = new Map(fig.metros.map((m) => [m.cbsa, m]))
  const ef = (inst.enabledFeatures ?? {}) as { regionCbsa?: unknown }
  const region = (await ownMetroFor(inst, fig.metros).catch(() => null)) ?? (typeof ef.regionCbsa === 'string' ? byCbsa.get(ef.regionCbsa) ?? null : null)
  const codes = readTrackedMarkets(inst.enabledFeatures) ?? (inst.orgType === 'ECONOMIC_DEVELOPMENT' ? DEFAULT_TRACKED_MARKETS : [])
  const tracked = codes.filter((c) => c !== region?.cbsa).map((c) => byCbsa.get(c)).filter((m): m is MetroStat => !!m)
  return { region, tracked }
}

/** The states of the region and the tracked markets, region first, each once. */
export function marketStates(m: OrgMarkets): string[] {
  return [...new Set([...(m.region ? metroStates(m.region) : []), ...m.tracked.flatMap(metroStates)])]
}
