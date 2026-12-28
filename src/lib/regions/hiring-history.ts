// Regional hiring history, pure: how one month's open and new jobs fold into the compact rows of "RegionHiringMonth"
// (prisma/manual/2026-12-21_region_hiring_month.sql), and how those rows read back as trend lines. No database here
// (hiring-history-server.ts reads and writes); src/test/region-hiring-history.test.ts covers the rules.
//
// White-collar is the jobs report's frame (CLAUDE.md "Jobs report scope"): Census major occupation groups 1 and 2, which are SOC major
// groups 11-13 (management, business and financial) and 15-29 (professional and related), every level, entry-level included. A job
// with no occupation code yet is not guessed into either frame: it is counted as "not placed" and left out of the white-collar figures.
// The all-occupations count is kept as a secondary, labeled frame and never blended into the headline.

/** SOC major groups in the white-collar frame, with the label the Talent Hub shows. */
export const ROLE_FAMILIES: Record<string, string> = {
  '11': 'Management',
  '13': 'Business and financial',
  '15': 'Computer and math',
  '17': 'Architecture and engineering',
  '19': 'Life, physical and social science',
  '21': 'Community and social service',
  '23': 'Legal',
  '25': 'Education and library',
  '27': 'Arts, design and media',
  '29': 'Healthcare practitioners',
}

/** The SOC major group of a white-collar job, or null (not white-collar, or no code). */
export function whiteCollarFamily(socCode: string | null | undefined): string | null {
  const major = socCode?.trim().slice(0, 2)
  return major && ROLE_FAMILIES[major] ? major : null
}

/** One job as the snapshot reads it: narrow, no posting text. */
export interface HiringJob {
  company: string
  county: string
  soc: string | null
  /** Annual pay, the midpoint of the stated range, or null when none is stated or it does not read as pay. */
  pay: number | null
}

/** A stated range as annual pay: hourly x 2080, weekly x 52, monthly x 12. Null outside $15k-$1M (a typo or a non-pay figure). */
export function annualPay(min: number | null, max: number | null, period: string | null): number | null {
  const lo = min && min > 0 ? min : null
  const hi = max && max > 0 ? max : null
  if (!lo && !hi) return null
  const mid = lo && hi ? (lo + hi) / 2 : (lo ?? hi)!
  const p = (period ?? '').toLowerCase()
  const mult = p === 'hour' || p === 'hourly' ? 2080 : p === 'week' || p === 'weekly' ? 52 : p === 'month' || p === 'monthly' ? 12 : 1
  const year = Math.round(mid * mult)
  return year >= 15_000 && year <= 1_000_000 ? year : null
}

export function median(values: number[]): number | null {
  if (!values.length) return null
  const s = [...values].sort((a, b) => a - b)
  const m = s.length >> 1
  return Math.round(s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2)
}

/** Employer key: case and punctuation folded, so "Humana Inc." and "HUMANA" are one employer. */
export const employerKey = (name: string) =>
  name.toLowerCase().replace(/[.,]/g, '').replace(/\b(inc|llc|corp|corporation|co|company|ltd)\b/g, '').replace(/\s+/g, ' ').trim()

export type HiringDim = 'region' | 'family' | 'county' | 'employer'

export interface HiringRow {
  dim: HiringDim
  key: string
  label: string
  openJobs: number
  newJobs: number
  medianPay: number | null
  payJobs: number
}

/** Employers kept by name each month; the rest fold into one "other" row. */
export const TOP_EMPLOYERS = 40

interface Acc { label: string; open: number; fresh: number; pay: number[] }

/**
 * One month's rows from the region's open jobs (as of today) and the jobs first posted this month (open or since closed). Pay is
 * the median of the open jobs that state it.
 */
export function buildHiringRows(open: HiringJob[], fresh: HiringJob[], countyName: (fips: string) => string): HiringRow[] {
  const groups: Record<'family' | 'county' | 'employer', Map<string, Acc>> = { family: new Map(), county: new Map(), employer: new Map() }
  const region: Acc = { label: 'White-collar jobs', open: 0, fresh: 0, pay: [] }
  const all = { open: 0, fresh: 0 }
  const notPlaced = { open: 0, fresh: 0 }
  const acc = (dim: 'family' | 'county' | 'employer', key: string, label: string) => {
    let a = groups[dim].get(key)
    if (!a) groups[dim].set(key, (a = { label, open: 0, fresh: 0, pay: [] }))
    return a
  }
  const add = (j: HiringJob, which: 'open' | 'fresh') => {
    all[which]++
    if (!j.soc) return void notPlaced[which]++
    const fam = whiteCollarFamily(j.soc)
    if (!fam) return
    const targets = [region, acc('family', fam, ROLE_FAMILIES[fam]), acc('county', j.county, countyName(j.county) || j.county), acc('employer', employerKey(j.company) || 'unknown', j.company)]
    for (const t of targets) {
      t[which]++
      if (which === 'open' && j.pay) t.pay.push(j.pay)
    }
  }
  for (const j of open) add(j, 'open')
  for (const j of fresh) add(j, 'fresh')

  const row = (dim: HiringDim, key: string, a: Acc): HiringRow => ({ dim, key, label: a.label, openJobs: a.open, newJobs: a.fresh, medianPay: median(a.pay), payJobs: a.pay.length })
  const out: HiringRow[] = [
    row('region', 'white-collar', region),
    { dim: 'region', key: 'all-occupations', label: 'All occupations (secondary frame)', openJobs: all.open, newJobs: all.fresh, medianPay: null, payJobs: 0 },
    { dim: 'region', key: 'not-placed', label: 'Not yet placed in an occupation', openJobs: notPlaced.open, newJobs: notPlaced.fresh, medianPay: null, payJobs: 0 },
  ]
  for (const [k, a] of groups.family) out.push(row('family', k, a))
  for (const [k, a] of groups.county) out.push(row('county', k, a))
  const employers = [...groups.employer.entries()].sort((x, y) => y[1].open - x[1].open || y[1].fresh - x[1].fresh || x[0].localeCompare(y[0]))
  const other: Acc = { label: 'All other employers', open: 0, fresh: 0, pay: [] }
  employers.forEach(([k, a], i) => {
    if (i < TOP_EMPLOYERS) return void out.push(row('employer', k, a))
    other.open += a.open
    other.fresh += a.fresh
    other.pay.push(...a.pay)
  })
  if (other.open || other.fresh) out.push(row('employer', 'other', other))
  return out
}

/** The first day of a date's month, UTC, as YYYY-MM-01. */
export const monthOf = (d: Date) => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-01`

/** A stored row as read back, with its month. */
export interface StoredHiringRow extends HiringRow {
  month: string
}

export interface HiringSeries {
  key: string
  label: string
  /** One point per month in `months` order; null where the series has no row that month. */
  open: (number | null)[]
  fresh: (number | null)[]
  latestOpen: number
  latestPay: number | null
}

export interface HiringHistory {
  months: string[]
  region: HiringSeries | null
  allOccupations: HiringSeries | null
  notPlaced: HiringSeries | null
  families: HiringSeries[]
  employers: HiringSeries[]
  counties: HiringSeries[]
}

/** Stored rows as trend series, months oldest first; each dimension's series sorted by the latest month's open jobs. */
export function readHistory(rows: StoredHiringRow[]): HiringHistory {
  const months = [...new Set(rows.map((r) => r.month))].sort()
  const latest = months[months.length - 1]
  const series = (dim: HiringDim, key?: string): HiringSeries[] => {
    const byKey = new Map<string, StoredHiringRow[]>()
    for (const r of rows) if (r.dim === dim && (!key || r.key === key)) byKey.set(r.key, [...(byKey.get(r.key) ?? []), r])
    return [...byKey.entries()]
      .map(([k, rs]) => {
        const at = new Map(rs.map((r) => [r.month, r]))
        const last = at.get(latest)
        const label = (last ?? rs[rs.length - 1]).label
        return { key: k, label, open: months.map((m) => at.get(m)?.openJobs ?? null), fresh: months.map((m) => at.get(m)?.newJobs ?? null), latestOpen: last?.openJobs ?? 0, latestPay: last?.medianPay ?? null }
      })
      .sort((a, b) => b.latestOpen - a.latestOpen || a.label.localeCompare(b.label))
  }
  return {
    months,
    region: series('region', 'white-collar')[0] ?? null,
    allOccupations: series('region', 'all-occupations')[0] ?? null,
    notPlaced: series('region', 'not-placed')[0] ?? null,
    families: series('family'),
    employers: series('employer').filter((s) => s.key !== 'other'),
    counties: series('county'),
  }
}

/** "Dec 2026" */
export const monthLabel = (m: string) => new Date(`${m}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' })
