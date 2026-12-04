import { cleanContact } from '@/lib/crm/rfp-contacts-core'

// Pure parts of the local workforce initiatives research (./initiatives.ts): what the model returns and how it is checked, when two
// rows are the same initiative, and the score that ranks them in the CRM's "Workforce opportunities" pipeline.
//
// Version 2 (owner feedback 2026-12-03): rank by what can actually be acted on. Who is really pushing it and can we reach them;
// money NextChapter or a partner can reach (an open application or RFP, a grantee's budget to spend), not money already awarded to
// someone else; white-collar and displaced-worker fit; local need (layoffs, data centers, AI worry); and mid-size communities first.

export const RESEARCH_VERSION = 2

export const KINDS = ['MAYOR', 'GOVERNOR', 'EMPLOYER_RETRAINING', 'WHITE_COLLAR_RETRAINING', 'TALENT_ATTRACTION', 'OTHER'] as const
export type InitiativeKind = (typeof KINDS)[number]
export const KIND_LABELS: Record<InitiativeKind, string> = {
  MAYOR: "Mayor's initiative",
  GOVERNOR: "Governor's initiative",
  EMPLOYER_RETRAINING: 'Employer retraining',
  WHITE_COLLAR_RETRAINING: 'White-collar retraining',
  TALENT_ATTRACTION: 'Attracting professionals',
  OTHER: 'Other workforce initiative',
}
const AUDIENCES = ['WHITE_COLLAR', 'BLUE_COLLAR', 'BOTH'] as const
const STATUSES = ['ACTIVE', 'ANNOUNCED', 'ENDED', 'UNKNOWN'] as const
const LEVELS = ['STATE', 'LOCAL', 'EMPLOYER'] as const
export const MONEY_KINDS = ['OPEN_APPLICATION', 'PROCUREMENT', 'PARTNER_SPEND', 'BUDGET', 'AWARDED', 'NONE'] as const
export type MoneyKind = (typeof MONEY_KINDS)[number]
export const MONEY_LABELS: Record<MoneyKind, string> = {
  OPEN_APPLICATION: 'Open to apply',
  PROCUREMENT: 'RFP or vendor buy',
  PARTNER_SPEND: 'A grantee has it to spend',
  BUDGET: 'Budgeted, not yet spent',
  AWARDED: 'Already awarded',
  NONE: 'No money attached',
}
const ORG_KINDS = ['GOVERNMENT', 'NONPROFIT', 'FUNDER', 'EMPLOYER', 'EDUCATION', 'OTHER'] as const
export type OrgKind = (typeof ORG_KINDS)[number]
const ROLES = ['CHAMPION', 'PROGRAM', 'FUNDER', 'PARTNER'] as const
export const ROLE_LABELS: Record<(typeof ROLES)[number], string> = { CHAMPION: 'Driving it', PROGRAM: 'Runs the program', FUNDER: 'Funder', PARTNER: 'Partner' }

export interface InitiativeContact {
  name: string
  title: string | null
  org: string
  orgKind: OrgKind
  role: (typeof ROLES)[number]
  email: string | null
  phone: string | null
  linkedinUrl: string | null
  sourceUrl: string | null
  personId?: string | null
}
export interface Funder { name: string; kind: OrgKind; amount: number | null }
export interface Pitch { why: string[]; opening: string; ask: string }

export interface Initiative {
  kind: InitiativeKind
  name: string
  sponsor: string
  level: (typeof LEVELS)[number]
  state: string
  city: string | null
  audience: (typeof AUDIENCES)[number]
  summary: string
  dollars: number | null
  people: number | null
  status: (typeof STATUSES)[number]
  sourceUrl: string
  sourceDate: Date | null
  contacts: InitiativeContact[]
  funders: Funder[]
  moneyKind: MoneyKind
  moneyNote: string | null
  nextDeadline: Date | null
  servesDisplaced: boolean
  pitch: Pitch | null
}
export interface AreaSignal { kind: 'DATA_CENTER' | 'AI_CONCERN'; title: string; detail: string | null; eventDate: Date | null; url: string }

const pick = <T extends string>(v: unknown, set: readonly T[], dflt: T): T => {
  const s = String(v ?? '').toUpperCase().replace(/[\s-]+/g, '_')
  return (set as readonly string[]).includes(s) ? (s as T) : dflt
}
const num = (v: unknown): number | null => {
  if (typeof v === 'number' && Number.isFinite(v) && v > 0) return Math.round(v)
  if (typeof v === 'string') { const n = Number(v.replace(/[$,\s]/g, '')); return Number.isFinite(n) && n > 0 ? Math.round(n) : null }
  return null
}
const str = (v: unknown, max: number): string | null => (typeof v === 'string' && v.replace(/\s+/g, ' ').trim() ? v.replace(/\s+/g, ' ').trim().slice(0, max) : null)
const url = (v: unknown): string | null => (typeof v === 'string' && /^https?:\/\/[^\s]+\.[a-z]{2,}/i.test(v.trim()) ? v.trim().slice(0, 1000) : null)
/** A date written YYYY, YYYY-MM or YYYY-MM-DD. `future` allows dates ahead (deadlines); sources can't be from the future. */
export function parseDay(v: unknown, future = false): Date | null {
  if (typeof v !== 'string' || !/^\d{4}(-\d{2}(-\d{2})?)?$/.test(v.trim())) return null
  const s = v.trim()
  const d = new Date(s.length === 4 ? `${s}-07-01` : s.length === 7 ? `${s}-15` : s)
  if (Number.isNaN(d.getTime())) return null
  return !future && d.getTime() > Date.now() + 86_400_000 ? null : d
}

function readContact(x: unknown): InitiativeContact | null {
  if (!x || typeof x !== 'object') return null
  const c = x as Record<string, unknown>
  const org = str(c.org, 200)
  const clean = cleanContact({ name: str(c.name, 120), title: str(c.title, 200), email: str(c.email, 200), phone: str(c.phone, 60) })
  if (!clean || !org) return null
  const li = url(c.linkedinUrl)
  return {
    name: clean.fullName, title: clean.title, org, orgKind: pick(c.orgKind, ORG_KINDS, 'OTHER'), role: pick(c.role, ROLES, 'PROGRAM'),
    email: clean.email, phone: clean.phone, linkedinUrl: li && /linkedin\.com\/in\//i.test(li) ? li : null, sourceUrl: url(c.sourceUrl),
  }
}

/**
 * The objects of the array under `key`, each parsed on its own, so one malformed or cut-off item loses only itself. About one area
 * a run came back as JSON that did not parse whole (a stray quote, text after it), and the whole area was lost (2026-12-03).
 */
/** Line breaks and tabs written raw inside a string make JSON.parse fail; turn them into spaces (outside strings they are fine). */
export function cleanJsonText(raw: string): string {
  let out = '', inStr = false, esc = false
  for (const c of raw) {
    if (inStr) {
      if (esc) esc = false
      else if (c === '\\') esc = true
      else if (c === '"') inStr = false
      else if (c === '\n' || c === '\r' || c === '\t') { out += ' '; continue }
    } else if (c === '"') inStr = true
    out += c
  }
  return out
}

/** JSON.parse, then once more without trailing commas ("[1, 2,]"), the other slip a model makes. */
export function parseLoose(text: string): unknown {
  try { return JSON.parse(text) } catch { return JSON.parse(text.replace(/,(\s*[}\]])/g, '$1')) }
}

export function salvageArray(raw: string, key: string): unknown[] {
  // A paused answer can start over, leaving a broken first copy before a whole one: try each copy, the last first.
  const re = new RegExp(`"${key}"\\s*:\\s*\\[`, 'g')
  const starts = [...raw.matchAll(re)].map((m) => m.index! + m[0].length).reverse()
  for (const from of starts) {
    const items = itemsFrom(raw, from)
    if (items.length) return items
  }
  return []
}

function itemsFrom(raw: string, start: number): unknown[] {
  const out: unknown[] = []
  let depth = 0, inStr = false, esc = false, from = -1
  for (let i = start; i < raw.length; i++) {
    const c = raw[i]
    if (inStr) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') inStr = false; continue }
    if (c === '"') inStr = true
    else if (c === '{') { if (depth++ === 0) from = i }
    else if (c === '}') { if (--depth === 0 && from >= 0) { try { out.push(parseLoose(raw.slice(from, i + 1))) } catch { /* skip this item */ } from = -1 } }
    else if (c === ']' && depth === 0) break
  }
  return out
}

/** Reads the model's JSON object. Drops anything without a name, a sponsor and a real source link; never guesses. */
export function parseResearch(text: string, state: string): { initiatives: Initiative[]; signals: AreaSignal[] } {
  const raw = cleanJsonText(text)
  // The whole answer, or failing that the last copy of it (a paused answer can start over).
  const end = raw.lastIndexOf('}')
  const starts = [raw.indexOf('{'), ...[...raw.matchAll(/\{\s*"initiatives"\s*:/g)].map((m) => m.index!).reverse()]
  let obj: Record<string, unknown> | null = null
  for (const start of starts) {
    if (start < 0 || end <= start) continue
    try { obj = parseLoose(raw.slice(start, end + 1)) as Record<string, unknown>; break } catch { obj = null }
  }
  if (!obj) obj = { initiatives: salvageArray(raw, 'initiatives'), signals: salvageArray(raw, 'signals') }
  const list = Array.isArray(obj?.initiatives) ? obj!.initiatives as unknown[] : []
  const initiatives: Initiative[] = []
  for (const item of list) {
    if (!item || typeof item !== 'object') continue
    const x = item as Record<string, unknown>
    const name = str(x.name, 200)
    const sponsor = str(x.sponsor, 200)
    const sourceUrl = url(x.sourceUrl)
    const summary = str(x.summary, 1200)
    if (!name || name.length < 4 || !sponsor || !sourceUrl || !summary || summary.length < 10) continue
    const st = String(x.state ?? state).trim().toUpperCase()
    const money = (x.money && typeof x.money === 'object' ? x.money : {}) as Record<string, unknown>
    const p = (x.pitch && typeof x.pitch === 'object' ? x.pitch : null) as Record<string, unknown> | null
    const contacts = (Array.isArray(x.drivers) ? x.drivers : []).map(readContact).filter((c): c is InitiativeContact => !!c)
    const seen = new Set<string>()
    initiatives.push({
      kind: pick(x.kind, KINDS, 'OTHER'),
      name, sponsor,
      level: pick(x.level, LEVELS, 'LOCAL'),
      state: /^[A-Z]{2}$/.test(st) ? st : state,
      city: str(x.city, 100),
      audience: pick(x.audience, AUDIENCES, 'BOTH'),
      summary,
      dollars: num(x.dollars),
      people: num(x.people),
      status: pick(x.status, STATUSES, 'UNKNOWN'),
      sourceUrl,
      sourceDate: parseDay(x.sourceDate),
      contacts: contacts.filter((c) => (seen.has(c.name.toLowerCase()) ? false : (seen.add(c.name.toLowerCase()), true))).slice(0, 6),
      funders: (Array.isArray(x.funders) ? x.funders : []).flatMap((f): Funder[] => {
        const o = f as Record<string, unknown>
        const n = str(o?.name, 200)
        return n ? [{ name: n, kind: pick(o.kind, ORG_KINDS, 'FUNDER'), amount: num(o.amount) }] : []
      }).slice(0, 6),
      moneyKind: pick(money.kind, MONEY_KINDS, 'NONE'),
      moneyNote: str(money.note, 400),
      nextDeadline: parseDay(money.deadline, true),
      servesDisplaced: x.servesDisplaced === true,
      pitch: p && str(p.opening, 400)
        ? { why: (Array.isArray(p.why) ? p.why : []).map((w) => str(w, 300)).filter((w): w is string => !!w).slice(0, 4), opening: str(p.opening, 400)!, ask: str(p.ask, 300) ?? '' }
        : null,
    })
  }
  const signals: AreaSignal[] = (Array.isArray(obj?.signals) ? obj!.signals as unknown[] : []).flatMap((s): AreaSignal[] => {
    const o = s as Record<string, unknown>
    const u = url(o?.url)
    const title = str(o?.title, 300)
    const kind = String(o?.kind ?? '').toUpperCase()
    if (!u || !title || (kind !== 'DATA_CENTER' && kind !== 'AI_CONCERN')) return []
    return [{ kind, title, detail: str(o.detail, 600), eventDate: parseDay(o.date), url: u }]
  }).slice(0, 12)
  return { initiatives, signals }
}

/** One row per initiative across areas: the same program found for two boards in a state is one row. */
export function initiativeKey(i: { name: string; state: string }): string {
  const n = i.name.toLowerCase().replace(/&/g, ' and ').replace(/\b(the|initiative|program|programme)\b/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim()
  return `${i.state}|${n}`
}

const STOP = new Set(['the', 'of', 'and', 'for', 'a', 'an', 'in', 'to', 'on', 'with', 'program', 'programs', 'initiative', 'grant', 'grants', 'fund', 'awards', 'award', 'round', 'state', 'new'])
/** The name before any dash, colon or parenthesis: "Florida Job Growth Grant Fund – May 2026 awards" → "florida job growth grant fund". */
const core = (n: string) => n.toLowerCase().split(/\s[–—-]\s|:|\(/)[0].replace(/[^a-z0-9]+/g, ' ').trim()
const words = (n: string) => new Set(n.toLowerCase().replace(/[^a-z0-9]+/g, ' ').split(' ').filter((w) => w.length > 1 && !STOP.has(w) && !/^\d{4}$/.test(w)))
const urlKey = (u: string) => u.replace(/^https?:\/\/(www\.)?/i, '').replace(/[?#].*$/, '').replace(/\/+$/, '').toLowerCase()

/** Two rows are one initiative: the same state and the same core name, mostly the same words, or the same source page. */
export function sameInitiative(a: { name: string; state: string; sourceUrl: string }, b: { name: string; state: string; sourceUrl: string }): boolean {
  if (a.state !== b.state) return false
  if (urlKey(a.sourceUrl) === urlKey(b.sourceUrl)) return true
  const ca = core(a.name)
  if (ca.length >= 8 && ca === core(b.name)) return true
  const wa = words(a.name)
  const wb = words(b.name)
  if (wa.size < 2 || wb.size < 2) return false
  const inter = [...wa].filter((w) => wb.has(w)).length
  return inter / (wa.size + wb.size - inter) >= 0.6
}

export interface ScorePart { label: string; points: number; max: number; why: string }
export interface AreaContext { laborForce: number | null; layoffs12mo: number; dataCenters: number; aiConcern: number; now?: Date }

const GENERIC_EMAIL = /^(info|contact|hello|admin|office|support|team|jobs|careers|hr|grants|workforce|press|media)@/i

/**
 * The rank (0-100) and its parts, in words. Built for "which of these can the owner act on this week":
 *  reach a person (25, more for more people), money we can reach (25; a passed or awarded one with a named person counts as a subcontract), fit (20), local need (15), community size (10), timing (5). An ended initiative keeps
 *  a fifth of its points.
 */
export function scoreInitiative(i: Pick<Initiative, 'audience' | 'status' | 'level' | 'sourceDate' | 'contacts' | 'funders' | 'moneyKind' | 'nextDeadline' | 'servesDisplaced'>, area: AreaContext): { score: number; parts: ScorePart[] } {
  const now = area.now ?? new Date()
  const parts: ScorePart[] = []
  // Reach a person: the best one (own email 16, phone or LinkedIn 12, a name 8), 3 more for each other named person (up to 6),
  // 3 when a funder is named. More than one person is another way in (owner, 2026-12-04).
  const people = i.contacts.filter((c) => c.role !== 'FUNDER')
  const best = people.find((c) => c.email && !GENERIC_EMAIL.test(c.email)) ?? people.find((c) => c.phone || c.linkedinUrl) ?? people[0]
  let reach = !best ? 0 : best.email && !GENERIC_EMAIL.test(best.email) ? 16 : best.phone || best.linkedinUrl ? 12 : 8
  reach += Math.min(6, 3 * Math.max(0, people.length - 1))
  if (i.contacts.some((c) => c.role === 'FUNDER')) reach += 3
  const others = Math.max(0, people.length - 1)
  parts.push({ label: 'Someone to reach', points: Math.min(25, reach), max: 25, why: best ? `${best.name}${best.title ? `, ${best.title}` : ''}${best.email ? ' (email)' : best.phone ? ' (phone)' : best.linkedinUrl ? ' (LinkedIn)' : ' (name only)'}${others ? ` + ${others} more` : ''}${i.contacts.some((c) => c.role === 'FUNDER') ? ' · funder named' : ''}` : 'nobody named yet' })
  // Money we can reach.
  const future = i.nextDeadline && i.nextDeadline.getTime() > now.getTime()
  // A passed deadline or money already awarded is still worth a pitch when we can name someone and it is white-collar work: the
  // winner may need a subcontractor (owner, 2026-12-04). Then it counts like money spent through a partner.
  const subcontract = !!best && i.audience !== 'BLUE_COLLAR'
  const passedOrAwarded = ((i.moneyKind === 'OPEN_APPLICATION' || i.moneyKind === 'PROCUREMENT') && i.nextDeadline && !future) || i.moneyKind === 'AWARDED'
  const money = passedOrAwarded
    ? (subcontract ? 16 : i.moneyKind === 'AWARDED' ? 4 : 8)
    : i.moneyKind === 'OPEN_APPLICATION' || i.moneyKind === 'PROCUREMENT'
      ? (future ? 25 : 20)
      : { PARTNER_SPEND: 16, BUDGET: 10, NONE: 0 }[i.moneyKind as 'PARTNER_SPEND' | 'BUDGET' | 'NONE']
  parts.push({ label: 'Money we can reach', points: money, max: 25, why: `${MONEY_LABELS[i.moneyKind]}${i.nextDeadline ? `, deadline ${i.nextDeadline.toISOString().slice(0, 10)}${future ? '' : ' (passed)'}` : ''}${passedOrAwarded && subcontract ? ' · pitch the winner as a subcontractor' : ''}` })
  // Fit.
  const fit = Math.min(20, { WHITE_COLLAR: 16, BOTH: 10, BLUE_COLLAR: 2 }[i.audience] + (i.servesDisplaced ? 4 : 0))
  parts.push({ label: 'Fit with NextChapter', points: fit, max: 20, why: `${i.audience === 'WHITE_COLLAR' ? 'white-collar' : i.audience === 'BOTH' ? 'white- and blue-collar' : 'blue-collar only'}${i.servesDisplaced ? ', serves laid-off or displaced workers' : ''}` })
  // Local need.
  const rate = area.laborForce ? (area.layoffs12mo / area.laborForce) * 10_000 : 0
  const need = (area.layoffs12mo <= 0 ? 0 : rate >= 50 ? 9 : rate >= 15 ? 6 : 3) + (area.dataCenters > 0 ? 3 : 0) + (area.aiConcern > 0 ? 3 : 0)
  parts.push({ label: 'Local need', points: need, max: 15, why: [area.layoffs12mo > 0 ? `${area.layoffs12mo.toLocaleString('en-US')} jobs cut in 12 months${area.laborForce ? ` (${Math.round(rate)} per 10,000 workers)` : ''}` : 'no layoffs on file', area.dataCenters > 0 ? `${area.dataCenters} data-center ${area.dataCenters === 1 ? 'project' : 'projects'}` : null, area.aiConcern > 0 ? 'local worry about AI' : null].filter(Boolean).join(' · ') })
  // Community size: mid-size communities first; a statewide program is the hardest to get into.
  const lf = area.laborForce
  const size = i.level === 'STATE' ? 2 : lf == null ? 5 : lf < 20_000 ? 6 : lf <= 500_000 ? 10 : lf <= 1_500_000 ? 6 : 3
  parts.push({ label: 'Community size', points: size, max: 10, why: i.level === 'STATE' ? 'statewide' : lf == null ? 'size unknown' : `${lf.toLocaleString('en-US')} workers${lf <= 500_000 && lf >= 20_000 ? ' (mid-size)' : lf > 1_500_000 ? ' (large metro)' : lf < 20_000 ? ' (small)' : ''}` })
  // Timing.
  const months = i.sourceDate ? (now.getTime() - i.sourceDate.getTime()) / (30.4 * 86_400_000) : null
  const timing = i.status === 'ENDED' ? 0 : months != null && months <= 12 ? 5 : months != null && months <= 24 ? 3 : 1
  parts.push({ label: 'Timing', points: timing, max: 5, why: `${i.status.toLowerCase()}${months != null ? `, source ${Math.max(0, Math.round(months))} months old` : ''}` })
  return { score: totalScore(parts, i.status), parts }
}

/** The rank from its parts. An ended initiative keeps a fifth. */
export function totalScore(parts: ScorePart[], status: string): number {
  let score = parts.reduce((s, p) => s + p.points, 0)
  if (status === 'ENDED') score *= 0.2
  return Math.round(score * 10) / 10
}

export function scoreWhy(parts: ScorePart[]): string {
  return parts.filter((p) => p.points > 0).map((p) => `${p.label} ${p.points}/${p.max}`).join(' · ')
}

export function moneyLabel(d: number | bigint | null | undefined): string | null {
  if (d == null) return null
  const n = Number(d)
  return n >= 1e9 ? `$${Math.round(n / 1e8) / 10}B` : n >= 1e6 ? `$${Math.round(n / 1e5) / 10}M` : n >= 1e3 ? `$${Math.round(n / 1e3)}K` : `$${n}`
}

/** The person to reach first: whoever drives or runs it with their own email, then a phone or LinkedIn, then a funder's lead. */
export function leadContact(json: unknown): InitiativeContact | null {
  const cs = (Array.isArray(json) ? json : []) as InitiativeContact[]
  const rank = (c: InitiativeContact) => (c.role === 'FUNDER' ? 10 : 0) + (c.email ? 0 : c.phone || c.linkedinUrl ? 1 : 2)
  return [...cs].sort((a, b) => rank(a) - rank(b))[0] ?? null
}
