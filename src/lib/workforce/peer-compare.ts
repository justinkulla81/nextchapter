// Talent Hub › Compare with peers: a workforce organization's metro against metros like it, topic by topic, with who controls
// each figure and what the peers do that it does not. Pure: the data comes from peer-compare-data.ts.

import type { MetroStat } from '@/lib/rankings/metro-places'

/** Who can move a figure: the organization and its partners, the organization in part, or only the state or the market. */
export type Control = 'yours' | 'partly' | 'state' | 'market'

export const CONTROL_LABEL: Record<Control, string> = {
  yours: 'You control',
  partly: 'You influence',
  state: 'State decides',
  market: 'Market',
}

export type TopicKey = 'jobs' | 'layoffs' | 'ai' | 'pay' | 'talent' | 'business' | 'retraining' | 'reinvest'

export const TOPICS: { key: TopicKey; label: string; intro: string }[] = [
  { key: 'jobs', label: 'Jobs', intro: 'How much professional hiring there is, and whether it is growing.' },
  { key: 'layoffs', label: 'Layoffs', intro: 'How many white-collar workers lost jobs in filed layoffs.' },
  { key: 'ai', label: 'AI: exposure, investment and retraining', intro: 'How exposed local professional jobs are to AI, who is funding AI work and courting AI talent, and where working adults can learn AI.' },
  { key: 'pay', label: 'Pay and cost of living', intro: 'What professional work pays and what it costs to live there.' },
  { key: 'talent', label: 'Talent attraction', intro: 'Programs that pay or court people to move, and the remote work that lets them.' },
  { key: 'business', label: 'Business attraction and local investment', intro: 'What the city, county, region and state offer employers, the organizations that court them, and the large projects (data centers among them) being built.' },
  { key: 'retraining', label: 'Retraining and back to work', intro: 'Where people can get help and training, and how WIOA participants do after they leave.' },
  { key: 'reinvest', label: 'Reinvestment', intro: 'Money announced for workforce, retraining and attraction, and federal WIOA money to the state.' },
]

/** One peer metro's own items: relocation programs, initiatives and projects, as the data module found them. */
export interface PeerProgram { name: string; place: string; cash: number | null; pays: string; status: string; url: string }
export interface PeerInitiative { id: string; name: string; kind: string; level: string; state: string; dollars: number | null; people: number | null; sourceUrl: string; summary: string | null; foundAt: string }
export interface PeerSignal { title: string; url: string; eventDate: string | null; foundAt: string }

export interface WioaState {
  allot: { adult: number; dw: number; youth: number }
  allotPY2025?: { adult: number; dw: number; youth: number }
  adult: { emp2: number | null; emp4: number | null; earn2: number | null; cred: number | null } | null
  dw: { emp2: number | null; emp4: number | null; earn2: number | null; cred: number | null } | null
}

/** Everything known about one metro in the comparison. */
/** One business attraction incentive from the research (src/lib/workforce/data/business-incentives.json). */
export interface BusinessIncentive {
  scope: 'state' | 'metro'
  state: string
  cbsa: string | null
  name: string | null
  sponsor: string | null
  level: 'STATE' | 'CITY' | 'COUNTY' | 'REGIONAL'
  kind: IncentiveKind
  gives: string | null
  maxValue: number | null
  eligibility: string | null
  status: 'ACTIVE' | 'PAUSED' | 'ENDED' | 'UNKNOWN'
  url: string | null
  checked: string
  verified: boolean
  notes: string | null
}

export type IncentiveKind = 'TAX_CREDIT' | 'TAX_ABATEMENT' | 'CASH_GRANT' | 'LOAN' | 'TRAINING_GRANT' | 'SITE_READY' | 'INFRASTRUCTURE' | 'FEE_WAIVER' | 'OTHER'

export const INCENTIVE_KIND_LABEL: Record<IncentiveKind, string> = {
  TAX_CREDIT: 'tax credit', TAX_ABATEMENT: 'property tax abatement', CASH_GRANT: 'cash grant', LOAN: 'loan fund', TRAINING_GRANT: 'employer training grant',
  SITE_READY: 'site-ready land program', INFRASTRUCTURE: 'infrastructure help', FEE_WAIVER: 'fee waiver or fast-track permitting', OTHER: 'other incentive',
}

/** One program from the place research (src/lib/workforce/data/place-programs.json): data center incentives, AI money and
 *  talent programs, small business incentives and AI retraining. */
export type PlaceCategory = 'DATA_CENTER' | 'AI_FUNDING' | 'AI_TALENT' | 'SMALL_BUSINESS' | 'AI_RETRAINING'
export interface PlaceProgram {
  scope: 'state' | 'metro'
  state: string
  cbsa: string | null
  category: PlaceCategory
  name: string
  sponsor: string | null
  sponsorType: 'FEDERAL' | 'STATE' | 'CITY' | 'COUNTY' | 'REGION' | 'COLLEGE' | 'EMPLOYER' | 'FOUNDATION' | 'NONPROFIT'
  gives: string | null
  dollars: number | null
  whiteCollar: boolean | null
  status: 'ACTIVE' | 'ANNOUNCED' | 'PAUSED' | 'ENDED'
  url: string
  checked: string
  verified: boolean
  notes: string | null
}

export const PLACE_CATEGORY_LABEL: Record<PlaceCategory, string> = {
  DATA_CENTER: 'data center incentive', AI_FUNDING: 'AI funding', AI_TALENT: 'AI talent program', SMALL_BUSINESS: 'small business incentive', AI_RETRAINING: 'AI training for workers',
}

/** Programs that are running or announced, of the given categories. */
export const livePlaces = (xs: PlaceProgram[], cats: PlaceCategory[]) =>
  xs.filter((p) => cats.includes(p.category) && p.name && p.status !== 'ENDED' && p.status !== 'PAUSED' && !/^no state /i.test(p.name))

const isCollege = (p: PlaceProgram) => p.sponsorType === 'COLLEGE'
/** AI training paid for by a city, county, board, employer or foundation and aimed at office and professional workers. */
const sponsoredAiTraining = (xs: PlaceProgram[]) => livePlaces(xs, ['AI_RETRAINING']).filter((p) => !isCollege(p) && p.whiteCollar !== false)
/** Whether the research looked for these kinds of program in the area's metro (coverage differs by category). */
const covers = (a: PeerArea, cats: PlaceCategory[]) => !!a.places?.localResearched && cats.every((c) => !a.places?.covered || a.places.covered.includes(c))
const localPlaces = (a: PeerArea, cats: PlaceCategory[]) => (covers(a, cats) ? livePlaces((a.places as NonNullable<PeerArea['places']>).local, cats) : null)

export interface PeerArea {
  stat: MetroStat
  programs: PeerProgram[]
  initiatives: PeerInitiative[]
  dataCenters: PeerSignal[]
  wioa: WioaState | null
  /** Business incentives: the state's, and the metro's own (city, county, regional). localResearched is false for a metro the research has not covered yet. */
  incentives?: { state: BusinessIncentive[]; local: BusinessIncentive[]; localResearched: boolean }
  /** The place research for the metro and its state. localResearched is false for a metro outside the research. */
  places?: { state: PlaceProgram[]; local: PlaceProgram[]; localResearched: boolean; covered?: PlaceCategory[] }
}

/** Programs an employer can use now (not ended or paused, and named). */
export const liveIncentives = (xs: BusinessIncentive[]) => xs.filter((i) => i.name && i.status !== 'ENDED' && i.status !== 'PAUSED')

/** True when at least half of the keys (and at least one) are in the set. */
export function mostlyInside(keys: string[], inside: Set<string>): boolean {
  if (!keys.length) return false
  const hit = keys.filter((k) => inside.has(k)).length
  return hit > 0 && hit * 2 >= keys.length
}

export const LOCAL_KINDS = new Set(['MAYOR', 'TALENT_ATTRACTION', 'WHITE_COLLAR_RETRAINING', 'EMPLOYER_RETRAINING', 'OTHER'])
const RETRAIN_KINDS = new Set(['WHITE_COLLAR_RETRAINING', 'EMPLOYER_RETRAINING'])

const localOnly = (a: PeerArea) => a.initiatives.filter((i) => i.level !== 'STATE')
const sumDollars = (xs: PeerInitiative[]) => xs.reduce((s, i) => s + (i.dollars ?? 0), 0)

export interface Measure {
  key: string
  topic: TopicKey
  label: string
  /** What the figure is and where it comes from, in one line. */
  why: string
  control: Control
  better: 'higher' | 'lower'
  value: (a: PeerArea) => number | null
  show: (v: number) => string
  /** False for a figure that is context, not a score (a state's total WIOA money follows its size; a data center is not a win). */
  ranked?: false
}

const pct0 = (v: number) => `${Math.round(v * 100)}%`
const pct1 = (v: number) => `${(v * 100).toFixed(1)}%`
const one = (v: number) => v.toFixed(1)
const usd = (v: number) => `$${Math.round(v).toLocaleString('en-US')}`
const money = (v: number) => (v >= 1e9 ? `$${(v / 1e9).toFixed(1)}B` : v >= 1e6 ? `$${(v / 1e6).toFixed(1)}M` : v >= 1e3 ? `$${Math.round(v / 1e3)}K` : usd(v))
const count = (v: number) => Math.round(v).toLocaleString('en-US')

const allot = (w: WioaState | null) => (w ? w.allot.adult + w.allot.dw + w.allot.youth : null)

export const MEASURES: Measure[] = [
  { key: 'openings', topic: 'jobs', label: 'White-collar openings per 1,000 white-collar workers', why: 'Open professional jobs on the NextChapter board against the metro\'s white-collar workers.', control: 'partly', better: 'higher', value: (a) => a.stat.openingsPer1k, show: one },
  { key: 'growth', topic: 'jobs', label: 'White-collar job growth', why: 'Change in white-collar jobs over the latest years of Census county data.', control: 'market', better: 'higher', value: (a) => a.stat.wcGrowth, show: pct1 },
  { key: 'unemp', topic: 'jobs', label: 'White-collar unemployment (estimated)', why: 'County unemployment weighted by each county\'s white-collar workers.', control: 'market', better: 'lower', value: (a) => a.stat.wcUnemp, show: (v) => `${one(v)}%` },
  { key: 'layoffs', topic: 'layoffs', label: 'Workers laid off per 1,000 white-collar workers', why: 'Workers in WARN and announced layoffs over the last year. Rapid response after a layoff is yours; the layoff is not.', control: 'market', better: 'lower', value: (a) => a.stat.layoffsPer1k, show: one },
  { key: 'aiExposure', topic: 'ai', label: 'AI exposure of open white-collar jobs', why: 'Average observed AI exposure of the metro\'s open white-collar jobs, by occupation (Anthropic Economic Index). Higher means more of the work is changing.', control: 'market', better: 'lower', value: (a) => a.stat.aiOpeningExposure, show: pct1 },
  { key: 'aiSector', topic: 'ai', label: 'Jobs in AI-exposed industries', why: 'Share of private-sector jobs in information, finance, professional services, management of companies, and admin and staffing (Census).', control: 'market', better: 'lower', value: (a) => a.stat.aiSectorShare, show: pct0 },
  { key: 'aiPay', topic: 'ai', label: 'Pay premium posted for AI skills', why: 'Median posted pay of white-collar openings that ask for AI skills against those that do not. A sign of demand for AI talent.', control: 'market', better: 'higher', value: (a) => a.stat.aiPayPremium, show: (v) => `${v >= 0 ? '+' : '−'}${Math.abs(Math.round(v * 100))}%` },
  { key: 'aiLocal', topic: 'ai', label: 'AI hubs, institutes and funds placed here', why: 'Federal AI designations (EDA Tech Hubs, NSF AI Institutes and Innovation Engines) led from the metro, and the city, county and regional AI funds and talent programs found so far.', control: 'partly', better: 'higher', value: (a) => localPlaces(a, ['AI_FUNDING', 'AI_TALENT'])?.length ?? null, show: count, ranked: false },
  { key: 'aiColleges', topic: 'ai', label: 'AI programs for working adults at local colleges', why: 'AI certificates, bootcamps and continuing-education courses at the metro\'s colleges.', control: 'partly', better: 'higher', value: (a) => { const x = localPlaces(a, ['AI_RETRAINING']); return x ? x.filter(isCollege).length : null }, show: count },
  { key: 'aiSponsored', topic: 'ai', label: 'Sponsored AI training for professionals', why: 'AI training for office and professional workers paid for by a city, county, workforce board, employer or foundation.', control: 'yours', better: 'higher', value: (a) => (covers(a, ['AI_RETRAINING']) ? sponsoredAiTraining((a.places as NonNullable<PeerArea['places']>).local).length : null), show: count },
  { key: 'aiState', topic: 'ai', label: 'State AI funds and AI training programs', why: 'The state\'s own AI money, AI talent and AI training programs.', control: 'state', better: 'higher', value: (a) => (a.places ? livePlaces(a.places.state, ['AI_FUNDING', 'AI_TALENT', 'AI_RETRAINING']).length : null), show: count, ranked: false },
  { key: 'pay', topic: 'pay', label: 'Median white-collar pay', why: 'BLS wages for the metro\'s white-collar occupations.', control: 'market', better: 'higher', value: (a) => a.stat.payMed, show: usd },
  { key: 'payAdj', topic: 'pay', label: 'Pay after cost of living', why: 'Median pay adjusted for local prices and a year of owning the median home.', control: 'market', better: 'higher', value: (a) => a.stat.payAdj, show: usd },
  { key: 'home', topic: 'pay', label: 'Median home price, in years of pay', why: 'Zillow median home value over median white-collar pay.', control: 'market', better: 'lower', value: (a) => a.stat.homeToPay, show: one },
  { key: 'childcare', topic: 'pay', label: 'Child care cost, share of income', why: 'County Health Rankings, weighted by population.', control: 'state', better: 'lower', value: (a) => a.stat.childCareCost, show: pct0 },
  { key: 'relocate', topic: 'talent', label: 'Programs that pay or court people to move here', why: 'Open relocation and talent programs on our list of cities that pay you to move.', control: 'yours', better: 'higher', value: (a) => a.programs.filter((p) => p.status !== 'closed').length, show: count },
  { key: 'talentInit', topic: 'talent', label: 'Talent attraction initiatives found', why: 'Local talent attraction efforts in our initiatives research (mayors, chambers, foundations).', control: 'yours', better: 'higher', value: (a) => localOnly(a).filter((i) => i.kind === 'TALENT_ATTRACTION').length, show: count },
  { key: 'flex', topic: 'talent', label: 'White-collar openings that are remote or hybrid', why: 'Share of the metro\'s professional openings on the board.', control: 'market', better: 'higher', value: (a) => a.stat.flexShare, show: pct0 },
  { key: 'localIncentives', topic: 'business', label: 'Local incentive programs for employers', why: 'City, county and regional programs (abatements, closing funds, training grants, site-ready land), read on their official pages.', control: 'yours', better: 'higher', value: (a) => (a.incentives?.localResearched ? liveIncentives(a.incentives.local).length : null), show: count },
  { key: 'incentiveKinds', topic: 'business', label: 'Kinds of local incentive offered', why: 'Of nine kinds: tax credit, abatement, cash grant, loan, training grant, site-ready land, infrastructure, fee waiver, other.', control: 'yours', better: 'higher', value: (a) => (a.incentives?.localResearched ? new Set(liveIncentives(a.incentives.local).map((i) => i.kind)).size : null), show: count },
  { key: 'stateIncentives', topic: 'business', label: 'State incentive programs for employers', why: 'The state\'s main programs: job-creation credits, closing funds, training grants, site readiness.', control: 'state', better: 'higher', value: (a) => (a.incentives?.state.length ? liveIncentives(a.incentives.state).length : null), show: count, ranked: false },
  { key: 'smallBiz', topic: 'business', label: 'Local incentives for small businesses and startups', why: 'City, county and regional grants, microloans, storefront and startup programs.', control: 'yours', better: 'higher', value: (a) => localPlaces(a, ['SMALL_BUSINESS'])?.length ?? null, show: count },
  { key: 'smallBizState', topic: 'business', label: 'State programs for small businesses and startups', why: 'State loan, equity, grant and startup tax credit programs.', control: 'state', better: 'higher', value: (a) => (a.places ? livePlaces(a.places.state, ['SMALL_BUSINESS']).length : null), show: count, ranked: false },
  { key: 'dcState', topic: 'business', label: 'State incentives for data centers', why: 'Sales tax exemptions and other state breaks for data centers. Context: whether to court data centers is the area\'s choice.', control: 'state', better: 'higher', value: (a) => (a.places ? livePlaces(a.places.state, ['DATA_CENTER']).length : null), show: count, ranked: false },
  { key: 'support', topic: 'business', label: 'Workforce and economic development organizations per 100,000 residents', why: 'Organizations in our directory that court employers and serve job seekers.', control: 'partly', better: 'higher', value: (a) => a.stat.supportOrgsPer100k, show: one },
  { key: 'dataCenters', topic: 'business', label: 'Data center projects in the news', why: 'Data center projects our area research found for the metro\'s workforce boards.', control: 'partly', better: 'higher', value: (a) => a.dataCenters.length, show: count, ranked: false },
  { key: 'broadband', topic: 'business', label: 'Households with broadband', why: 'Census American Community Survey.', control: 'partly', better: 'higher', value: (a) => a.stat.broadband, show: pct0 },
  { key: 'ajc', topic: 'retraining', label: 'American Job Centers per 100,000 workers', why: 'CareerOneStop job centers against the labor force.', control: 'yours', better: 'higher', value: (a) => a.stat.ajcPer100k, show: one },
  { key: 'cc', topic: 'retraining', label: 'Community and technical colleges per 100,000 residents', why: 'College Scorecard two-year public colleges.', control: 'partly', better: 'higher', value: (a) => a.stat.communityCollegesPer100k, show: (v) => v.toFixed(2) },
  { key: 'retrainInit', topic: 'retraining', label: 'Local retraining programs found', why: 'White-collar and employer retraining programs in our initiatives research.', control: 'yours', better: 'higher', value: (a) => localOnly(a).filter((i) => RETRAIN_KINDS.has(i.kind)).length, show: count },
  { key: 'statePrograms', topic: 'retraining', label: 'Open state programs for laid-off workers', why: 'State retraining and support programs in our benefits directory.', control: 'state', better: 'higher', value: (a) => a.stat.statePrograms, show: count },
  { key: 'dwEmp', topic: 'retraining', label: 'WIOA dislocated workers employed 2 quarters after exit (state)', why: 'DOL ETA, program year 2024 (July 2024 to June 2025), the state\'s reported result.', control: 'partly', better: 'higher', value: (a) => a.wioa?.dw?.emp2 ?? null, show: pct0 },
  { key: 'dwEarn', topic: 'retraining', label: 'WIOA dislocated workers\' median quarterly earnings after exit (state)', why: 'DOL ETA, program year 2024, second quarter after exit.', control: 'partly', better: 'higher', value: (a) => a.wioa?.dw?.earn2 ?? null, show: usd },
  { key: 'adultCred', topic: 'retraining', label: 'WIOA adults earning a credential (state)', why: 'DOL ETA, program year 2024.', control: 'partly', better: 'higher', value: (a) => a.wioa?.adult?.cred ?? null, show: pct0 },
  { key: 'localDollars', topic: 'reinvest', label: 'Local money announced for workforce and attraction, per resident', why: 'Dollars named in local initiatives our research found (mayors, counties, employers, foundations), over the metro\'s residents.', control: 'yours', better: 'higher', value: (a) => (a.stat.population > 0 ? sumDollars(localOnly(a)) / a.stat.population : null), show: (v) => `$${v.toFixed(2)}` },
  { key: 'localInits', topic: 'reinvest', label: 'Local initiatives found', why: 'Every local workforce, retraining, attraction and community initiative in our research.', control: 'yours', better: 'higher', value: (a) => localOnly(a).length, show: count },
  { key: 'wioaAllot', topic: 'reinvest', label: 'WIOA formula money to the state, program year 2026', why: 'Adult, Dislocated Worker and Youth allotments (Federal Register, 2026-04-28). Set by formula in Washington.', control: 'state', better: 'higher', value: (a) => allot(a.wioa), show: money, ranked: false },
  { key: 'wioaChange', topic: 'reinvest', label: 'Change in WIOA money from program year 2025', why: 'Same notice, the prior year\'s allotments.', control: 'state', better: 'higher', value: (a) => { const w = a.wioa; if (!w?.allotPY2025) return null; const was = w.allotPY2025.adult + w.allotPY2025.dw + w.allotPY2025.youth; return was > 0 ? (allot(w) as number) / was - 1 : null }, show: (v) => `${v >= 0 ? '+' : '−'}${Math.abs(v * 100).toFixed(1)}%` },
]

export type Standing = 'ahead' | 'middle' | 'behind' | 'unknown' | 'reference'

export interface CompareRow {
  measure: Measure
  /** The organization's own value, then each peer's, in the peers' order. */
  own: number | null
  peers: (number | null)[]
  /** 1 = best among the organization and its peers that have the figure. */
  rank: number | null
  of: number
  standing: Standing
  /** The best peer for this figure (index into peers), when it beats the organization. */
  bestPeer: number | null
}

/** Where the organization stands on each figure among itself and its peers. */
export function compareRows(own: PeerArea, peers: PeerArea[], measures: Measure[] = MEASURES): CompareRow[] {
  return measures.map((m) => {
    const mine = m.value(own)
    const theirs = peers.map((p) => m.value(p))
    if (m.ranked === false) return { measure: m, own: mine, peers: theirs, rank: null, of: 0, standing: 'reference' as const, bestPeer: null }
    const known = [mine, ...theirs].filter((v): v is number => v != null && Number.isFinite(v))
    const better = (a: number, b: number) => (m.better === 'higher' ? a > b : a < b)
    let rank: number | null = null
    let standing: Standing = 'unknown'
    if (mine != null && known.length >= 2) {
      rank = 1 + known.filter((v) => better(v, mine)).length
      const n = known.length
      standing = rank === 1 || rank <= Math.ceil(n / 3) ? 'ahead' : rank > n - Math.ceil(n / 3) ? 'behind' : 'middle'
      if (known.every((v) => v === mine)) standing = 'middle'
    }
    let bestPeer: number | null = null
    theirs.forEach((v, i) => {
      if (v == null) return
      if (mine != null && !better(v, mine)) return
      if (bestPeer == null || better(v, theirs[bestPeer] as number)) bestPeer = i
    })
    return { measure: m, own: mine, peers: theirs, rank, of: known.length, standing, bestPeer }
  })
}

const logPop = (m: MetroStat) => Math.log(Math.max(1, m.population))

/**
 * The metros most like this one: similar size, white-collar share and pay. Ties go to the larger metro. Metros without
 * population or pay are skipped.
 */
export function pickPeers(own: MetroStat, all: MetroStat[], n = 5): MetroStat[] {
  const p0 = logPop(own)
  const pay0 = own.payMed ?? null
  const wc0 = own.wcShare ?? null
  return all
    .filter((m) => m.cbsa !== own.cbsa && m.population > 0)
    .map((m) => {
      let d = Math.abs(logPop(m) - p0)
      if (pay0 && m.payMed) d += 2 * Math.abs(m.payMed / pay0 - 1)
      else d += 0.5
      if (wc0 != null && m.wcShare != null) d += 3 * Math.abs(m.wcShare - wc0)
      else d += 0.3
      return { m, d }
    })
    .sort((a, b) => a.d - b.d || b.m.population - a.m.population)
    .slice(0, n)
    .map((x) => x.m)
}

export const MAX_METRO_PEERS = 8

/** The organization's chosen peers (Institution.profile.metroPeers): known metros only, never its own, no repeats, at most eight. */
export function validPeers(list: unknown, known: Set<string>, own: string | null): string[] {
  if (!Array.isArray(list)) return []
  return [...new Set(list.filter((s): s is string => typeof s === 'string' && /^\d{5}$/.test(s) && known.has(s) && s !== own))].slice(0, MAX_METRO_PEERS)
}

export interface Action {
  /** The figure behind it, for the event and the anchor. */
  key: string
  control: Control
  text: string
  /** A peer's example to copy, with its source. */
  example?: { label: string; url: string }
}

const short = (m: MetroStat) => m.name.split(/[-/]/)[0].trim()

/**
 * What the organization could do differently: one line per figure it trails its peers on and can move, each naming the peer
 * that does better and, where we have one, the program or initiative it runs. Figures only the state can move become an ask to
 * make of the state. Market figures give no action.
 */
export function actionsFor(own: PeerArea, peers: PeerArea[], rows: CompareRow[]): Action[] {
  const out: Action[] = []
  const behind = (key: string) => rows.find((r) => r.measure.key === key && (r.standing === 'behind' || r.standing === 'middle') && r.bestPeer != null)
  const peerOf = (r: CompareRow) => peers[r.bestPeer as number]

  const rel = behind('relocate')
  if (rel) {
    const p = peerOf(rel)
    const prog = p.programs.find((x) => x.status !== 'closed')
    if (prog) out.push({ key: 'relocate', control: 'yours', text: `${short(p.stat)} recruits people to move with ${prog.name}: ${prog.pays}. A local foundation, employer group or the city can fund an offer like it.`, example: { label: prog.name, url: prog.url } })
  }
  const talent = behind('talentInit')
  if (talent) {
    const p = peerOf(talent)
    const i = localOnly(p).filter((x) => x.kind === 'TALENT_ATTRACTION').sort((a, b) => (b.dollars ?? 0) - (a.dollars ?? 0))[0]
    if (i) out.push({ key: 'talentInit', control: 'yours', text: `${short(p.stat)} runs ${i.name}${i.dollars ? ` (${money(i.dollars)})` : ''}. Consider a talent attraction effort with your chamber or city.`, example: { label: i.name, url: i.sourceUrl } })
  }
  const retrain = behind('retrainInit')
  if (retrain) {
    const p = peerOf(retrain)
    const i = localOnly(p).filter((x) => RETRAIN_KINDS.has(x.kind)).sort((a, b) => (b.dollars ?? 0) - (a.dollars ?? 0))[0]
    if (i) out.push({ key: 'retrainInit', control: 'yours', text: `${short(p.stat)} has ${i.name}${i.dollars ? ` (${money(i.dollars)})` : ''}. Ask your largest employers to co-fund retraining like it.`, example: { label: i.name, url: i.sourceUrl } })
  }
  const ajc = behind('ajc')
  if (ajc && ajc.own != null) {
    const p = peerOf(ajc)
    out.push({ key: 'ajc', control: 'yours', text: `${short(p.stat)} has ${(ajc.peers[ajc.bestPeer as number] as number).toFixed(1)} American Job Centers per 100,000 workers; you have ${ajc.own.toFixed(1)}. Affiliate sites in libraries and colleges add access without a new building.` })
  }
  const dollars = behind('localDollars')
  if (dollars) {
    const p = peerOf(dollars)
    const i = localOnly(p).filter((x) => x.dollars).sort((a, b) => (b.dollars ?? 0) - (a.dollars ?? 0))[0]
    if (i) out.push({ key: 'localDollars', control: 'yours', text: `${short(p.stat)} put ${money(i.dollars as number)} into ${i.name}. Name a local sponsor (city, county, employer or foundation) for a fund of your own.`, example: { label: i.name, url: i.sourceUrl } })
  }
  // Data center projects: where one is near, the ask is a community benefits agreement; where only a peer has one, the same ask
  // is ready for when one is proposed here.
  const dcPeer = peers.find((p) => p.dataCenters.length > 0)
  if (own.dataCenters.length > 0) {
    const s = own.dataCenters[0]
    out.push({ key: 'dataCenters', control: 'partly', text: `${own.dataCenters.length === 1 ? 'A data center project is' : `${own.dataCenters.length} data center projects are`} in the news in your area. Ask for a community benefits agreement: local hiring, training money and a pipeline from your job centers.`, example: { label: s.title, url: s.url } })
  } else if (dcPeer) {
    const s = dcPeer.dataCenters[0]
    out.push({ key: 'dataCenters', control: 'partly', text: `${short(dcPeer.stat)} has data center projects in the news. When one is proposed near you, ask for a community benefits agreement with local hiring and training money.`, example: { label: s.title, url: s.url } })
  }
  // Business incentives: a kind of local program a peer runs and the organization's city and county do not.
  if (own.incentives?.localResearched) {
    const have = new Set(liveIncentives(own.incentives.local).map((i) => i.kind))
    const seenKinds = new Set<string>()
    for (const p of peers) {
      if (!p.incentives?.localResearched) continue
      for (const i of liveIncentives(p.incentives.local)) {
        if (have.has(i.kind) || seenKinds.has(i.kind) || i.kind === 'OTHER' || !i.url) continue
        seenKinds.add(i.kind)
        out.push({ key: `incentive-${i.kind}`, control: 'yours', text: `${short(p.stat)} offers ${i.name}${i.gives ? `: ${i.gives.replace(/\.$/, '')}` : ''}. Your city, county and regional partners list no ${INCENTIVE_KIND_LABEL[i.kind]}.`, example: { label: i.name as string, url: i.url } })
        if (seenKinds.size >= 2) break
      }
      if (seenKinds.size >= 2) break
    }
  }
  // Place research: a kind of program a peer has and the organization's area does not (AI money or talent, sponsored AI training,
  // small business incentives, AI courses at colleges).
  if (own.places?.localResearched) {
    const cov: Record<string, PlaceCategory[]> = { aiLocal: ['AI_FUNDING', 'AI_TALENT'], aiSponsored: ['AI_RETRAINING'], smallBiz: ['SMALL_BUSINESS'], aiColleges: ['AI_RETRAINING'] }
    const kinds: { key: string; pick: (xs: PlaceProgram[]) => PlaceProgram[]; say: (peer: string, p: PlaceProgram) => string }[] = [
      { key: 'aiLocal', pick: (xs) => livePlaces(xs, ['AI_FUNDING', 'AI_TALENT']).filter((p) => p.sponsorType !== 'FEDERAL'), say: (peer, p) => `${peer} has ${p.name}${p.gives ? `: ${p.gives.replace(/\.$/, '')}` : ''}. Your area lists no local AI fund or AI talent program; your city, chamber or a foundation could sponsor one.` },
      { key: 'aiSponsored', pick: sponsoredAiTraining, say: (peer, p) => `${peer} has ${p.name}${p.gives ? `: ${p.gives.replace(/\.$/, '')}` : ''}. Ask your largest employers or a foundation to pay for AI training for professionals like it.` },
      { key: 'smallBiz', pick: (xs) => livePlaces(xs, ['SMALL_BUSINESS']), say: (peer, p) => `${peer} offers ${p.name}${p.gives ? `: ${p.gives.replace(/\.$/, '')}` : ''}. Your area lists no small business incentive; laid-off professionals who start a business need one.` },
      { key: 'aiColleges', pick: (xs) => livePlaces(xs, ['AI_RETRAINING']).filter(isCollege), say: (peer, p) => `${peer}'s colleges run ${p.name}. Ask your community college for an AI course for working adults you can pay for with training money.` },
    ]
    for (const k of kinds) {
      if (!covers(own, cov[k.key]) || k.pick(own.places.local).length) continue
      const p = peers.find((x) => covers(x, cov[k.key]) && k.pick((x.places as NonNullable<PeerArea['places']>).local).length)
      if (!p) continue
      const prog = [...k.pick((p.places as NonNullable<PeerArea['places']>).local)].sort((a, b) => Number(b.verified) - Number(a.verified) || (b.dollars ?? 0) - (a.dollars ?? 0))[0]
      out.push({ key: `place-${k.key}`, control: 'yours', text: k.say(short(p.stat), prog), example: { label: prog.name, url: prog.url } })
    }
  }
  const flex = behind('openings')
  if (flex && flex.standing === 'behind') {
    out.push({ key: 'openings', control: 'partly', text: `Fewer professional openings per worker than ${short(peerOf(flex).stat)}. Bring your member employers' openings onto the job board, so your people see them first.` })
  }
  const sp = behind('statePrograms')
  if (sp && sp.own != null) {
    const p = peerOf(sp)
    out.push({ key: 'statePrograms', control: 'state', text: `${p.stat.st} offers ${sp.peers[sp.bestPeer as number]} open programs for laid-off workers; ${own.stat.st} offers ${sp.own}. Ask your state for the programs it lacks, with the open grants below as a way to pay for them.` })
  }
  const dw = behind('dwEmp')
  if (dw && dw.own != null && peerOf(dw).stat.st !== own.stat.st) {
    const p = peerOf(dw)
    out.push({ key: 'dwEmp', control: 'partly', text: `In ${p.stat.st}, ${pct0(dw.peers[dw.bestPeer as number] as number)} of dislocated workers in WIOA had a job two quarters after exit; in ${own.stat.st}, ${pct0(dw.own)}. Compare their training providers and employer partnerships with yours.` })
  }
  return out
}

/** Words that tie a grant or RFP to the benefits compared here: attraction, retraining, workforce, broadband, housing, child care. */
const BENEFIT_WORDS = /workforce|work force|employment|job|career|retrain|reskill|upskill|apprentice|training|talent|attract|reloca|economic development|small business|entrepreneur|broadband|digital|child ?care|housing|data cent|community benefit|dislocated|wioa|re-?entry|youth/i

export function isBenefitRelated(title: string, agency?: string | null): boolean {
  return BENEFIT_WORDS.test(title) || (!!agency && /labor|commerce|economic development|workforce/i.test(agency))
}

/** The topic a grant or RFP serves, for grouping. */
export function benefitTopic(title: string): TopicKey {
  const t = title.toLowerCase()
  if (/reloca|talent|attract|remote worker/.test(t)) return 'talent'
  if (/economic development|small business|entrepreneur|broadband|digital|data cent|infrastructure|business/.test(t)) return 'business'
  if (/retrain|reskill|upskill|apprentice|training|dislocated|wioa|re-?entry|career/.test(t)) return 'retraining'
  return 'reinvest'
}

/** New at the peers since a date: initiatives and data center projects, newest and largest first. */
export function newAtPeers(peers: PeerArea[], since: Date, limit = 8): { peer: string; item: PeerInitiative | PeerSignal; kind: 'initiative' | 'dataCenter' }[] {
  const t = since.getTime()
  const out: { peer: string; item: PeerInitiative | PeerSignal; kind: 'initiative' | 'dataCenter'; dollars: number; at: number }[] = []
  for (const p of peers) {
    for (const i of p.initiatives) if (Date.parse(i.foundAt) >= t) out.push({ peer: i.level === 'STATE' ? `${i.state} (state)` : short(p.stat), item: i, kind: 'initiative', dollars: i.dollars ?? 0, at: Date.parse(i.foundAt) })
    for (const s of p.dataCenters) if (Date.parse(s.foundAt) >= t) out.push({ peer: short(p.stat), item: s, kind: 'dataCenter', dollars: 0, at: Date.parse(s.foundAt) })
  }
  const seen = new Set<string>()
  return out
    .sort((a, b) => b.dollars - a.dollars || b.at - a.at)
    .filter((x) => { const k = 'url' in x.item ? x.item.url : x.item.sourceUrl + x.item.name; if (seen.has(k)) return false; seen.add(k); return true })
    .slice(0, limit)
    .map(({ peer, item, kind }) => ({ peer, item, kind }))
}

export const fmtMoney = money
export const shortName = short
