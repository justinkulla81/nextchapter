import { cleanContact, type RfpContact } from '@/lib/crm/rfp-contacts-core'

// Pure parts of the local workforce initiatives research (./initiatives.ts): what the model must return, how a reply is read and
// checked, one key per initiative, and the score that ranks them in the CRM's "Workforce opportunities" pipeline.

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
  contact: RfpContact | null
}

const pick = <T extends string>(v: unknown, set: readonly T[], dflt: T): T => {
  const s = String(v ?? '').toUpperCase().replace(/[\s-]+/g, '_')
  return (set as readonly string[]).includes(s) ? (s as T) : dflt
}
const num = (v: unknown): number | null => {
  if (typeof v === 'number' && Number.isFinite(v) && v > 0) return Math.round(v)
  if (typeof v === 'string') { const n = Number(v.replace(/[$,\s]/g, '')); return Number.isFinite(n) && n > 0 ? Math.round(n) : null }
  return null
}
const date = (v: unknown): Date | null => {
  if (typeof v !== 'string' || !/^\d{4}(-\d{2}(-\d{2})?)?$/.test(v.trim())) return null
  const s = v.trim()
  const d = new Date(s.length === 4 ? `${s}-07-01` : s.length === 7 ? `${s}-15` : s)
  return Number.isNaN(d.getTime()) || d.getTime() > Date.now() + 86_400_000 ? null : d
}

/** Reads the JSON array the model returns. Drops anything without a name, a sponsor and a real source link; never guesses. */
export function parseInitiatives(raw: string, state: string): Initiative[] {
  const start = raw.indexOf('[')
  const end = raw.lastIndexOf(']')
  if (start < 0 || end <= start) return []
  let arr: unknown
  try { arr = JSON.parse(raw.slice(start, end + 1)) } catch { return [] }
  if (!Array.isArray(arr)) return []
  const out: Initiative[] = []
  for (const x of arr as Record<string, unknown>[]) {
    if (!x || typeof x !== 'object') continue
    const name = String(x.name ?? '').replace(/\s+/g, ' ').trim()
    const sponsor = String(x.sponsor ?? '').replace(/\s+/g, ' ').trim()
    const sourceUrl = String(x.sourceUrl ?? '').trim()
    const summary = String(x.summary ?? '').replace(/\s+/g, ' ').trim()
    if (name.length < 4 || sponsor.length < 3 || !/^https?:\/\/[^\s]+\.[a-z]{2,}/i.test(sourceUrl) || summary.length < 10) continue
    const st = String(x.state ?? state).trim().toUpperCase()
    const c = x.contact && typeof x.contact === 'object' ? x.contact as Record<string, string | null> : null
    out.push({
      kind: pick(x.kind, KINDS, 'OTHER'),
      name: name.slice(0, 200),
      sponsor: sponsor.slice(0, 200),
      level: pick(x.level, LEVELS, 'LOCAL'),
      state: /^[A-Z]{2}$/.test(st) ? st : state,
      city: typeof x.city === 'string' && x.city.trim() ? x.city.trim().slice(0, 100) : null,
      audience: pick(x.audience, AUDIENCES, 'BOTH'),
      summary: summary.slice(0, 1200),
      dollars: num(x.dollars),
      people: num(x.people),
      status: pick(x.status, STATUSES, 'UNKNOWN'),
      sourceUrl: sourceUrl.slice(0, 1000),
      sourceDate: date(x.sourceDate),
      contact: c ? cleanContact({ name: c.name, title: c.title, email: c.email, phone: c.phone }) : null,
    })
  }
  return out
}

/** One row per initiative across areas: the same program found for two boards in a state is one row. */
export function initiativeKey(i: { name: string; state: string }): string {
  const n = i.name.toLowerCase().replace(/&/g, ' and ').replace(/\b(the|initiative|program|programme)\b/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim()
  return `${i.state}|${n}`
}

/**
 * Rank for the CRM pipeline (0-100), with the reasons in words. What makes an initiative worth the owner's time first: it is
 * about white-collar workers (who NextChapter serves), it is live, it has money behind it, someone is named to call, the area has
 * layoffs now, and it is recent.
 */
export function scoreInitiative(i: Pick<Initiative, 'kind' | 'audience' | 'status' | 'dollars' | 'sourceDate' | 'contact'>, ctx: { layoffWorkers12mo: number; now?: Date }): { score: number; why: string } {
  const now = ctx.now ?? new Date()
  const why: string[] = []
  let s = 0
  const aud = { WHITE_COLLAR: 30, BOTH: 18, BLUE_COLLAR: 5 }[i.audience]
  s += aud
  why.push(i.audience === 'WHITE_COLLAR' ? 'white-collar' : i.audience === 'BOTH' ? 'white- and blue-collar' : 'blue-collar only')
  const kind = { TALENT_ATTRACTION: 10, WHITE_COLLAR_RETRAINING: 10, MAYOR: 8, GOVERNOR: 8, EMPLOYER_RETRAINING: 6, OTHER: 3 }[i.kind]
  s += kind
  const st = { ACTIVE: 15, ANNOUNCED: 12, UNKNOWN: 5, ENDED: 0 }[i.status]
  s += st
  why.push(i.status.toLowerCase())
  if (i.dollars) {
    const d = i.dollars >= 50e6 ? 15 : i.dollars >= 10e6 ? 12 : i.dollars >= 1e6 ? 8 : 4
    s += d
    why.push(`$${i.dollars >= 1e6 ? `${Math.round(i.dollars / 1e5) / 10}M` : `${Math.round(i.dollars / 1e3)}K`}`)
  }
  if (i.contact) { s += i.contact.email ? 12 : 10; why.push('named contact') }
  const l = ctx.layoffWorkers12mo
  if (l > 0) { s += l >= 1000 ? 10 : l >= 200 ? 6 : 3; why.push(`${l.toLocaleString('en-US')} local layoffs in 12 months`) }
  if (i.sourceDate) {
    const months = (now.getTime() - i.sourceDate.getTime()) / (30.4 * 86_400_000)
    if (months <= 12) { s += 8; why.push('source within a year') } else if (months <= 24) s += 4
  }
  if (i.status === 'ENDED') s *= 0.3
  return { score: Math.round(Math.min(100, s) * 10) / 10, why: why.join(' · ') }
}

export function moneyLabel(d: number | bigint | null | undefined): string | null {
  if (d == null) return null
  const n = Number(d)
  return n >= 1e9 ? `$${Math.round(n / 1e8) / 10}B` : n >= 1e6 ? `$${Math.round(n / 1e5) / 10}M` : n >= 1e3 ? `$${Math.round(n / 1e3)}K` : `$${n}`
}
