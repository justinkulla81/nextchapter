import 'server-only'
import { costsFor, shortName } from '@/lib/market/area-costs'
import { getMetroStats } from '@/lib/workforce/peer-compare-data'
import { shortMetroName } from '@/lib/workforce/org-markets-rules'
import type { PlaceFigures } from '@/components/newcomers/NewcomerWelcomeView'

/**
 * One metro's cost of living and pay after housing, for the newcomer welcome page and the Come home page: costs from the bundled
 * area-costs file, pay from the hour-long shared metro figures (no read of its own). Null when we have neither for the metro.
 */
export async function placeFiguresReader(): Promise<(cbsa: string | null) => PlaceFigures | null> {
  const stats = await getMetroStats()
  return (cbsa) => {
    if (!cbsa) return null
    const c = costsFor({ metroCode: cbsa })
    const s = stats?.metros.find((m) => m.cbsa === cbsa) ?? null
    if (!c || (!s && !c.rpp)) return null
    return { name: s ? shortMetroName(s.name) : shortName(c.name).split(/[-/,]/)[0].trim(), rpp: c.rpp ?? null, rent: c.rent ?? null, home: c.home ?? null, payMed: s?.payMed ?? null, payAdj: s?.payAdj ?? null }
  }
}
