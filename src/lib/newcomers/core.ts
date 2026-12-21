// Newcomer welcome, the pure parts (owner, 2026-12-21; One Louisville's Kentucky Talent Recruitment Grant): an organization's
// list of incentives and resources for people moving to its region, its validation, CSV import, the suggestions we seed from
// data we already hold, and what the public welcome page shows. No database here: ./store.ts reads and writes the rows.
//
// Rules: never invent an incentive or an amount. A suggestion carries only what its source says, and a source with no link is
// left out. Every suggestion starts unpublished and says "Suggested: check before publishing" until staff turn it on.

import type { RelocateProgram } from '@/lib/relocate/programs'

export const LEVELS = ['state', 'county', 'city', 'employer', 'college', 'other'] as const
export type Level = (typeof LEVELS)[number]
export const LEVEL_LABELS: Record<Level, string> = {
  state: 'State',
  county: 'County',
  city: 'City',
  employer: 'Employers',
  college: 'Colleges',
  other: 'Other programs',
}
export const KINDS = ['incentive', 'link'] as const
export type Kind = (typeof KINDS)[number]

export const SUGGESTED_NOTE = 'Suggested: check before publishing'

export interface NewcomerItem {
  id: string
  kind: Kind
  level: Level
  title: string
  whoQualifies: string | null
  amount: string | null
  url: string | null
  /** YYYY-MM-DD, the day staff last checked it on its own page. */
  verifiedOn: string | null
  active: boolean
  position: number
  source: string | null
  suggested: boolean
  acceptsApplications: boolean
  workTrack: WorkTrack | null
  housing: Housing | null
  fields: Field[]
}

/** What staff type, import or we suggest, before it has an id. */
export interface NewcomerInput {
  kind: Kind
  level: Level
  title: string
  whoQualifies: string | null
  amount: string | null
  url: string | null
  verifiedOn: string | null
  active: boolean
  acceptsApplications: boolean
  workTrack: WorkTrack | null
  housing: Housing | null
  fields: Field[]
}

// Who an item is for, for "Am I eligible?". Unset means anyone; the program still decides.
export const WORK_TRACKS = ['remote', 'local_job'] as const
export type WorkTrack = (typeof WORK_TRACKS)[number]
export const WORK_LABELS: Record<WorkTrack, string> = { remote: 'Remote workers who keep their job', local_job: 'People taking a job here' }
export const HOUSINGS = ['buy', 'rent'] as const
export type Housing = (typeof HOUSINGS)[number]
export const HOUSING_LABELS: Record<Housing, string> = { buy: 'Buying a home', rent: 'Renting' }
export const FIELDS = ['health', 'education', 'technology', 'business', 'engineering', 'trades', 'public'] as const
export type Field = (typeof FIELDS)[number]
export const FIELD_LABELS: Record<Field, string> = {
  health: 'Health care',
  education: 'Teaching and education',
  technology: 'Technology',
  business: 'Business, finance and sales',
  engineering: 'Engineering and manufacturing',
  trades: 'Skilled trades and logistics',
  public: 'Government and nonprofit',
}

export const LIMITS = { title: 160, whoQualifies: 400, amount: 240, url: 500, items: 200, csvRows: 200 } as const

const clean = (v: unknown, max: number): string | null => {
  if (typeof v !== 'string') return null
  const s = v.replace(/\s+/g, ' ').trim()
  if (!s) return null
  if (s.length <= max) return s
  // Cut at a word, never mid-word.
  const cut = s.slice(0, max - 1)
  return `${cut.slice(0, cut.lastIndexOf(' ') > max / 2 ? cut.lastIndexOf(' ') : cut.length).replace(/[\s,;:(]+$/, '')}…`
}

/** An address people can open: http(s) only, with a scheme added to "example.org/page". Null when it is not one. */
export function normalizeUrl(v: unknown): string | null {
  const s = clean(v, LIMITS.url)
  if (!s) return null
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(s) ? s : `https://${s}`
  try {
    const u = new URL(withScheme)
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null
    if (!u.hostname.includes('.')) return null
    return u.toString()
  } catch {
    return null
  }
}

/** "2026-12-21", "12/21/2026" → "2026-12-21"; null for anything else, a date in the future or a day that does not exist. */
export function normalizeDate(v: unknown, today = new Date()): string | null {
  const s = clean(v, 20)
  if (!s) return null
  let y: number, m: number, d: number
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s)
  const us = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s)
  if (iso) [y, m, d] = [Number(iso[1]), Number(iso[2]), Number(iso[3])]
  else if (us) [y, m, d] = [Number(us[3]), Number(us[1]), Number(us[2])]
  else return null
  const dt = new Date(Date.UTC(y, m - 1, d))
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null
  if (dt.getTime() > today.getTime() + 86_400_000) return null
  return dt.toISOString().slice(0, 10)
}

const asLevel = (v: unknown): Level | null => {
  const s = typeof v === 'string' ? v.trim().toLowerCase() : ''
  if ((LEVELS as readonly string[]).includes(s)) return s as Level
  // Plural and everyday words in a spreadsheet ("Employers", "Colleges", "University", "Region").
  if (s === 'employers') return 'employer'
  if (s === 'colleges' || s === 'university' || s === 'universities' || s === 'school') return 'college'
  if (s === 'region' || s === 'regional' || s === 'nonprofit') return 'other'
  return null
}
const asKind = (v: unknown): Kind | null => {
  const s = typeof v === 'string' ? v.trim().toLowerCase() : ''
  if (!s || s === 'incentive' || s === 'incentives') return 'incentive'
  if (s === 'link' || s === 'resource' || s === 'resources' || s === 'newcomer link') return 'link'
  return null
}
const asBool = (v: unknown, fallback: boolean): boolean => {
  if (typeof v === 'boolean') return v
  const s = typeof v === 'string' ? v.trim().toLowerCase() : ''
  if (['yes', 'y', 'true', '1', 'on', 'active', 'published'].includes(s)) return true
  if (['no', 'n', 'false', '0', 'off', 'inactive', 'draft'].includes(s)) return false
  return fallback
}

export type Validated = { ok: true; value: NewcomerInput } | { ok: false; error: string }

/** One item as staff typed it. Errors say what to fix, in plain words. */
export function validateItem(raw: Record<string, unknown>, today = new Date()): Validated {
  const title = clean(raw.title, LIMITS.title)
  if (!title) return { ok: false, error: 'Give it a title, such as "Down payment assistance".' }
  const kind = asKind(raw.kind)
  if (!kind) return { ok: false, error: 'Choose whether it is an incentive or a newcomer link.' }
  const level = asLevel(raw.level) ?? (kind === 'link' ? 'other' : null)
  if (!level) return { ok: false, error: 'Choose a level: state, county, city, employer, college or other.' }
  const rawUrl = clean(raw.url, LIMITS.url)
  const url = normalizeUrl(rawUrl)
  if (rawUrl && !url) return { ok: false, error: 'The link is not a web address. Paste the full address, starting with https://.' }
  if (kind === 'link' && !url) return { ok: false, error: 'A newcomer link needs its web address.' }
  const rawDate = clean(raw.verifiedOn, 20)
  const verifiedOn = normalizeDate(rawDate, today)
  if (rawDate && !verifiedOn) return { ok: false, error: 'The "verified on" date is not a real past date. Use YYYY-MM-DD, such as 2026-12-21.' }
  return {
    ok: true,
    value: {
      kind,
      level,
      title,
      whoQualifies: clean(raw.whoQualifies, LIMITS.whoQualifies),
      amount: clean(raw.amount, LIMITS.amount),
      url,
      verifiedOn,
      active: asBool(raw.active, false),
      acceptsApplications: asBool(raw.acceptsApplications, false),
      workTrack: asWork(raw.workTrack),
      housing: asHousing(raw.housing),
      fields: asFields(raw.fields),
    },
  }
}

function asWork(v: unknown): WorkTrack | null {
  const s = typeof v === 'string' ? v.trim().toLowerCase().replace(/[\s-]+/g, '_') : ''
  if (s === 'remote' || s === 'remote_worker' || s === 'remote_workers') return 'remote'
  if (s === 'local_job' || s === 'local' || s === 'job' || s === 'local_jobs') return 'local_job'
  return null
}
function asHousing(v: unknown): Housing | null {
  const s = typeof v === 'string' ? v.trim().toLowerCase() : ''
  if (s === 'buy' || s === 'buying' || s === 'buyer' || s === 'homebuyer' || s === 'own') return 'buy'
  if (s === 'rent' || s === 'renting' || s === 'renter') return 'rent'
  return null
}
function asFields(v: unknown): Field[] {
  const list = Array.isArray(v) ? v : typeof v === 'string' ? v.split(/[,;|]/) : []
  const out = list.map((x) => (typeof x === 'string' ? x.trim().toLowerCase() : '')).map((x) => (FIELDS as readonly string[]).includes(x) ? (x as Field) : (Object.entries(FIELD_LABELS).find(([, l]) => l.toLowerCase() === x)?.[0] as Field | undefined) ?? null)
  return [...new Set(out.filter((x): x is Field => !!x))]
}

// ---- CSV import ----

/** RFC 4180 rows: quoted fields, doubled quotes, commas and line breaks inside quotes. */
export function parseCsvRows(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let quoted = false
  const s = text.replace(/^\uFEFF/, '')
  for (let i = 0; i < s.length; i++) {
    const c = s[i]
    if (quoted) {
      if (c === '"' && s[i + 1] === '"') { field += '"'; i++ }
      else if (c === '"') quoted = false
      else field += c
    } else if (c === '"') quoted = true
    else if (c === ',') { row.push(field); field = '' }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++
      row.push(field); field = ''
      if (row.some((f) => f.trim())) rows.push(row)
      row = []
    } else field += c
  }
  row.push(field)
  if (row.some((f) => f.trim())) rows.push(row)
  return rows
}

const HEADERS: Record<string, keyof NewcomerInput> = {
  title: 'title', name: 'title', program: 'title', incentive: 'title',
  level: 'level', type: 'level',
  kind: 'kind',
  'who qualifies': 'whoQualifies', whoqualifies: 'whoQualifies', eligibility: 'whoQualifies', who: 'whoQualifies',
  amount: 'amount', value: 'amount',
  link: 'url', url: 'url', website: 'url',
  'verified on': 'verifiedOn', verifiedon: 'verifiedOn', verified: 'verifiedOn', 'checked on': 'verifiedOn',
  active: 'active', published: 'active', publish: 'active',
  applications: 'acceptsApplications', 'accepts applications': 'acceptsApplications', apply: 'acceptsApplications',
  work: 'workTrack', 'work track': 'workTrack', worktrack: 'workTrack',
  housing: 'housing',
  fields: 'fields', field: 'fields',
}

export const CSV_TEMPLATE = 'level,title,who qualifies,amount,link,verified on,active,applications,work,housing,fields\ncity,Down payment assistance,"First-time buyers at or below 80% of area income",Up to $25000,https://example.org/program,2026-12-21,no,no,,buy,\n'

export interface CsvImport {
  items: NewcomerInput[]
  /** Row numbers as a spreadsheet shows them (the header is row 1). */
  errors: { row: number; error: string }[]
}

/** A CSV of incentives. The header row names the columns; a title column is required. Rows that fail are reported, not guessed. */
export function parseNewcomerCsv(text: string, today = new Date()): CsvImport {
  const rows = parseCsvRows(text)
  if (!rows.length) return { items: [], errors: [{ row: 1, error: 'The file is empty.' }] }
  const cols = rows[0].map((h) => HEADERS[h.trim().toLowerCase().replace(/[_-]+/g, ' ')] ?? HEADERS[h.trim().toLowerCase().replace(/[\s_-]+/g, '')] ?? null)
  if (!cols.includes('title')) return { items: [], errors: [{ row: 1, error: 'The first row must name the columns, with one called "title". Download the template to see the layout.' }] }
  const items: NewcomerInput[] = []
  const errors: CsvImport['errors'] = []
  const body = rows.slice(1)
  if (body.length > LIMITS.csvRows) errors.push({ row: LIMITS.csvRows + 2, error: `Only the first ${LIMITS.csvRows} rows were read. Split the file to add more.` })
  body.slice(0, LIMITS.csvRows).forEach((r, i) => {
    const raw: Record<string, unknown> = {}
    cols.forEach((k, j) => { if (k) raw[k] = r[j] ?? '' })
    const v = validateItem(raw, today)
    if (v.ok) items.push(v.value)
    else errors.push({ row: i + 2, error: v.error })
  })
  return { items, errors }
}

// ---- Ordering ----

/** The list as staff see it: by position, then oldest first. */
export const byPosition = <T extends { position: number; title: string }>(a: T, b: T) => a.position - b.position || a.title.localeCompare(b.title)

/** New positions after moving one item up or down: a list of [id, position] to write, empty when it cannot move. */
export function moveItem(items: { id: string; position: number; title: string }[], id: string, dir: 'up' | 'down'): { id: string; position: number }[] {
  const list = [...items].sort(byPosition)
  const i = list.findIndex((x) => x.id === id)
  const j = dir === 'up' ? i - 1 : i + 1
  if (i < 0 || j < 0 || j >= list.length) return []
  ;[list[i], list[j]] = [list[j], list[i]]
  return list.map((x, k) => ({ id: x.id, position: k })).filter((x) => items.find((y) => y.id === x.id)!.position !== x.position)
}

// ---- What the public page shows ----

export interface PublishedView {
  incentives: { level: Level; label: string; items: NewcomerItem[] }[]
  links: NewcomerItem[]
}

/** Only items staff turned on, incentives grouped by level (state first), links on their own. */
export function publishedView(items: NewcomerItem[]): PublishedView {
  const live = items.filter((i) => i.active).sort(byPosition)
  return {
    incentives: LEVELS.map((level) => ({ level, label: LEVEL_LABELS[level], items: live.filter((i) => i.kind === 'incentive' && i.level === level) })).filter((g) => g.items.length),
    links: live.filter((i) => i.kind === 'link'),
  }
}

// ---- Suggestions from data we already hold ----

export interface Region {
  /** Two-letter state codes the region covers. */
  states: string[]
  /** County names, lower case without "county" ("jefferson"), with their state. */
  counties: { state: string; name: string }[]
  /** Cities named for the region ("louisville"), lower case. */
  cities: string[]
}

/** A benefits catalog row, the fields a suggestion reads (src/lib/benefits/catalog.json). */
export interface CatalogRow {
  id: string
  category: string
  name: string
  state: string | null
  locality: string | null
  amount: string | null
  eligibility: string | null
  status: string | null
  url: string | null
  employer: string | null
}

/** A workforce board, the fields a suggestion reads. */
export interface BoardRow { id: string; name: string; knownAs: string | null; website: string | null; state: string; counties: string[]; statewide: boolean }

export interface Suggestion extends NewcomerInput { source: string }

const lc = (s: string | null | undefined) => (s ?? '').toLowerCase()
const countyWords = (r: Region) => r.counties.map((c) => ({ state: c.state, word: `${c.name.toLowerCase().replace(/ county$/, '')} county` }))

function localityInRegion(state: string | null, locality: string | null, r: Region): boolean {
  if (!state || !r.states.includes(state)) return false
  const loc = lc(locality)
  if (!loc) return false
  if (countyWords(r).some((c) => c.state === state && loc.includes(c.word))) return true
  return r.cities.some((city) => new RegExp(`\\b${city.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(loc))
}

const ABSENT = /^(not stated|not fetched|unconfirmed|n\/a|as shown|unknown)\b/i
const sourced = (v: string | null) => (v && !ABSENT.test(v.trim()) ? v : null)

/**
 * Suggestions for an organization's region: the relocation and talent programs we curated (src/lib/relocate/programs.ts), the
 * benefits catalog's relocation rows (employer relocation grants, local homebuyer help) and the region's workforce board. Closed
 * programs and rows with no link are left out. Every one is unpublished and marked suggested.
 */
export function buildSuggestions(r: Region, data: { programs: RelocateProgram[]; catalog: CatalogRow[]; boards: BoardRow[] }): Suggestion[] {
  const out: Suggestion[] = []
  const seen = new Set<string>()
  const push = (s: Suggestion) => {
    const key = `${s.title.toLowerCase()}|${(s.url ?? '').toLowerCase()}`
    if (seen.has(key) || seen.has(s.source)) return
    seen.add(key)
    seen.add(s.source)
    out.push(s)
  }
  for (const p of data.programs) {
    if (p.status === 'closed' || !r.states.includes(p.st)) continue
    const inRegion = r.cities.includes(p.city) || countyWords(r).some((c) => c.state === p.st && lc(p.place).includes(c.word))
    if (!inRegion) continue
    const url = normalizeUrl(p.url)
    if (!url) continue
    const money = p.cash != null || p.value != null
    const sponsor = lc(p.sponsor)
    const level: Level = /\bcity of\b/.test(sponsor) ? 'city' : /\bcounty\b/.test(sponsor) ? 'county' : /\bstate of\b/.test(sponsor) ? 'state' : 'other'
    push({
      source: `relocate:${p.slug}`,
      kind: money ? 'incentive' : 'link',
      level,
      title: p.program,
      whoQualifies: clean(p.eligibility, LIMITS.whoQualifies),
      amount: money ? clean(p.pays, LIMITS.amount) : null,
      url,
      verifiedOn: null,
      active: false,
      ...audienceOf(`${p.program} ${p.eligibility}`, p.tracks.length === 1 && p.tracks[0] === 'remote' ? 'remote' : p.tracks.length === 1 && p.tracks[0] === 'local_job' ? 'local_job' : null),
    })
  }
  for (const c of data.catalog) {
    if (c.category !== 'RELOCATION' || lc(c.status) === 'closed') continue
    if (!localityInRegion(c.state, c.locality, r)) continue
    const url = normalizeUrl(c.url)
    if (!url) continue
    const loc = lc(c.locality)
    const level: Level = c.employer ? (/universit|college/i.test(c.employer) ? 'college' : 'employer') : /county\b/.test(loc) ? 'county' : 'city'
    push({
      source: `catalog:${c.id}`,
      kind: 'incentive',
      level,
      title: clean(c.name, LIMITS.title) ?? c.name,
      whoQualifies: clean(sourced(c.eligibility), LIMITS.whoQualifies),
      amount: clean(sourced(c.amount), LIMITS.amount),
      url,
      verifiedOn: null,
      active: false,
      ...audienceOf(`${c.name} ${c.eligibility ?? ''} ${c.employer ?? ''}`, c.employer ? 'local_job' : null),
    })
  }
  const wanted = new Set(r.counties.map((c) => `${c.state}|${c.name.toLowerCase().replace(/ county$/, '')}`))
  for (const b of data.boards) {
    if (b.statewide || !r.states.includes(b.state)) continue
    if (!b.counties.some((c) => wanted.has(`${b.state}|${c.toLowerCase().replace(/ county$/, '')}`))) continue
    const url = normalizeUrl(b.website)
    if (!url) continue
    push({
      source: `board:${b.id}`,
      kind: 'link',
      level: 'other',
      title: b.knownAs ?? b.name,
      whoQualifies: 'Free job search help, training and career services from the local workforce board',
      amount: null,
      url,
      verifiedOn: null,
      active: false,
      acceptsApplications: false,
      workTrack: null,
      housing: null,
      fields: [],
    })
  }
  return out
}

/** Who a suggestion is for, read from the words its source uses. Applications stay off until staff turn them on. */
function audienceOf(text: string, workTrack: WorkTrack | null): Pick<NewcomerInput, 'acceptsApplications' | 'workTrack' | 'housing' | 'fields'> {
  const t = text.toLowerCase()
  const fields: Field[] = []
  if (/\b(nurs|physician|medical|health ?care|clinical)/.test(t)) fields.push('health')
  if (/\b(teach|teacher|jcps|school district|educator)/.test(t)) fields.push('education')
  const housing: Housing | null = /down payment|homebuyer|home buyer|closing cost|mortgage/.test(t) ? 'buy' : null
  return { acceptsApplications: false, workTrack, housing, fields }
}

// ---- "Am I eligible?" ----

export const WORK_ANSWERS = [
  { key: 'remote', label: 'Keeping my remote job' },
  { key: 'local_job', label: 'Taking a job here' },
  { key: 'not_sure', label: 'Not sure yet' },
] as const
export const HOUSING_ANSWERS = [
  { key: 'buy', label: 'Buying' },
  { key: 'rent', label: 'Renting' },
  { key: 'not_sure', label: 'Not sure yet' },
] as const
export const HOUSEHOLD_ANSWERS = ['1', '2', '3', '4+'] as const

export interface EligibilityAnswers {
  work: WorkTrack | 'not_sure' | null
  housing: Housing | 'not_sure' | null
  field: Field | 'other' | null
  household: (typeof HOUSEHOLD_ANSWERS)[number] | null
}

/** The answers as a mover gave them, cleaned; anything unknown is null. */
export function readAnswers(raw: unknown): EligibilityAnswers {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const pick = <T extends string>(v: unknown, keys: readonly T[]): T | null => (typeof v === 'string' && (keys as readonly string[]).includes(v) ? (v as T) : null)
  return {
    work: pick(o.work, ['remote', 'local_job', 'not_sure'] as const),
    housing: pick(o.housing, ['buy', 'rent', 'not_sure'] as const),
    field: pick(o.field, [...FIELDS, 'other'] as const),
    household: pick(o.household, HOUSEHOLD_ANSWERS),
  }
}

/** The remote-worker track: people who move and keep their job. Null when they did not say. */
export const trackOf = (a: EligibilityAnswers): WorkTrack | null => (a.work === 'remote' || a.work === 'local_job' ? a.work : null)

export interface EligibilityMatch { item: NewcomerItem; why: string }
export interface Eligibility { mayQualify: EligibilityMatch[]; notForYou: EligibilityMatch[] }

/**
 * Which published incentives a mover may qualify for, from their answers and who each item is for. Never a promise: an item with
 * no audience set is "open to anyone", and every match still says the program decides. An answer of "not sure" never rules an
 * item out. Links are not incentives and are left out.
 */
export function eligibilityFor(items: NewcomerItem[], a: EligibilityAnswers): Eligibility {
  const out: Eligibility = { mayQualify: [], notForYou: [] }
  for (const item of items.filter((i) => i.active && i.kind === 'incentive').sort(byPosition)) {
    const fits: string[] = []
    const misses: string[] = []
    if (item.workTrack) {
      if (a.work === item.workTrack) fits.push(item.workTrack === 'remote' ? 'it is for remote workers who keep their job' : 'it is for people taking a job here')
      else if (a.work === 'remote' || a.work === 'local_job') misses.push(`it is for ${WORK_LABELS[item.workTrack].toLowerCase()}`)
    }
    if (item.housing) {
      if (a.housing === item.housing) fits.push(item.housing === 'buy' ? 'it is for people buying a home' : 'it is for renters')
      else if (a.housing === 'buy' || a.housing === 'rent') misses.push(`it is for people ${item.housing === 'buy' ? 'buying a home' : 'renting'}`)
    }
    if (item.fields.length) {
      const names = item.fields.map((f) => FIELD_LABELS[f].toLowerCase()).join(' or ')
      if (a.field && a.field !== 'other' && item.fields.includes(a.field)) fits.push(`it is for people in ${names}`)
      else if (a.field) misses.push(`it is for people in ${names}`)
    }
    if (misses.length) out.notForYou.push({ item, why: `Probably not for you: ${misses[0]}.` })
    else out.mayQualify.push({ item, why: fits.length ? `You may qualify: ${fits.join(', and ')}. The program decides.` : 'Open to anyone who meets its rules. The program decides.' })
  }
  return out
}

/** The first business day after `from` at the same time (Saturday and Sunday skipped): the team's reply target. */
export function addBusinessDays(from: Date, n: number): Date {
  const d = new Date(from)
  let left = n
  while (left > 0) {
    d.setUTCDate(d.getUTCDate() + 1)
    const wd = d.getUTCDay()
    if (wd !== 0 && wd !== 6) left--
  }
  return d
}

/** "Reply by Tue, Dec 22" or "Overdue by 2 days", for the staff list. */
export function replyStatus(replyBy: Date | null, now = new Date()): { overdue: boolean; text: string } | null {
  if (!replyBy) return null
  const late = now.getTime() - replyBy.getTime()
  if (late > 0) {
    const days = Math.floor(late / 86_400_000)
    return { overdue: true, text: days < 1 ? 'Overdue: reply today' : `Overdue by ${days} ${days === 1 ? 'day' : 'days'}` }
  }
  return { overdue: false, text: `Reply by ${replyBy.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' })}` }
}

/** The answers in one line for staff ("Keeping my remote job · Buying · Health care · Household of 3"). */
export function answersLine(a: EligibilityAnswers): string | null {
  const parts = [
    a.work ? WORK_ANSWERS.find((x) => x.key === a.work)?.label : null,
    a.housing && a.housing !== 'not_sure' ? HOUSING_ANSWERS.find((x) => x.key === a.housing)?.label : null,
    a.field ? (a.field === 'other' ? 'Other field' : FIELD_LABELS[a.field]) : null,
    a.household ? `Household of ${a.household}` : null,
  ].filter(Boolean)
  return parts.length ? parts.join(' · ') : null
}

// ---- Introduction requests ----

export interface IntroInput { name: string; email: string; note: string | null }

export function validateIntro(raw: { name?: unknown; email?: unknown; note?: unknown }): { ok: true; value: IntroInput } | { ok: false; error: string } {
  const name = clean(raw.name, 120)
  if (!name) return { ok: false, error: 'Add your name so they know who to answer.' }
  const email = clean(raw.email, 200)?.toLowerCase() ?? null
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, error: 'Add an email address they can reply to, such as you@example.com.' }
  return { ok: true, value: { name, email, note: clean(raw.note, 1000) } }
}

/** A to-do line for an open request, the shape the other to-do helpers return ({ title, why, href }). */
export function introTodo(r: { name: string; fromName: string | null; createdAt: Date; kind?: string | null; resourceTitle?: string | null; replyBy?: Date | null }, href: string, now = new Date()) {
  const days = Math.max(0, Math.floor((now.getTime() - r.createdAt.getTime()) / 86_400_000))
  const application = r.kind === 'application'
  const due = replyStatus(r.replyBy ?? null, now)
  return {
    title: application ? `Answer ${r.name}'s application${r.resourceTitle ? ` for ${r.resourceTitle}` : ''}` : `Answer ${r.name}'s introduction request`,
    why: `${r.fromName ? `Moving from ${r.fromName}. ` : ''}Asked ${days === 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`} from your welcome page.${due ? ` ${due.text}.` : ''}`,
    href,
    overdue: !!due?.overdue,
  }
}

// ---- Remote-worker track (for move verification's "Recruited households") ----

/**
 * A remote worker moves and keeps their job, so they never answer "took a job in the region" yet the household was recruited.
 * Move verification (src/lib/workforce/move-verification.ts, being built) counts a household under the org's rule; for a person on
 * the remote track (remoteWorkerMemberIds in ./store.ts) the job part is met by keeping their remote job, and the move part is
 * the same as for everyone: self-reported for 'self_job', address-confirmed for the address rules.
 */
export function remoteCountsAsRecruited(s: { moved: string | null; addressConfirmed: boolean }, rule: 'address_job' | 'self_job' | 'address_employer'): boolean {
  if (s.moved !== 'yes') return false
  return rule === 'self_job' ? true : s.addressConfirmed
}
