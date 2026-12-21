// Weekly unemployment insurance initial claims by state, from the U.S. Department of Labor's ETA 539 report
// (https://oui.doleta.gov/unemploy/claims.asp; the whole series as one keyless CSV at https://oui.doleta.gov/unemploy/csv/ar539.csv).
// Pure: the parser and the "last 4 weeks against a year ago" figure. The fetch and the stored row are in ./ui-claims-data.ts.

export const CLAIMS_SOURCE = 'U.S. Department of Labor, ETA 539 weekly claims (state UI initial claims, not seasonally adjusted)'
export const CLAIMS_SOURCE_URL = 'https://oui.doleta.gov/unemploy/claims.asp'
export const CLAIMS_CSV_URL = 'https://oui.doleta.gov/unemploy/csv/ar539.csv'

/** One week of a state's initial claims: the week-ending date (Saturday) and the count. */
export interface ClaimsWeek { week: string; ic: number }

export interface ClaimsFigure {
  builtAt: string
  /** The newest week in the file. */
  latestWeek: string | null
  /** Each state's weeks, oldest first, the last ~60 weeks only. */
  states: Record<string, ClaimsWeek[]>
}

const DAY = 86_400_000
const KEEP_DAYS = 420

/**
 * Parses the ar539 CSV: a header row `"st","rptdate","c1",...` then one row per state and week. `rptdate` is the week ending
 * and `c3` the state UI initial claims (the ETA 539 layout). Keeps each state's last ~60 weeks. Rows that do not parse are skipped.
 */
export function parseAr539(csv: string, keepDays = KEEP_DAYS): Omit<ClaimsFigure, 'builtAt'> {
  const lines = csv.split(/\r?\n/)
  const header = (lines[0] ?? '').split(',').map((h) => h.replace(/"/g, '').trim())
  const iSt = header.indexOf('st')
  const iWeek = header.indexOf('rptdate')
  const iIc = header.indexOf('c3')
  if (iSt < 0 || iWeek < 0 || iIc < 0) return { latestWeek: null, states: {} }
  const rows: { st: string; week: string; ic: number }[] = []
  let latest = ''
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i]
    if (!line) continue
    const cols = line.split(',')
    const st = cols[iSt]?.replace(/"/g, '').trim()
    const week = cols[iWeek]?.replace(/"/g, '').trim()
    const ic = Number(cols[iIc]?.replace(/"/g, '').trim())
    if (!st || !/^[A-Z]{2}$/.test(st) || !week || !/^\d{4}-\d{2}-\d{2}$/.test(week) || !Number.isFinite(ic) || ic < 0) continue
    rows.push({ st, week, ic })
    if (week > latest) latest = week
  }
  if (!latest) return { latestWeek: null, states: {} }
  const cutoff = new Date(Date.parse(latest) - keepDays * DAY).toISOString().slice(0, 10)
  const states: Record<string, ClaimsWeek[]> = {}
  for (const r of rows) {
    if (r.week < cutoff) continue
    ;(states[r.st] ??= []).push({ week: r.week, ic: r.ic })
  }
  for (const list of Object.values(states)) list.sort((a, b) => a.week.localeCompare(b.week))
  return { latestWeek: latest, states }
}

export interface ClaimsSummary {
  state: string
  /** The newest week counted. */
  weekEnding: string
  /** Initial claims in the newest four weeks, and in the same four weeks a year earlier (null when the year-ago weeks are missing). */
  last4: number
  yearAgo4: number | null
  /** Change against a year ago, as a fraction (0.18 = up 18%); null without a year-ago figure. */
  change: number | null
}

/**
 * The newest four weeks of initial claims against the same four weeks a year earlier (each week matched to the week 52 weeks
 * before it, within three days). Null when the state has fewer than four weeks.
 */
export function claimsSummary(state: string, weeks: ClaimsWeek[] | undefined): ClaimsSummary | null {
  if (!weeks || weeks.length < 4) return null
  const recent = weeks.slice(-4)
  const byDay = new Map(weeks.map((w) => [Math.round(Date.parse(w.week) / DAY), w.ic]))
  let yearAgo = 0
  let found = 0
  for (const w of recent) {
    const target = Math.round(Date.parse(w.week) / DAY) - 364
    for (const off of [0, -1, 1, -2, 2, -3, 3]) {
      const v = byDay.get(target + off)
      if (v != null) {
        yearAgo += v
        found++
        break
      }
    }
  }
  const last4 = recent.reduce((s, w) => s + w.ic, 0)
  const yearAgo4 = found === 4 ? yearAgo : null
  return {
    state,
    weekEnding: recent[recent.length - 1].week,
    last4,
    yearAgo4,
    change: yearAgo4 && yearAgo4 > 0 ? Math.round(((last4 - yearAgo4) / yearAgo4) * 1000) / 1000 : null,
  }
}

/** "up 18% from a year ago", "down 4% from a year ago", "about the same as a year ago". */
export function claimsChangeText(change: number | null): string {
  if (change == null) return 'no year-ago figure'
  const pct = Math.round(Math.abs(change) * 100)
  if (pct < 2) return 'about the same as a year ago'
  return `${change > 0 ? 'up' : 'down'} ${pct}% from a year ago`
}
