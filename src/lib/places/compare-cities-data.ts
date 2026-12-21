import 'server-only'
import { prisma } from '@/lib/prisma'
import { memoTtl } from '@/lib/db/heavy'
import { costsFor } from '@/lib/market/area-costs'
import { loadMetros } from '@/lib/workforce/metro-compare-data'
import { metroUnemployment, type LaborRow, type Metro } from '@/lib/workforce/metro-compare'
import { loadMetroStats } from '@/lib/rankings/place-lists-data'
import { readBoardFigure } from '@/lib/jobs/stored-board-figures'
import { COMPARE_PAIRS, metroCity, metroSlug, parsePair, type CityFacts } from './compare-cities'

// The figures behind the "<A> vs <B>" pages. Bundled files (the metro list with BEA price parities, Census rent and home value),
// the monthly 'metro-stats' BoardFigure row the place rankings already hold (6 hours per instance), and the BLS county rows for the
// two metros' counties (~30 narrow rows). The pages are cached at the CDN for six hours (next.config.ts), so a page is rendered a
// few times a day: 11 pages × 4 × ~30 rows × 60 B for the county rows, under 0.001 GB a day; the stats row is shared with the rankings.

/** Metro by URL slug ("dallas-tx"). The first metro wins when two share a slug (none of the published pairs do). */
const slugIndex = memoTtl(24 * 3600_000, () => 'all', async () => {
  const by = new Map<string, Metro>()
  for (const m of await loadMetros()) {
    const s = metroSlug(m.name)
    if (!by.has(s)) by.set(s, m)
  }
  return by
})

export async function metroBySlug(slug: string): Promise<Metro | null> {
  return (await slugIndex()).get(slug) ?? null
}

export async function metroByCbsa(cbsa: string): Promise<Metro | null> {
  return (await loadMetros()).find((m) => m.cbsa === cbsa) ?? null
}

async function labor(counties: string[]): Promise<Map<string, LaborRow>> {
  const rows = await prisma.countyLabor
    .findMany({ where: { fips: { in: counties } }, select: { fips: true, laborForce: true, unemployed: true, rateYearAgo: true, period: true } })
    .catch(() => [])
  return new Map(rows.filter((r) => r.period !== 'none').map((r) => [r.fips, r]))
}

export async function cityFacts(metro: Metro): Promise<CityFacts> {
  const [stats, rows] = await Promise.all([loadMetroStats(), labor(metro.counties)])
  const s = stats?.metros.find((m) => m.cbsa === metro.cbsa) ?? null
  const costs = costsFor({ metroCode: metro.cbsa })
  const local = costs && costs.name !== 'United States' ? costs : null
  const { city, state } = metroCity(metro.name)
  const u = metroUnemployment(metro.counties, rows)
  return {
    cbsa: metro.cbsa,
    city,
    state,
    metroName: metro.name.replace(/ (Metro|Micro) Area$/, ''),
    rpp: metro.rpp.all ?? local?.rpp ?? null,
    home: local?.home ?? null,
    rent: local?.rent ?? null,
    payMed: s?.payMed ?? null,
    // payAfterLiving(payMed, costs) as the rankings computed it (metro-places.ts), so this page and the pay-after-cost list agree.
    payAfter: s?.payAdj ?? null,
    openingsPer1k: s?.openingsPer1k ?? null,
    layoffsPer1k: s?.layoffsPer1k ?? null,
    longCommute: s?.longCommute ?? null,
    unemployment: u ? { rate: u.rate, period: u.period } : null,
  }
}

/** Both sides of a pair address, or null when either slug is not a metro. */
export async function resolvePair(pair: string): Promise<{ a: Metro; b: Metro } | null> {
  const p = parsePair(pair)
  if (!p) return null
  const [a, b] = await Promise.all([metroBySlug(p[0]), metroBySlug(p[1])])
  return a && b && a.cbsa !== b.cbsa ? { a, b } : null
}

/**
 * The published pairs as page addresses and names, for the index, the sitemap and the campaign builder: COMPARE_PAIRS, then each
 * region partner's region against every market it recruits from ('partner-benefits' figure, src/lib/regions/partner-benefits.ts;
 * a pair once published stays published). The figure is a primary-key read held five minutes; a failed read leaves the fixed pairs.
 */
export async function publishedPairs(): Promise<{ slug: string; a: Metro; b: Metro }[]> {
  const [metros, fig] = await Promise.all([loadMetros(), readBoardFigure<{ pairs?: [string, string][] }>('partner-benefits').catch(() => null)])
  const seen = new Set<string>()
  const all = [...COMPARE_PAIRS, ...(fig?.pairs ?? [])].filter(([a, b]) => {
    const k = `${a}|${b}`
    if (seen.has(k)) return false
    seen.add(k)
    return true
  })
  return all.flatMap(([ac, bc]) => {
    const a = metros.find((m) => m.cbsa === ac)
    const b = metros.find((m) => m.cbsa === bc)
    return a && b ? [{ slug: `${metroSlug(a.name)}-vs-${metroSlug(b.name)}`, a, b }] : []
  })
}

export const metrosStatsBuiltAt = async () => (await loadMetroStats())?.builtAt ?? null
