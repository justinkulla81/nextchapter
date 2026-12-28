import { normalizeOrgName } from '@/lib/text/org-name-match'

/**
 * A state republishes a changed notice as a new line with a status word on the employer's name: "UPDATE 2 - Artisans Inc.",
 * "Artisans Inc. - Revision 2", "*Updated* Revvity", "*RESCINDED* Hendall Inc.", "AeroFarms Inc. - Rescinded". Read as filed, one
 * 46-person closure counted as five layoffs and 230 workers, every "UPDATE 2" employer in Wisconsin shared one page, and withdrawn
 * layoffs showed as live (found 2026-12-24). Pure: strips the status word, and says which filings a later one replaced or withdrew.
 */

const WORD = String.raw`(?:updated?|amended|revised|corrected|rescinded|withdrawn)`
// "*Updated* Acme" in any case; a bare "UPDATE 2 - Acme" only in capitals, so a company called "Updated Kitchens" keeps its name.
const STARRED = new RegExp(String.raw`^\s*\*\s*(${WORD})\s*\*\s*`, 'i')
const PREFIX = /^\s*(UPDATE|RESCINDED|AMENDED|REVISED)(?:\s+(\d{1,2}))?(?:\s*[-–—:]\s*|\s+)(?=\S)/
const ONLY_RESCINDED = /^\s*WARN\s+rescinded\b/i
const SUFFIX = /\s*(?:[-–—]\s*|\s)\(?(revision\s+(\d{1,2})|revised|rescinded|rescission|updated)(?:\s+(?:january|february|march|april|may|june|july|august|september|october|november|december)\s+\d{4})?\)?(?:\s*\(?\d{1,2}\/\d{1,2}\/\d{2,4}\)?)?\s*$/i
const DASH_UPDATE = /\s+[-–—]\s*update(?:\s+(\d{1,2}))?\s*$/i
/** Wisconsin's remark after the name: "TJ Hale * The company attempted to submit a layoff notice …". */
const REMARK = /\s\*\s+\S.{19,}$/

export interface FilingStatus {
  /** The employer's name without the status word; empty when the filing names no employer ("WARN Rescinded – May 1, 2026"). */
  name: string
  kind: 'original' | 'revised' | 'rescinded'
  /** The revision's number when the state gives one; 0 for an original filing. */
  revision: number | null
}

export function readFilingStatus(raw: string): FilingStatus {
  let name = raw.replace(/\s+/g, ' ').trim()
  if (ONLY_RESCINDED.test(name)) return { name: '', kind: 'rescinded', revision: null }
  let word: string | null = null
  let number: string | undefined
  const take = (re: RegExp, w: (m: RegExpMatchArray) => string, n?: (m: RegExpMatchArray) => string | undefined) => {
    const m = name.match(re)
    if (!m) return
    const rest = name.replace(re, '').trim()
    if (rest.length < 2) return
    name = rest
    word ??= w(m)
    number ??= n?.(m)
  }
  take(REMARK, () => '')
  if (word === '') word = null
  take(STARRED, (m) => m[1])
  take(PREFIX, (m) => m[1], (m) => m[2])
  take(DASH_UPDATE, () => 'update', (m) => m[1])
  take(SUFFIX, (m) => m[1], (m) => m[2])
  if (!word) return { name, kind: 'original', revision: 0 }
  return { name, kind: /^(?:resc|with)/i.test(word) ? 'rescinded' : 'revised', revision: number ? Number(number) : null }
}

/** The employer as named, without the status word. A filing that names no employer keeps its text. */
export const withoutFilingStatus = (raw: string): string => readFilingStatus(raw).name || raw

export interface FilingRow {
  id: string
  state: string | null
  employer: string
  noticeDate: Date | null
  effectiveDate: Date | null
  employees: number | null
  county: string | null
  address: string | null
  fetchedAt: Date
}

const YEAR_MS = 366 * 86_400_000
const same = (a: Date | null, b: Date | null) => !!a && !!b && a.getTime() === b.getTime()
const key = (s: string | null) => (s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '')

/**
 * The filings to take off the record: each one a later revision of the same layoff replaced, and each one withdrawn (with the notice it
 * withdrew). The same layoff means the same employer, state and place within a year, and the same effective date or headcount (or an
 * original that gave neither); numbered revisions are one chain. Anything less certain stays: two real layoffs are never merged.
 */
export function retiredFilings(rows: FilingRow[]): { id: string; reason: string }[] {
  const groups = new Map<string, (FilingRow & { s: FilingStatus; at: number })[]>()
  const out = new Map<string, string>()
  for (const r of rows) {
    const s = readFilingStatus(r.employer)
    if (s.kind === 'rescinded') out.set(r.id, 'Rescinded by the employer (state filing)')
    if (!s.name || !r.noticeDate) continue
    const k = [r.state, key(normalizeOrgName(s.name)), key(r.address ?? r.county)].join('|')
    groups.set(k, [...(groups.get(k) ?? []), { ...r, s, at: r.noticeDate.getTime() }])
  }
  for (const group of groups.values()) {
    for (const later of group) {
      if (later.s.kind === 'original') continue
      for (const o of group) {
        if (o.id === later.id || out.has(o.id) || o.s.kind === 'rescinded') continue
        if (Math.abs(later.at - o.at) > YEAR_MS) continue
        const facts = same(o.effectiveDate, later.effectiveDate) || (o.employees != null && o.employees === later.employees)
        if (later.s.kind === 'rescinded') {
          if (o.at <= later.at && (facts || o.at === later.at)) out.set(o.id, `Rescinded by the employer: see ${later.id}`)
          continue
        }
        const chain = o.s.kind === 'revised' && o.s.revision !== null && later.s.revision !== null
        // An original filed after the revision is a new layoff.
        if (o.s.kind === 'original' && o.at > later.at) continue
        const byNumber = chain ? later.s.revision! - o.s.revision! : 0
        const newer = byNumber || later.at - o.at || (o.s.kind === 'original' ? 1 : 0) || later.fetchedAt.getTime() - o.fetchedAt.getTime() || (later.id > o.id ? 1 : -1)
        if (newer <= 0) continue
        if (chain || facts || (o.employees == null && !o.effectiveDate)) out.set(o.id, `Replaced by a later revision: ${later.id}`)
      }
    }
  }
  return [...out].map(([id, reason]) => ({ id, reason }))
}
