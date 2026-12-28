// The One Louisville three-market demo (https://launchyournextchapter.com/demo/louisville-talent): Louisville set against three
// metros people could be recruited from. Pure and client-safe: the shapes the snapshot carries, the comparison rows, and the
// layoff-to-opening match. The database reads are in ./louisville-talent-data.ts.

import { payAfterLiving } from '@/lib/rankings/living-cost'
import { COUNTY_SECTORS, type CountyContextData } from '@/lib/workforce/county-context'
import { KNOWLEDGE_SECTORS } from '@/lib/workforce/sector'
import edu from '@/lib/rankings/data/occupation-education.json'

import { STATE_FIPS } from '@/lib/rankings/regions'

/** The metro the demo recruits to, and the three markets it opens with. Any of the 387 metros can be tracked beside it. */
export const LOUISVILLE_CBSA = '31140'
export const LOUISVILLE_NAME = 'Louisville/Jefferson County, KY-IN'
// One Louisville's target markets from its talent study (2026-12-23): Dallas, Atlanta, Detroit (they replaced Nashville and Chicago).
// Cincinnati and Southern Indiana are never a default market here (the Kentucky Talent Recruitment Grant's rules).
export const DEFAULT_MARKETS = ['19100', '12060', '19820'] // Dallas, Atlanta, Detroit
/** The demo's first links named markets by word (?market=dallas); they still open the same market. */
export const LEGACY_MARKETS: Record<string, string> = { dallas: '19100', nashville: '34980', chicago: '16980', atlanta: '12060', detroit: '19820' }
export const MAX_MARKETS = 6

export interface MetroOption { cbsa: string; name: string }

/**
 * "Dallas-Fort Worth-Arlington, TX" → "Dallas"; "Louisville/Jefferson County, KY-IN" → "Louisville". Census names join principal
 * cities with "-", or with "--" where a city's own name has a hyphen ("Scranton--Wilkes-Barre"); a lone "Winston-Salem" stays whole.
 */
const HYPHENATED = /^(Winston-Salem|Wilkes-Barre|Sedro-Woolley)$/
export function metroCity(name: string): string {
  const cities = name.split(', ')[0]
  let first = cities.includes('--') ? cities.split('--')[0] : HYPHENATED.test(cities.split('-').slice(0, 2).join('-')) ? cities.split('-').slice(0, 2).join('-') : cities.split(/[-–]/)[0]
  if (first === 'Nashville-Davidson') first = 'Nashville'
  return first.replace(/\/.*$/, '').trim()
}
/** "Dallas-Fort Worth-Arlington, TX" → "dallas": the ad link's utm_source. */
export const marketSlug = (name: string) => metroCity(name).toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

const FIPS_STATE: Record<string, string> = Object.fromEntries(Object.entries(STATE_FIPS).map(([st, f]) => [f, st]))
/** The states a metro's counties sit in, the ones its build scans. */
export function statesForCounties(fips: string[]): string[] {
  return [...new Set(fips.map((f) => FIPS_STATE[f.slice(0, 2)]).filter((s): s is string => !!s))].sort()
}

/** A market named in a link: a CBSA code, or one of the first links' words. Null when it is neither, or is Louisville. */
export function resolveMarket(v: string | null | undefined, isMetro: (cbsa: string) => boolean): string | null {
  if (!v) return null
  const code = LEGACY_MARKETS[v.trim().toLowerCase()] ?? v.trim()
  return /^\d{5}$/.test(code) && code !== LOUISVILLE_CBSA && isMetro(code) ? code : null
}

/** The markets a link asks for (?markets=19100,34980), then the legacy ?market=dallas, else the three defaults. At most six. */
export function parseMarkets(q: { markets?: string | null; market?: string | null }, isMetro: (cbsa: string) => boolean): string[] {
  const out: string[] = []
  for (const v of [...(q.markets ?? '').split(','), q.market ?? '']) {
    const c = resolveMarket(v, isMetro)
    if (c && !out.includes(c)) out.push(c)
  }
  if (!q.markets && out.length === 1) {
    // A legacy single-market link opens that market among the defaults.
    for (const d of DEFAULT_MARKETS) if (!out.includes(d)) out.push(d)
  }
  return (out.length ? out : DEFAULT_MARKETS).slice(0, MAX_MARKETS)
}

/** The page address for a set of tracked markets, with the one on view first in ?market. */
export function marketsHref(markets: string[], current: string | null): string {
  const q = new URLSearchParams({ markets: markets.join(',') })
  if (current && markets[0] !== current) q.set('market', current)
  return `/demo/louisville-talent?${q.toString()}`
}

// ── Degree jobs ──────────────────────────────────────────────────────────

const OCC = (edu as { occupations: Record<string, { t: string; e: string }> }).occupations
const DEGREE_LEVELS = new Set(['bach', 'master', 'doctoral'])

/**
 * A degree job is one whose occupation (the O*NET-SOC code the crawler matched its title to) typically needs a bachelor's
 * degree or more to enter, by BLS Employment Projections. A posting with no occupation code is not counted either way.
 */
export const DEGREE_SOCS: string[] = Object.entries(OCC).filter(([, o]) => DEGREE_LEVELS.has(o.e)).map(([soc]) => soc).sort()
export const DEGREE_SOURCE = 'U.S. Bureau of Labor Statistics, Employment Projections 2025-35 (typical education needed for entry)'
export const occupationTitle = (soc6: string) => OCC[soc6]?.t ?? soc6

/** The SOC major groups degree jobs fall in (11 to 29), for the sector fallback and labels. */
export const SOC_MAJOR: Record<string, string> = {
  '11': 'Management', '13': 'Business and financial', '15': 'Computer and math', '17': 'Architecture and engineering',
  '19': 'Science', '21': 'Community and social service', '23': 'Legal', '25': 'Education', '27': 'Arts, design and media',
  '29': 'Health care practitioners',
}

/**
 * The occupation groups a layoff's workers most likely hold, by the employer's NAICS sector, used only when the employer has no
 * postings of its own to read. Listed, not inferred.
 */
export const SECTOR_GROUPS: Record<string, string[]> = {
  '51': ['15', '27', '13'], '52': ['13', '15', '11'], '53': ['13', '11'], '54': ['15', '13', '17', '23'], '55': ['11', '13'],
  '56': ['13', '11'], '61': ['25', '21'], '62': ['29', '11', '21'], '31-33': ['17', '11', '13'], '42': ['13', '11'],
  '44-45': ['11', '13'], '48-49': ['11', '13'], '22': ['17', '11'], '21': ['17', '19'], '92': ['13', '21', '11'],
}
export const DEFAULT_GROUPS = ['11', '13']

// ── The snapshot ─────────────────────────────────────────────────────────

export interface Count { label: string; n: number }
export interface Occupation { soc: string; title: string; n: number }

export interface MetroFacts {
  cbsa: string
  name: string
  /** BEA regional price parities, U.S. = 100. */
  rpp: number | null
  housingRpp: number | null
  /** Census ACS median home value and median gross rent. */
  home: number | null
  rent: number | null
  /** Median posted pay of white-collar openings on our board (the rankings' monthly scan). */
  payMed: number | null
  /** Unemployment, all workers, BLS county figures summed over the metro's counties. */
  unemployment: { rate: number; period: string | null } | null
  /** Openings and white-collar layoffs per 1,000 white-collar workers, from the rankings' monthly scan. */
  openingsPer1k: number | null
  layoffsPer1k: number | null
  /** Share of commuters who drive more than 30 minutes alone (County Health Rankings). */
  longCommute: number | null
  /** College enrollment per 1,000 residents (IPEDS, via the rankings). */
  enrollPer1k: number | null
  /** Private-sector jobs by sector (QCEW), largest first, with the share in professional sectors. */
  sectors: { label: string; share: number }[]
  professionalShare: number | null
}

export interface LayoffEmployer {
  employer: string
  workers: number
  date: string | null
  /** The employer's own degree postings by occupation (anywhere), or empty when it has none. */
  occupations: Occupation[]
  /** The employer's NAICS sector, for the fallback match. */
  sector: string | null
}

export interface MetroTracking {
  cbsa: string
  /** Live public openings on our board placed in the metro, those in degree occupations, and degree ones first seen in 30 days. */
  live: number
  degree: number
  degreeNew30d: number
  topTitles: Count[]
  topEmployers: Count[]
  topSkills: Count[]
  topOccupations: Occupation[]
  layoffs: { notices: number; workers: number; employers: LayoffEmployer[]; states: string[] }
}

export interface DemoJob { id: string; title: string; company: string; city: string | null; soc: string; pay: string | null }

/** A relocation incentive program in the metro (src/lib/relocate/programs.ts). */
export interface MetroIncentive { program: string; place: string; pays: string; status: string; url: string }

/** The figures a tracked market shows behind "More about this market". */
export interface MetroMore {
  /** Live openings whose text asks for an AI skill (the crawler's AI-skills taxonomy), and their share of all live openings. */
  aiPostings: number
  aiShare: number | null
  topAiSkills: Count[]
  /** Sectors that added the most private-sector jobs 2022 → 2025 (BLS QCEW, 3%+ and 300+ jobs). */
  growing: { label: string; change: number; changePct: number }[]
  incentives: MetroIncentive[]
}

/** One tracked metro, stored on its own (BoardFigure 'metro-track:<cbsa>', or inside the Louisville snapshot for Louisville). */
export interface MarketTrack {
  builtAt: string
  cbsa: string
  name: string
  facts: MetroFacts
  tracking: MetroTracking
  more: MetroMore
}

/** A live regional job that asks for AI skills, with the skills it names. */
export interface AiJob { id: string; title: string; company: string; city: string | null; skills: string[] }
/** A live regional internship, from the job board or the internship list. Links go to the employer's own posting. */
export interface InternshipItem { id: string; title: string; company: string; city: string | null; url: string; source: 'board' | 'internships' }

export const SNAPSHOT_VERSION = 2
export interface DemoSnapshot {
  v: typeof SNAPSHOT_VERSION
  builtAt: string
  louisville: MarketTrack
  /** Recent Louisville degree openings, newest first, for the landing preview and the match. */
  louisvilleJobs: DemoJob[]
  aiJobs: AiJob[]
  internships: InternshipItem[]
}

/** How long a stored market is served before it is rebuilt (on the next request; the three defaults are rebuilt by the cron). */
export const MARKET_TTL_MS = 12 * 3600_000
export const isStale = (builtAt: string, now = Date.now()) => !(Date.parse(builtAt) > now - MARKET_TTL_MS)

/** Internship counts below this are not shown (the list still is): a count of one or two says little and reads as a gap. */
export const MIN_INTERNSHIP_COUNT = 3

/** A metro's private-sector jobs by sector (QCEW, newest year), the five largest with their shares, and the professional share. */
export function sectorMix(context: CountyContextData, counties: string[]) {
  const totals = context.sectors.map((code, i) => {
    let n = 0
    for (const f of counties) {
      const v = context.counties[f]?.e[2 * i + 1]
      if (v != null && v >= 0) n += v
    }
    return { code, n }
  })
  const all = totals.reduce((s, t) => s + t.n, 0)
  if (all <= 0) return { sectors: [], professionalShare: null }
  const label = (code: string) => COUNTY_SECTORS.find((s) => s.code === code)?.label ?? code
  return {
    sectors: totals.filter((t) => t.n > 0).sort((a, b) => b.n - a.n).slice(0, 5).map((t) => ({ label: label(t.code), share: t.n / all })),
    professionalShare: totals.filter((t) => KNOWLEDGE_SECTORS.has(t.code)).reduce((s, t) => s + t.n, 0) / all,
  }
}

// ── Where Louisville wins ────────────────────────────────────────────────

export type Verdict = 'louisville' | 'market' | 'even'
export interface CompareRow { key: string; label: string; louisville: string; market: string; verdict: Verdict; why: string; source: string }

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
/** "2026-09" → "September 2026". */
const monthName = (p: string) => { const m = /^(\d{4})-(\d{2})$/.exec(p); return m ? `${MONTHS[Number(m[2]) - 1]} ${m[1]}` : p }
const usd = (n: number) => `$${Math.round(n).toLocaleString('en-US')}`
const pct0 = (n: number) => `${Math.round(n * 100)}%`

function judge(lou: number, mkt: number, lowerIsBetter: boolean, tolerancePct: number): Verdict {
  if (mkt === 0) return 'even'
  const diff = ((lou - mkt) / Math.abs(mkt)) * 100
  if (Math.abs(diff) <= tolerancePct) return 'even'
  return diff < 0 === lowerIsBetter ? 'louisville' : 'market'
}

/** How much Louisville is cheaper (−) or dearer (+) than the market, in whole percent. */
const relPct = (lou: number, mkt: number) => Math.round(((lou - mkt) / mkt) * 100)
const cheaper = (lou: number, mkt: number) => {
  const d = relPct(lou, mkt)
  return d === 0 ? 'about the same' : `${Math.abs(d)}% ${d < 0 ? 'lower' : 'higher'} in Louisville`
}

export const SOURCES = {
  rpp: 'Bureau of Economic Analysis, regional price parities 2024',
  home: 'Census Bureau, American Community Survey 2020-2024 (median home value, median gross rent)',
  pay: 'NextChapter job board, median posted pay of white-collar openings (monthly scan)',
  payAfter: 'NextChapter calculation: posted pay, Census median home value, BEA price parities',
  unemployment: 'Bureau of Labor Statistics, Local Area Unemployment Statistics (county figures summed)',
  openings: 'NextChapter job board and Census ACS white-collar workers (monthly scan)',
  layoffs: 'State WARN notices collected by NextChapter, last 12 months, blue-collar industries left out',
  commute: 'County Health Rankings & Roadmaps 2025 (Census ACS)',
  enroll: 'Department of Education IPEDS enrollment and Census population',
  sectors: 'Bureau of Labor Statistics, Quarterly Census of Employment and Wages 2025 (private sector)',
}

/** One row per measure both places have, with which one it favors and why. */
export function compareRows(lou: MetroFacts, mkt: MetroFacts, city = metroCity(mkt.name)): CompareRow[] {
  const rows: CompareRow[] = []
  if (lou.rpp != null && mkt.rpp != null) {
    rows.push({ key: 'cost', label: 'Cost of living (U.S. = 100)', louisville: lou.rpp.toFixed(0), market: mkt.rpp.toFixed(0), verdict: judge(lou.rpp, mkt.rpp, true, 2),
      why: `Everyday prices, all items, are ${cheaper(lou.rpp, mkt.rpp)} than in ${city}.`, source: SOURCES.rpp })
  }
  if (lou.housingRpp != null && mkt.housingRpp != null) {
    rows.push({ key: 'housing', label: 'Housing costs (U.S. = 100)', louisville: lou.housingRpp.toFixed(0), market: mkt.housingRpp.toFixed(0), verdict: judge(lou.housingRpp, mkt.housingRpp, true, 3),
      why: `Rents and owners' housing costs are ${cheaper(lou.housingRpp, mkt.housingRpp)}.`, source: SOURCES.rpp })
  }
  if (lou.home != null && mkt.home != null) {
    rows.push({ key: 'home', label: 'Median home value', louisville: usd(lou.home), market: usd(mkt.home), verdict: judge(lou.home, mkt.home, true, 3),
      why: `The typical home is worth ${usd(Math.abs(mkt.home - lou.home))} ${lou.home < mkt.home ? 'less' : 'more'} than in ${city}.`, source: SOURCES.home })
  }
  if (lou.rent != null && mkt.rent != null) {
    rows.push({ key: 'rent', label: 'Median rent, a month', louisville: usd(lou.rent), market: usd(mkt.rent), verdict: judge(lou.rent, mkt.rent, true, 3),
      why: `Typical rent is ${usd(Math.abs(mkt.rent - lou.rent))} a month ${lou.rent < mkt.rent ? 'less' : 'more'}.`, source: SOURCES.home })
  }
  if (lou.payMed != null && mkt.payMed != null) {
    rows.push({ key: 'pay', label: 'Median posted pay, white-collar jobs', louisville: usd(lou.payMed), market: usd(mkt.payMed), verdict: judge(lou.payMed, mkt.payMed, false, 3),
      why: `Posted pay before living costs is ${usd(Math.abs(mkt.payMed - lou.payMed))} ${lou.payMed < mkt.payMed ? 'lower' : 'higher'} in Louisville.`, source: SOURCES.pay })
  }
  const after = (f: MetroFacts) => (f.payMed != null && f.rpp != null ? payAfterLiving(f.payMed, { rpp: f.rpp, housingRpp: f.housingRpp, home: f.home, rent: f.rent, basis: 'metro' }) : null)
  const la = after(lou), ma = after(mkt)
  if (la != null && ma != null) {
    rows.push({ key: 'pay-after', label: 'Pay after owning the median home and local prices', louisville: usd(la), market: usd(ma), verdict: judge(la, ma, false, 3),
      why: `Median posted pay minus a year of owning the median home (6.5% mortgage, 20% down, 1.5% tax and insurance), then priced in national dollars: ${usd(Math.abs(la - ma))} ${la >= ma ? 'more' : 'less'} left in Louisville.`, source: SOURCES.payAfter })
  }
  if (lou.unemployment && mkt.unemployment) {
    const a = lou.unemployment.rate, b = mkt.unemployment.rate
    rows.push({ key: 'unemployment', label: 'Unemployment rate', louisville: `${a.toFixed(1)}%`, market: `${b.toFixed(1)}%`, verdict: Math.abs(a - b) <= 0.3 ? 'even' : a < b ? 'louisville' : 'market',
      why: `${Math.abs(a - b) < 0.05 ? 'The same rate in both' : `${Math.abs(a - b).toFixed(1)} points ${a < b ? 'lower' : 'higher'} in Louisville`}${lou.unemployment.period ? `, ${monthName(lou.unemployment.period)}` : ''}.`, source: SOURCES.unemployment })
  }
  if (lou.openingsPer1k != null && mkt.openingsPer1k != null) {
    rows.push({ key: 'openings', label: 'White-collar openings per 1,000 white-collar workers', louisville: lou.openingsPer1k.toFixed(1), market: mkt.openingsPer1k.toFixed(1), verdict: judge(lou.openingsPer1k, mkt.openingsPer1k, false, 10),
      why: `Fewer people compete for each opening where this is higher. Openings on our board only, so read it as a comparison, not the whole market.`, source: SOURCES.openings })
  }
  if (lou.layoffsPer1k != null && mkt.layoffsPer1k != null) {
    rows.push({ key: 'layoffs', label: 'Workers laid off per 1,000 white-collar workers, 12 months', louisville: lou.layoffsPer1k.toFixed(1), market: mkt.layoffsPer1k.toFixed(1), verdict: judge(lou.layoffsPer1k, mkt.layoffsPer1k, true, 10),
      why: `A lower figure means steadier white-collar employers.`, source: SOURCES.layoffs })
  }
  if (lou.longCommute != null && mkt.longCommute != null) {
    rows.push({ key: 'commute', label: 'Commuters driving 30+ minutes alone', louisville: pct0(lou.longCommute), market: pct0(mkt.longCommute), verdict: judge(lou.longCommute, mkt.longCommute, true, 5),
      why: `Share of drivers who commute alone for more than half an hour.`, source: SOURCES.commute })
  }
  if (lou.enrollPer1k != null && mkt.enrollPer1k != null) {
    rows.push({ key: 'enroll', label: 'College students per 1,000 residents', louisville: lou.enrollPer1k.toFixed(0), market: mkt.enrollPer1k.toFixed(0), verdict: judge(lou.enrollPer1k, mkt.enrollPer1k, false, 5),
      why: `The pipeline of graduates a region can keep.`, source: SOURCES.enroll })
  }
  return rows
}

/** "Louisville wins on 7 of 11 measures against Dallas." */
export function compareSummary(rows: CompareRow[], city: string): string {
  const wins = rows.filter((r) => r.verdict === 'louisville').length
  return `Louisville comes out ahead on ${wins} of ${rows.length} measures against ${city}.`
}

// ── Who to recruit ───────────────────────────────────────────────────────

export interface RecruitMatch {
  employer: string
  workers: number
  date: string | null
  how: 'postings' | 'sector'
  /** Occupations (or occupation groups, for the sector match) with Louisville's open degree jobs in each. */
  matches: { label: string; louisvilleOpen: number; soc: string }[]
}

/** Louisville's open degree jobs by occupation and by major group, from the snapshot's occupation counts. */
function louisvilleCounts(lou: MetroTracking) {
  const bySoc = new Map(lou.topOccupations.map((o) => [o.soc, o.n]))
  const byGroup = new Map<string, number>()
  for (const o of lou.topOccupations) byGroup.set(o.soc.slice(0, 2), (byGroup.get(o.soc.slice(0, 2)) ?? 0) + o.n)
  return { bySoc, byGroup }
}

/**
 * Each laid-off employer in the market matched to Louisville's open degree jobs. Matched by occupation: the occupations the
 * employer itself posts degree jobs in, against Louisville's openings in the same occupation. An employer with no postings of its
 * own is matched by its industry's usual degree occupation groups (SECTOR_GROUPS). Employers with no match are left out.
 */
export function recruitMatches(market: MetroTracking, lou: MetroTracking, limit = 6): RecruitMatch[] {
  const { bySoc, byGroup } = louisvilleCounts(lou)
  const out: RecruitMatch[] = []
  for (const e of market.layoffs.employers) {
    let matches: RecruitMatch['matches'] = []
    let how: RecruitMatch['how'] = 'postings'
    if (e.occupations.length) {
      matches = e.occupations.map((o) => ({ label: o.title, soc: o.soc, louisvilleOpen: bySoc.get(o.soc) ?? 0 })).filter((m) => m.louisvilleOpen > 0)
    }
    if (!matches.length) {
      how = 'sector'
      const groups = (e.sector && SECTOR_GROUPS[e.sector]) || DEFAULT_GROUPS
      matches = groups.map((g) => ({ label: `${SOC_MAJOR[g] ?? g} roles`, soc: g, louisvilleOpen: byGroup.get(g) ?? 0 })).filter((m) => m.louisvilleOpen > 0)
    }
    if (!matches.length) continue
    out.push({ employer: e.employer, workers: e.workers, date: e.date, how, matches: matches.sort((a, b) => b.louisvilleOpen - a.louisvilleOpen).slice(0, 3) })
    if (out.length >= limit) break
  }
  return out
}

/** The Louisville degree jobs to show someone from this market: those in the occupations its laid-off employers post, then the newest. */
export function landingJobs(snapshot: Pick<DemoSnapshot, 'louisville' | 'louisvilleJobs'>, market: MetroTracking | null, limit = 6): DemoJob[] {
  const mt = market
  const lou = snapshot.louisville.tracking
  const wanted = new Set<string>()
  if (mt) {
    for (const m of recruitMatches(mt, lou, 10)) for (const x of m.matches) wanted.add(x.soc)
    for (const o of mt.topOccupations.slice(0, 5)) wanted.add(o.soc)
  }
  const hit = (j: DemoJob) => wanted.has(j.soc) || wanted.has(j.soc.slice(0, 2))
  const seen = new Set<string>()
  const picked: DemoJob[] = []
  for (const j of [...snapshot.louisvilleJobs.filter(hit), ...snapshot.louisvilleJobs]) {
    const k = `${j.title.toLowerCase()}|${j.company.toLowerCase()}`
    if (seen.has(k)) continue
    seen.add(k)
    picked.push(j)
    if (picked.length >= limit) break
  }
  return picked
}

/** The tracking link an ad for this market points to. */
export function landingHref(market: MetroOption, campaign = 'one-louisville-demo'): string {
  const q = new URLSearchParams({ utm_source: marketSlug(market.name), utm_medium: 'paid_social', utm_campaign: campaign, market: market.cbsa })
  return `/demo/louisville-talent?${q.toString()}#landing`
}

/** A job link that carries the market, so a click is counted for the market that sent it. */
export function jobHref(jobId: string, market: MetroOption): string {
  const q = new URLSearchParams({ from: 'louisville-demo', utm_source: marketSlug(market.name), utm_campaign: 'one-louisville-demo' })
  return `/jobs/${jobId}?${q.toString()}`
}

/**
 * True when an internship's free-text location ("Louisville, KY", "CAI23: Carrier, 7310 West Morris Street, Jeffersonville, IN")
 * names one of the region's cities as whole words, in the region's states.
 */
export function locationNamesCity(location: string | null, cities: { st: string; city: string }[]): boolean {
  if (!location) return false
  const text = ` ${location.toLowerCase().replace(/[^a-z0-9]+/g, ' ')} `
  return cities.some((c) => c.city.length >= 3 && text.includes(` ${c.city.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()} `) && text.includes(` ${c.st.toLowerCase()} `))
}
