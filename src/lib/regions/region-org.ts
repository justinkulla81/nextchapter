// Which region (src/lib/regions/regions.ts) an organization's board and hiring history belong to. Pure.
//
// The organization's own setting wins (enabledFeatures.regionBoard, a region slug, set by NextChapter support). Without one, the region
// whose counties hold the organization's home town (enabledFeatures.local, Reports › Kept in region): One Louisville's anchor,
// Louisville KY, is in Jefferson County, so its region is louisville-ky with no extra setting.

import { regionCountyOf } from './region-board'
import { REGIONS, regionBySlug, type RegionConfig } from './regions'

export function regionForOrg(enabledFeatures: unknown): RegionConfig | null {
  const f = (enabledFeatures && typeof enabledFeatures === 'object' ? enabledFeatures : {}) as Record<string, unknown>
  if (typeof f.regionBoard === 'string') return regionBySlug(f.regionBoard)
  const local = (f.local && typeof f.local === 'object' ? f.local : {}) as Record<string, unknown>
  const city = typeof local.anchorCity === 'string' ? local.anchorCity : null
  const state = typeof local.anchorState === 'string' ? local.anchorState : null
  if (!city || !state) return null
  return REGIONS.find((r) => regionCountyOf(r, state, city)) ?? null
}
