import 'server-only'
import { readLocal } from '@/lib/workforce/local'
import { currentMetro } from '@/lib/workforce/metro-compare-data'
import { metroCity, metroSlug } from './compare-cities'
import type { HomePlace } from '@/lib/campaigns/campaign-links'

/** An organization's own metro, from its anchor city (Institution.enabledFeatures.local). Null when it has none we can place. Bundled data only. */
export async function homeMetro(enabledFeatures: unknown): Promise<HomePlace | null> {
  const local = readLocal(enabledFeatures)
  if (!local) return null
  const m = await currentMetro(local.anchorCity, local.anchorState).catch(() => null)
  if (!m) return null
  const { city, state } = metroCity(m.name)
  return { cbsa: m.cbsa, city, state, slug: metroSlug(m.name) }
}
