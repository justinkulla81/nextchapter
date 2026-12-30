// What /after-a-layoff shows someone for the company that let them go. Pure and client-safe.

export interface HiringEmployer { name: string; href: string; openNow: number }
export interface CompanySuggestion { slug: string; name: string }

export type LetGoState =
  | { status: 'ask'; error?: string }
  /** A company we hold no line of work for: they pick one instead. */
  | { status: 'unknown'; typed: string; error?: string }
  | {
      status: 'found'
      /** The company, by the name we hold for it; null when they picked a line of work instead. Never the visitor's own text. */
      company: CompanySuggestion | null
      industry: string
      /** The visitor's state when enough of these employers hire there; null = the whole country. */
      stateName: string | null
      /** Employers in this line of work with 25 or more open jobs (in the state, when there is one). */
      total: number
      employers: HiringEmployer[]
    }

export interface EmployerRow { name: string; cn: string; id: string; openNow: number; here: boolean; laidOff: boolean }

export const SHOWN = 8

/** Job boards and hiring software that show up as an "employer" because jobs are posted under their name, and names that read as a word. */
const NOT_EMPLOYERS = new Set(['remote', 'bamboohr', 'archinect', 'trinzic', 'yo ai labs', 'gist', 'work at home', 'covista'])

/** Brands of one company, so they are never shown side by side or to the people that company let go. Add a line when one shows up. */
const SAME_OWNER = [['comcast', 'xfinity', 'nbcuniversal'], ['charter communications', 'spectrum'], ['google', 'alphabet', 'youtube'], ['meta', 'facebook', 'instagram', 'whatsapp'], ['microsoft', 'linkedin', 'github'], ['citi', 'citigroup', 'citibank'], ['hp', 'hewlett packard'],
  ['gap', 'old navy'], ['vf', 'vans', 'north face', 'timberland'], ['deckers outdoor', 'hoka', 'ugg'], ['capri holdings', 'michael kors'], ['tapestry', 'coach', 'kate spade'],
  ['pvh', 'calvin klein', 'tommy hilfiger', 'tommy hilfiger bv'], ['nike', 'converse'], ['kering', 'gucci']]

/** Names our records hold in the wrong case. */
const SPELLING: Record<string, string> = { 'at&t': 'AT&T', ubs: 'UBS', hp: 'HP', pnc: 'PNC', tiktok: 'TikTok', 'cisco systems': 'Cisco', 'home depot': 'Home Depot', carters: 'Carter’s' }

/** The name as people say it: no "Inc.", and right-cased. */
export function shownName(name: string, cn: string): string {
  return SPELLING[cn] ?? name.replace(/,?\s+(inc|llc|corp|corporation|ltd)\.?$/i, '')
}

/** One employer under two spellings ("cisco" and "cisco systems", "disney" and "walt disney"), or two brands of one company. */
export function sameCompany(a: string, b: string): boolean {
  if (a === b || SAME_OWNER.some((g) => g.includes(a) && g.includes(b))) return true
  const [short, long] = a.length <= b.length ? [a, b] : [b, a]
  return short.length >= 3 && (long.startsWith(`${short} `) || (short.length >= 5 && long.endsWith(` ${short}`)))
}

/**
 * The employers to show: hiring in the visitor's state first, then ones people know, then ones with no layoff on our record this past
 * year, then the most open jobs. The layoff record only orders the list; it is not complete enough to state about a named employer.
 */
export function chooseEmployers(rows: EmployerRow[], self: string | null, isKnown: (name: string) => boolean): EmployerRow[] {
  const sorted = rows
    .filter((r) => !NOT_EMPLOYERS.has(r.cn) && !(self && sameCompany(r.cn, self)))
    .map((r) => ({ r, known: isKnown(r.name) }))
    .sort((a, b) => Number(b.r.here) - Number(a.r.here) || Number(b.known) - Number(a.known) || Number(a.r.laidOff) - Number(b.r.laidOff) || b.r.openNow - a.r.openNow)
  const out: EmployerRow[] = []
  for (const { r } of sorted) {
    if (out.some((o) => sameCompany(o.cn, r.cn))) continue
    out.push(r)
    if (out.length === SHOWN) break
  }
  return out
}
