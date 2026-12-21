import type { BoardWageHistory, BoardWageSeries } from './board-wage-history'

/**
 * Private-sector jobs and average annual pay by NAICS sector, 2015 to 2025 (BLS QCEW annual averages), for any set of counties:
 * an organization's own area when it is not one workforce board's (One Louisville's region spans two boards and two states).
 * Built by scripts/workforce/build-county-wage-history.py; the file holds only the counties built so far (about 2 KB each), so a
 * county not in it is reported as missing, never counted as zero. Sums the way the board file does: employment = sum of the
 * counties reported; average pay = their total wages / their employment; `n` = how many counties each year's figure rests on.
 * Pure apart from the lazy file import; no database.
 */
interface CountyFile {
  years: number[]
  sectors: Record<string, string>
  counties: Record<string, { name: string; s: Record<string, { e: (number | null)[]; w: (number | null)[] }> }>
}

let cache: Promise<CountyFile> | null = null
function load(): Promise<CountyFile> {
  cache ??= import('./data/county-wage-history.json').then((m) => m.default as never)
  return cache
}

const STATE_NAMES: Record<string, string> = {
  AL: 'alabama', AK: 'alaska', AZ: 'arizona', AR: 'arkansas', CA: 'california', CO: 'colorado', CT: 'connecticut', DE: 'delaware',
  DC: 'districtofcolumbia', FL: 'florida', GA: 'georgia', HI: 'hawaii', ID: 'idaho', IL: 'illinois', IN: 'indiana', IA: 'iowa',
  KS: 'kansas', KY: 'kentucky', LA: 'louisiana', ME: 'maine', MD: 'maryland', MA: 'massachusetts', MI: 'michigan', MN: 'minnesota',
  MS: 'mississippi', MO: 'missouri', MT: 'montana', NE: 'nebraska', NV: 'nevada', NH: 'newhampshire', NJ: 'newjersey', NM: 'newmexico',
  NY: 'newyork', NC: 'northcarolina', ND: 'northdakota', OH: 'ohio', OK: 'oklahoma', OR: 'oregon', PA: 'pennsylvania', RI: 'rhodeisland',
  SC: 'southcarolina', SD: 'southdakota', TN: 'tennessee', TX: 'texas', UT: 'utah', VT: 'vermont', VA: 'virginia', WA: 'washington',
  WV: 'westvirginia', WI: 'wisconsin', WY: 'wyoming',
}

/** "Jefferson County" or "jefferson" → "jefferson"; the same rule the board build uses. */
export const normCounty = (s: string) => s.toLowerCase().replace(/\b(county|parish|borough|census area|municipality)\b/g, '').replace(/[^a-z]/g, '')

/** The file's key for "Jefferson County, Kentucky" → "kentucky|jefferson". */
function keyOfTitle(title: string): string | null {
  const i = title.lastIndexOf(',')
  if (i < 0) return null
  return `${title.slice(i + 1).replace(/[^a-z]/gi, '').toLowerCase()}|${normCounty(title.slice(0, i))}`
}

export interface AreaWageHistory extends BoardWageHistory {
  /** Counties asked for that the file does not hold yet, as "Name, ST". */
  missing: string[]
}

/** Sums the given counties' series. Pure, for tests. */
export function sumCounties(file: CountyFile, fipsList: string[]): Record<string, BoardWageSeries> {
  const series: Record<string, BoardWageSeries> = {}
  for (const sector of Object.keys(file.sectors)) {
    const e: (number | null)[] = [], p: (number | null)[] = [], n: number[] = []
    file.years.forEach((_, yi) => {
      let emp = 0, wages = 0, count = 0
      for (const f of fipsList) {
        const c = file.counties[f]?.s[sector]
        const ce = c?.e[yi], cw = c?.w[yi]
        if (ce && cw != null) { emp += ce; wages += cw; count++ }
      }
      e.push(count ? emp : null)
      p.push(count && emp ? Math.round(wages / emp) : null)
      n.push(count)
    })
    series[sector] = { e, p, n }
  }
  return series
}

/**
 * The history for an organization's area, given as state + county names (InstitutionProfile region areas, regionAreas()), or as
 * county FIPS codes (a RegionConfig). Null when none of the counties is in the file.
 */
export async function areaWageHistory(area: { state: string; counties: string[] }[] | { fips: string[] }): Promise<AreaWageHistory | null> {
  const file = await load()
  const byKey = new Map<string, string>()
  for (const [fips, c] of Object.entries(file.counties)) { const k = keyOfTitle(c.name); if (k) byKey.set(k, fips) }
  const found: string[] = []
  const missing: string[] = []
  if ('fips' in area) {
    for (const f of area.fips) (file.counties[f] ? found : missing).push(f)
  } else {
    for (const { state, counties } of area) {
      const st = STATE_NAMES[state.toUpperCase()]
      for (const name of counties) {
        const f = st ? byKey.get(`${st}|${normCounty(name)}`) : undefined
        if (f) found.push(f)
        else missing.push(`${name.replace(/\b\w/g, (ch) => ch.toUpperCase())}, ${state.toUpperCase()}`)
      }
    }
  }
  if (!found.length) return null
  const unique = [...new Set(found)]
  return { years: file.years, sectors: file.sectors, counties: unique.length, series: sumCounties(file, unique), missing }
}
