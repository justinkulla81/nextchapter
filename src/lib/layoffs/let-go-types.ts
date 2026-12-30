// What /after-a-layoff asks someone who was let go, and what it answers. Pure and client-safe.

export interface CompanySuggestion { slug: string; name: string }

export type LetGoState =
  /** The two questions. `company` and `title` are what the fields open with. */
  | { status: 'ask'; company: string; title: string; error?: string }
  /** The jobs we found for them; the email comes next, then the job search with this filled in. */
  | {
      status: 'found'
      title: string
      /** The company they named, when the search is narrowed to companies like it; null = every company. */
      company: CompanySuggestion | null
      /** Open jobs that match. Null when the count did not load: the page then says no number. */
      total: number | null
      totalCapped: boolean
    }

/** Fewer jobs than this at companies like theirs and we search every company instead. */
export const MIN_ALIKE = 5

export interface EmployerRow { name: string; cn: string }

/** Job boards and hiring software that show up as an "employer" because jobs are posted under their name, and names that read as a word. */
const NOT_EMPLOYERS = new Set(['remote', 'bamboohr', 'archinect', 'trinzic', 'yo ai labs', 'gist', 'work at home', 'covista'])

/** Brands of one company, so the people it let go are not sent back to it. Add a line when one shows up. */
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

/** The employers to search for someone let go by `self`: never that company, its brands, or a job board posing as an employer. */
export function employersLike(rows: EmployerRow[], self: string): string[] {
  return rows.filter((r) => !NOT_EMPLOYERS.has(r.cn) && !sameCompany(r.cn, self)).map((r) => r.name)
}

/** A job title as search words: "Sr. Manager, Marketing (Remote)" → "Sr. Manager Marketing Remote". The search matches each word as typed. */
export function titleWords(typed: string): string {
  return typed.replace(/[,;:()[\]|/\\–—"“”]+|\s-\s/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80)
}

/** The job search, filled in. `from` keeps where they came from, for the sign-up button there; `saved` says what happened to their email. */
export function jobSearchHref(o: { title: string; like: string | null; from: string; saved: 'emailed' | 'yes' }): string {
  return `/jobs?${new URLSearchParams({ q: o.title, ...(o.like ? { like: o.like } : {}), from: o.from, saved: o.saved })}`
}

/** The source of someone who came from /after-a-layoff, off an address; null for anything else. */
export function afterLayoffFrom(from: string | null | undefined): string | null {
  return /^after-a-layoff(:[a-z0-9_-]{1,60})?$/.exec(from ?? '')?.[0] ?? null
}
