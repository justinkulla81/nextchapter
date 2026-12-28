import { STATE_NAMES } from '@/lib/workforce/places'
import { normalizeOrgName } from '@/lib/text/org-name-match'

/**
 * Which IRS Exempt Organizations Business Master File rows are local chambers of commerce (2026-12-21, owner-approved chamber
 * prospect list). The candidates are NTEE S41 (chambers of commerce and business leagues) and 501(c)(6) organizations with
 * "chamber" in the name. S41 is mostly trade and professional associations, so a row is kept only when its name says it is a
 * chamber, a board of trade, or a metro business partnership ("Greater Cleveland Partnership"). National bodies, foreign and
 * bilateral chambers ("American-Italian Chamber"), junior chambers, chamber music groups and chamber foundations are left out.
 * Pure: the monthly refresh (src/lib/chambers/refresh.ts) and the tests call it.
 */

const CHAMBER_NAME = /\bCHAMBERS?\b|\bBOARD OF TRADE\b|\bCOMMERCE (ASSOCIATION|COUNCIL|CLUB)\b/
const METRO_PARTNERSHIP = /^(THE )?(GREATER|METRO(POLITAN)?)\b.*\b(PARTNERSHIP|BUSINESS (ALLIANCE|COUNCIL|PARTNERSHIP))\b|\bREGIONAL BUSINESS (ALLIANCE|COUNCIL|PARTNERSHIP)\b|^PARTNERSHIP FOR NEW YORK CITY\b/
const NOT_A_CHAMBER = new RegExp(
  [
    'CHAMBER (MUSIC|PLAYERS|ORCHESTRA|CHOIR|CHORUS|SINGERS|ENSEMBLE|OPERA|SYMPHONY|SOCIETY|SERIES|ARTS|THEAT)',
    'ORCHESTRA', '\\bMUSIC', 'CHORAL', 'QUARTET', 'SYMPHON', 'BAROQUE', 'PHILHARMONIC',
    'JUNIOR CHAMBER', 'JAYCEE', '\\bJCI\\b',
    'FOUNDATION', 'SCHOLARSHIP', '\\bFUND\\b', '\\bTRUST\\b', '\\bPAC\\b', 'POLITICAL', 'ACTION COMMITTEE', 'BENEFIT', 'INSURANCE',
    'HYPERBARIC', 'CHURCH', 'MINISTR', 'COLLEGE', 'UNIVERSITY', 'STUDENT', '\\bYOUNG\\b',
    // a chamber's side bodies: its executives' association, buying group, legal arm, building company
    // national advocacy groups that call themselves a chamber
    'DIGITAL COMMERCE', 'CHAMBER OF PROGRESS', 'ENERGY AND COMMERCE', 'CONNECTED COMMERCE',
    'EXECUTIVES', 'PURCHASING', 'LITIGATION', 'LEGAL', 'HOLDING', 'PROPER ?TY', 'INSTITUTE', 'BUILDING CORP',
    // national bodies
    '\\bNATIONAL\\b', 'UNITED STATES', '\\bU ?S\\b CHAMBER', '\\bUSA?\\b', 'OF AMERICA', '\\bAMERICAS\\b', 'INTERNATIONAL', 'WORLD', 'GLOBAL',
  ].join('|'),
)

/** Nationality words that make a chamber foreign or bilateral ("Italian American", "American-Japan") unless its name is clearly local. */
const NATIONALITY = /\b(AFGHAN|ALBANIAN|ARAB|ARGENTIN|ARMENIAN|AUSTRALIAN|AUSTRIAN|BELGIAN|BRAZIL|BRITISH|BULGARIAN|CANADIAN|CHILE|CHINA|CHINESE|COLOMBIA|CROATIAN|CUBAN|CZECH|DANISH|DOMINICAN|DUTCH|ECUADOR|EGYPT|ESTONIA|ETHIOPIAN|FILIPINO|PHILIPPINE|FINNISH|FRENCH|FRANCE|GERMAN|GREEK|HELLENIC|GUATEMALA|HAITIAN|HONDURAN|HUNGARIAN|INDIA|INDO|IRISH|IRELAND|ISRAEL|ITALIAN|ITALY|JAMAICA|JAPAN|KOREA|LEBANESE|LITHUANIA|MEXICAN|MEXICO|NIGERIA|NORWEG|PAKISTAN|PERU|POLISH|POLAND|PORTUG|PUERTO RIC|ROMANIA|RUSSIA|SALVADOR|SCANDINAVIA|SCOT|SPAIN|SPANISH|SWEDISH|SWISS|TAIWAN|THAI|TURKISH|TURK|UKRAIN|VENEZUELA|VIETNAM|BRITAIN|KINGDOM|EUROPEAN|ASIA PACIFIC|LATIN AMERICA|CARIBBEAN|AFRICA(?! ?AMERICAN))/
const LOCAL_QUALIFIER = /\b(GREATER|COUNTY|PARISH|VALLEY|BAY AREA|METRO|AREA|REGION(AL)?|CITY OF|BOROUGH|DISTRICT)\b/

export interface IrsRow {
  EIN: string
  NAME: string
  CITY: string
  STATE: string
  ZIP: string
  SUBSECTION: string
  NTEE_CD: string
  STATUS: string
  REVENUE_AMT: string
  INCOME_AMT: string
  ASSET_AMT: string
  RULING: string
  TAX_PERIOD: string
}

export type ChamberScope = 'LOCAL' | 'STATE'

/** Whether a name reads as a local chamber of commerce; `city` lets a nationality chamber named for its own town through. */
export function isLocalChamberName(name: string, city = '', state = ''): boolean {
  const n = name.toUpperCase().replace(/[.,'’]/g, '').replace(/[-/]/g, ' ').replace(/\s+/g, ' ').trim()
  if (!(CHAMBER_NAME.test(n) || METRO_PARTNERSHIP.test(n))) return false
  if (NOT_A_CHAMBER.test(n)) return false
  if (NATIONALITY.test(n)) {
    const c = city.toUpperCase().trim()
    const stateName = (STATE_NAMES[state] ?? '').toUpperCase()
    const local = LOCAL_QUALIFIER.test(n) || (c.length > 3 && n.includes(c)) || (stateName && n.includes(stateName))
    if (!local) return false
  }
  return true
}

/** A statewide chamber ("Kentucky Chamber of Commerce", "Texas State Chamber") rather than a town's or a metro's. */
export function chamberScope(name: string, state: string): ChamberScope {
  const n = name.toUpperCase().replace(/[.,'’]/g, '').replace(/\s+/g, ' ').trim().replace(/^THE /, '').replace(/ (INC|INCORPORATED)$/, '')
  const st = (STATE_NAMES[state] ?? '').toUpperCase()
  if (!st) return 'LOCAL'
  const tail = '( (AND|&) (INDUSTRY|ASSOCIATED INDUSTRIES))?'
  return new RegExp(`^${st}( STATE)? (CHAMBER( OF (COMMERCE|BUSINESS))?|BUSINESS COUNCIL|ASSOCIATION OF BUSINESS)${tail}$|^(STATE )?CHAMBER OF COMMERCE OF ${st}$`).test(n) ? 'STATE' : 'LOCAL'
}

/** An IRS row is a candidate (S41, or a 501(c)(6) named chamber), in good standing, and passes the name test. */
export function isChamberRow(r: Pick<IrsRow, 'NAME' | 'CITY' | 'STATE' | 'SUBSECTION' | 'NTEE_CD' | 'STATUS'>): boolean {
  if (r.STATUS !== '01') return false
  if (!(r.STATE in STATE_NAMES)) return false
  const ntee = (r.NTEE_CD ?? '').toUpperCase()
  const candidate = ntee.startsWith('S41') || r.SUBSECTION === '06'
  if (!candidate) return false
  // A 501(c)(3) under S41 is a chamber's charity arm; the chamber itself files as a (c)(6).
  if (r.SUBSECTION === '03') return false
  return isLocalChamberName(r.NAME, r.CITY, r.STATE)
}

/**
 * The key two records of one chamber share: the normalized name without the words chambers name themselves with in different
 * ways ("Greater", "Area", "of Commerce", "Inc"). Compared within a state.
 */
export function chamberKey(name: string): string {
  const STOP = new Set(['the', 'of', 'and', '&', 'inc', 'commerce', 'area', 'greater', 'chamber', 'chambers', 'cc', 'coc', 'regional', 'region'])
  return normalizeOrgName(name).split(' ').map((w) => (w === 'metropolitan' ? 'metro' : w)).filter((w) => w && !STOP.has(w)).join(' ')
}

const num = (s: string | undefined): number | null => {
  const v = Number(s)
  return s != null && s.trim() !== '' && Number.isFinite(v) ? v : null
}

export interface IrsChamber {
  ein: string
  name: string
  city: string | null
  state: string
  zip: string | null
  ntee: string | null
  subsection: string
  revenue: number | null
  income: number | null
  assets: number | null
  rulingDate: string | null
  taxPeriod: string | null
  scope: ChamberScope
}

const SMALL = new Set(['of', 'and', 'for', 'the', 'in', 'to', 'at', 'on'])
export function titleCase(s: string): string {
  return s
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .map((w, i) => (SMALL.has(w) && i ? w : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(' ')
    .replace(/\b(Inc|Llc)\b/g, (m) => m.toUpperCase())
}

export function toChamber(r: IrsRow): IrsChamber {
  const zip = (r.ZIP ?? '').slice(0, 5)
  return {
    ein: r.EIN,
    name: titleCase(r.NAME),
    city: r.CITY ? titleCase(r.CITY) : null,
    state: r.STATE,
    zip: /^\d{5}$/.test(zip) ? zip : null,
    ntee: r.NTEE_CD || null,
    subsection: r.SUBSECTION,
    revenue: num(r.REVENUE_AMT),
    income: num(r.INCOME_AMT),
    assets: num(r.ASSET_AMT),
    rulingDate: /^\d{6}$/.test(r.RULING ?? '') ? r.RULING : null,
    taxPeriod: r.TAX_PERIOD || null,
    scope: chamberScope(r.NAME, r.STATE),
  }
}

/** One record per chamber: rows sharing a chamber key in one town (a chamber and its renamed twin) keep the one with the most income. */
export function dedupeChambers(rows: IrsChamber[]): IrsChamber[] {
  const best = new Map<string, IrsChamber>()
  const size = (c: IrsChamber) => Math.max(c.revenue ?? 0, c.income ?? 0)
  for (const c of rows) {
    const k = `${c.state}|${(c.city ?? '').toLowerCase()}|${chamberKey(c.name) || c.ein}`
    const had = best.get(k)
    if (!had || size(c) > size(had)) best.set(k, c)
  }
  return [...best.values()]
}
