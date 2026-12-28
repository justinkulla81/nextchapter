// Nightly market aggregates behind pivot paths (PivotMarketStat).
//
// Reads the live board's narrow copy (BoardLightRow), plus jobs archived in the
// last 180 days (they still count as postings for the trend windows): last night's
// rows carried forward on the jobs changed since (pivot-rows.ts), the whole board
// once a week. Counts per pivot role x geography x level band:
// open now, open and low-competition, new postings in the last 30/90 days and
// the windows before, and the median posted pay. Then replaces the table in one
// transaction. Members' pages read a handful of these rows — never the board.
//
// The aggregation itself (aggregateMarketRows) is pure and unit-tested.

import { inferLevelFromTitle } from '@/lib/jobs/infer-job-function'
import { scoreCompetition } from '@/lib/jobs/competition'
import { annualizePay, statesFromLocation } from '@/lib/pay/market-pay'
import { classifyLocation } from '@/lib/jobs/us-location'
import { metroPlace } from '@/lib/jobs/metro-region'
import { normalizeOrgName } from '@/lib/text/org-name-match'
import { ROLES, titleVariants } from './pivot-map'
import type { Band, MarketStatRow } from './scoring'

export interface MarketInputRow {
  id: string
  title: string
  companyName: string | null
  location: string | null
  level: string | null
  sourceCategory: string | null
  sourceCount: number | null
  /** A Date, or epoch ms (the nightly pass holds ~2M rows and keeps them as numbers, pivot-rows.ts). */
  postedAt: Date | number | null
  createdAt: Date | number
  salaryMin: number | null
  salaryMax: number | null
  /** Null = still live on the board. */
  archivedAt: Date | number | null
  /** For a generic title ("Director"), the role read from the description (rebuild-market-stats). */
  roleHint?: string | null
}

const DAY = 86_400_000
const ms = (d: Date | number): number => (typeof d === 'number' ? d : d.getTime())
const asDate = (d: Date | number | null): Date | null => (d === null || d instanceof Date ? d : new Date(d))

/** The board's level rung (job-seniority) to a pivot band; unknown rungs read the title. */
export function bandForRow(level: string | null, title: string): Band {
  switch (level) {
    // Early-career postings (career-stage.ts) are individual roles too.
    case 'ENTRY_IC':
    case 'EARLY_IC':
    case 'MID_IC':
    case 'SENIOR_IC':
    case 'PRINCIPAL':
      return 'IC'
    case 'MANAGER':
    case 'SR_MANAGER':
      return 'MANAGER'
    case 'DIRECTOR':
    case 'HEAD':
    case 'SCHOOL_LEADER':
      return 'DIRECTOR'
    case 'VP':
    case 'EVP_SVP':
    case 'C_SUITE':
    case 'PARTNER':
    case 'CHIEF_OF_STAFF':
    case 'BOARD':
      return 'EXEC'
  }
  const inferred = inferLevelFromTitle(title)
  if (inferred === 'Manager') return 'MANAGER'
  if (inferred === 'Director') return 'DIRECTOR'
  if (inferred === 'VP' || inferred === 'C-Suite') return 'EXEC'
  return 'IC'
}

const ROLE_LIST = [...ROLES.values()]

/** Pivot roles whose title patterns match this title. */
export function rolesForTitle(title: string): string[] {
  const out = new Set<string>()
  // The title as written first; "Director, Finance"-style titles also read the part after the comma.
  for (const t of titleVariants(title)) {
    for (const r of ROLE_LIST) if (r.titles.test(t)) out.add(r.key)
    if (out.size) break
  }
  return [...out]
}

interface Acc {
  openNow: number
  lowCompetitionOpen: number
  new30: number
  prior30: number
  new90: number
  prior90: number
  pays: number[]
}

function median(xs: number[]): number | null {
  if (xs.length === 0) return null
  const s = [...xs].sort((a, b) => a - b)
  const m = Math.floor(s.length / 2)
  return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2)
}

/** The cache tag for reads of PivotMarketStat that are held for hours; the nightly rebuild clears it. */
export const MARKET_STATS_TAG = 'pivot-market-stats'

/** A metro area's geography: 'M:' and its CBSA code ('M:16740' is Charlotte). Only the metros in metro-regions.json. */
export const metroGeo = (cbsa: string) => `M:${cbsa}`

/** Median pay is only stored with at least this many posted salaries in the cell. */
export const MIN_PAY_SAMPLE = 10

/**
 * Pure aggregation. Every row counts toward geography 'US' (when it is a US or
 * unknown-location job), 'REMOTE' when remote, and each state its location
 * names, and the metro area its town is in (metroGeo, for the relocation planner); and toward role '*' (all jobs)
 * plus every pivot role its title matches.
 */
/** Remembers fn's answer per key for one run: the board's ~2M rows hold ~690k distinct titles and ~130k distinct locations. */
export function memo<T>(fn: (key: string) => T): (key: string) => T {
  const seen = new Map<string, T>()
  return (key) => {
    let v = seen.get(key)
    if (v === undefined && !seen.has(key)) {
      v = fn(key)
      seen.set(key, v)
    }
    return v as T
  }
}

/** memo for a two-part key, without joining the parts into a new string on every call. */
export function memo2<T>(fn: (a: string, b: string) => T): (a: string, b: string) => T {
  const byA = new Map<string, (b: string) => T>()
  return (a, b) => {
    let m = byA.get(a)
    if (!m) byA.set(a, (m = memo((x: string) => fn(a, x))))
    return m(b)
  }
}

export function aggregateMarketRows(rows: MarketInputRow[], now: Date, titleRoles: (title: string) => string[] = memo(rolesForTitle)): MarketStatRow[] {
  const t = now.getTime()
  // Each distinct title, location and employer is read once (the regexes behind them were most of the nightly run, 2026-12-20).
  const orgKey = memo(normalizeOrgName)
  const placeOf = memo((location: string) => {
    if (classifyLocation(location) === 'non_us') return null
    const { states, isRemote } = statesFromLocation(location)
    const metro = metroPlace(location)
    return ['US', ...(isRemote ? ['REMOTE'] : []), ...states, ...(metro ? [metroGeo(metro.cbsa)] : [])]
  })
  // Keyed level, then title (memo2): a joined "level|title" key was a new string for every row, ~2M a run.
  const bandOf = memo2((level: string, title: string) => bandForRow(level || null, title))
  // Live jobs per employer, the size proxy competition.ts uses.
  const companyLive = new Map<string, number>()
  for (const r of rows) {
    if (r.archivedAt !== null || !r.companyName) continue
    const k = orgKey(r.companyName)
    companyLive.set(k, (companyLive.get(k) ?? 0) + 1)
  }

  // role → geo → band. A joined "role|geo|band" key per row, role and place was ~14M short-lived strings a run on the ~2M-row board,
  // and with the rows held that garbage took the nightly run to the 4 GB function limit (2026-12-21).
  const acc = new Map<string, Map<string, Map<string, Acc>>>()
  const bump = (role: string, geo: string, band: string): Acc => {
    let byGeo = acc.get(role)
    if (!byGeo) acc.set(role, (byGeo = new Map()))
    let byBand = byGeo.get(geo)
    if (!byBand) byGeo.set(geo, (byBand = new Map()))
    let a = byBand.get(band)
    if (!a) {
      a = { openNow: 0, lowCompetitionOpen: 0, new30: 0, prior30: 0, new90: 0, prior90: 0, pays: [] }
      byBand.set(band, a)
    }
    return a
  }

  for (const r of rows) {
    const geos = placeOf(r.location ?? '')
    if (!geos) continue
    const band = bandOf(r.level ?? '', r.title)
    const byTitle = titleRoles(r.title)
    const roles = ['*', ...(byTitle.length ? byTitle : r.roleHint ? [r.roleHint] : [])]
    const live = r.archivedAt === null
    const age = (t - ms(r.postedAt ?? r.createdAt)) / DAY
    const low =
      live &&
      scoreCompetition(
        { sourceCategory: r.sourceCategory, location: r.location, postedAt: asDate(r.postedAt), createdAt: asDate(r.createdAt)!, sourceCount: r.sourceCount },
        r.companyName ? (companyLive.get(orgKey(r.companyName)) ?? 0) : 0,
        now
      ).level === 'low'
    const pay = live ? annualizePay(r.salaryMin, r.salaryMax, null) : null

    for (const role of roles) {
      for (const geo of geos) {
        const a = bump(role, geo, band)
        if (live) {
          a.openNow++
          if (low) a.lowCompetitionOpen++
          if (pay) a.pays.push(pay.mid)
        }
        if (age >= 0 && age < 30) a.new30++
        else if (age >= 30 && age < 60) a.prior30++
        if (age >= 0 && age < 90) a.new90++
        else if (age >= 90 && age < 180) a.prior90++
      }
    }
  }

  const out: MarketStatRow[] = []
  for (const [roleKey, byGeo] of acc) {
    for (const [geo, byBand] of byGeo) {
      for (const [band, a] of byBand) {
        const payP50 = a.pays.length >= MIN_PAY_SAMPLE ? median(a.pays) : null
        out.push({
          roleKey,
          geo,
          band,
          openNow: a.openNow,
          lowCompetitionOpen: a.lowCompetitionOpen,
          new30: a.new30,
          prior30: a.prior30,
          new90: a.new90,
          prior90: a.prior90,
          payP50,
          paySample: a.pays.length,
        })
      }
    }
  }
  return out
}
