// Bulk invites, pure parts (owner brief, 2026-12-21): a pasted list or a CSV of colleagues, partner organizations or member
// companies, read into rows, checked, de-duplicated and labeled for the preview before anything is sent. The server parses the
// same text again before it sends, so the preview and the send can never disagree. Client-safe.

import { parseCsv } from '@/lib/warn/csv'
import { isRoleAddress } from '@/lib/email/generic-address'
import { ECO_KINDS } from './ecosystem'
import { orgKindFor, orgPreset, personPreset, personPresetFor, type OrgPresetKey, type PersonPresetKey } from './access-presets'

export const MAX_STAFF_PER_SEND = 50
export const MAX_PARTNERS_PER_SEND = 100
export const MAX_COMPANIES_PER_IMPORT = 2000

const EMAIL_IN = /[A-Za-z0-9._%+'-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/
const EMAIL_EXACT = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export type RowStatus = 'ok' | 'duplicate' | 'invalid_email' | 'role_mailbox' | 'missing_name' | 'unknown_role'

export const STATUS_LABEL: Record<RowStatus, string> = {
  ok: 'Will invite',
  duplicate: 'Skipped: already in this list',
  invalid_email: 'Skipped: no valid email',
  role_mailbox: 'Skipped: a shared inbox (info@, hr@), not a person',
  missing_name: 'Skipped: no name',
  unknown_role: 'Skipped: access not recognized',
}

const headerKey = (h: string) => h.trim().toLowerCase().replace(/[^a-z]/g, '')

/** Finds the column for each field from a header row; -1 when absent. Null when the first row is not a header. */
function columns(first: string[], fields: Record<string, string[]>): Record<string, number> | null {
  const keys = first.map(headerKey)
  if (first.some((c) => EMAIL_IN.test(c))) return null
  const found: Record<string, number> = {}
  let any = false
  for (const [field, names] of Object.entries(fields)) {
    found[field] = keys.findIndex((k) => names.includes(k))
    if (found[field] >= 0) any = true
  }
  return any ? found : null
}

/** Rows from pasted text or a CSV: commas, tabs (pasted from a spreadsheet) or one entry per line. */
function rowsOf(text: string): string[][] {
  const clean = text.replace(/^\uFEFF/, '')
  const tabbed = clean.includes('\t') && !clean.includes(',')
  return tabbed ? clean.split(/\r?\n/).map((l) => l.split('\t').map((c) => c.trim())).filter((r) => r.some(Boolean)) : parseCsv(clean)
}

/** "Jane Doe <jane@x.org>" or a bare address in a cell: the address and what is left as a name. */
function splitNameEmail(cell: string): { email: string | null; name: string } {
  const m = cell.match(EMAIL_IN)
  if (!m) return { email: null, name: cell.trim() }
  const name = cell.replace(m[0], '').replace(/[<>"]/g, '').replace(/\s+/g, ' ').trim().replace(/[,;:-]$/, '').trim()
  return { email: m[0].toLowerCase(), name }
}

// ── Colleagues ──────────────────────────────────────────────────────────────

export interface StaffRow {
  line: number
  name: string | null
  email: string
  preset: PersonPresetKey
  status: RowStatus
}

const STAFF_FIELDS = { name: ['name', 'fullname', 'firstandlast'], first: ['firstname', 'first'], last: ['lastname', 'last', 'surname'], email: ['email', 'emailaddress', 'workemail', 'mail'], role: ['role', 'access', 'preset', 'permission', 'permissions', 'type'] }

/** Colleagues to invite: name, email and an access preset per row (the default when a row names none). */
export function parseStaffList(text: string, defaultPreset: PersonPresetKey): StaffRow[] {
  const rows = rowsOf(text)
  if (!rows.length) return []
  const cols = columns(rows[0], STAFF_FIELDS)
  const body = cols ? rows.slice(1) : rows
  const seen = new Set<string>()
  const out: StaffRow[] = []
  body.forEach((r, i) => {
    const line = i + (cols ? 2 : 1)
    let email: string | null = null
    let name = ''
    let roleCell: string | null = null
    if (cols) {
      const at = (k: string) => (cols[k] >= 0 ? (r[cols[k]] ?? '').trim() : '')
      const e = splitNameEmail(at('email'))
      email = e.email
      name = at('name') || [at('first'), at('last')].filter(Boolean).join(' ') || e.name
      roleCell = at('role') || null
    } else {
      // Without a header: the cell holding an address, a cell naming an access preset, and the rest as the name.
      const rest: string[] = []
      for (const c of r) {
        if (!email && EMAIL_IN.test(c)) {
          const e = splitNameEmail(c)
          email = e.email
          if (e.name) rest.push(e.name)
        } else if (!roleCell && personPresetFor(c)) roleCell = c
        else if (c) rest.push(c)
      }
      name = rest.join(' ').trim()
    }
    const preset = roleCell ? personPresetFor(roleCell) : personPreset(defaultPreset)
    const status: RowStatus = !email || !EMAIL_EXACT.test(email) ? 'invalid_email' : !preset ? 'unknown_role' : seen.has(email) ? 'duplicate' : isRoleAddress(email) ? 'role_mailbox' : 'ok'
    if (email) seen.add(email)
    out.push({ line, name: name || null, email: email ?? (r.join(' ').trim() || '(blank)'), preset: preset?.key ?? defaultPreset, status })
  })
  return out
}

// ── Partner organizations ──────────────────────────────────────────────────

export interface PartnerRow {
  line: number
  org: string
  kind: string
  preset: OrgPresetKey | null
  contactName: string | null
  email: string | null
  status: RowStatus
}

const PARTNER_FIELDS = {
  org: ['organization', 'org', 'orgname', 'organizationname', 'name', 'company', 'partner', 'partnername'],
  type: ['type', 'kind', 'category', 'orgtype', 'partnertype', 'access', 'preset'],
  contact: ['contact', 'contactname', 'person', 'fullname'],
  email: ['email', 'contactemail', 'emailaddress'],
}

export const orgKey = (name: string) => name.toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim()

/** Partner organizations to invite: name, kind (from the type column or the default preset), and an optional contact. */
export function parsePartnerList(text: string, defaultPreset: OrgPresetKey): PartnerRow[] {
  const rows = rowsOf(text)
  if (!rows.length) return []
  const cols = columns(rows[0], PARTNER_FIELDS)
  const body = cols ? rows.slice(1) : rows
  const fallback = orgPreset(defaultPreset)!
  const seen = new Set<string>()
  return body.map((r, i) => {
    const line = i + (cols ? 2 : 1)
    let org = ''
    let typeCell = ''
    let contact = ''
    let email: string | null = null
    if (cols) {
      const at = (k: string) => (cols[k] >= 0 ? (r[cols[k]] ?? '').trim() : '')
      org = at('org')
      typeCell = at('type')
      const e = splitNameEmail(at('email'))
      email = e.email
      contact = at('contact') || e.name
    } else {
      // Without a header: organization first, then any of type, contact name and email in any order.
      const [first = '', ...rest] = r
      org = first
      for (const c of rest) {
        if (!email && EMAIL_IN.test(c)) {
          const e = splitNameEmail(c)
          email = e.email
          if (e.name && !contact) contact = e.name
        } else if (!typeCell && orgKindFor(c, ECO_KINDS)) typeCell = c
        else if (!contact && c) contact = c
      }
    }
    const k = orgKindFor(typeCell, ECO_KINDS)
    const kind = k?.kind ?? fallback.kind
    const preset = k ? k.preset?.key ?? null : fallback.key
    const key = orgKey(org)
    const status: RowStatus = !org.trim() ? 'missing_name' : seen.has(key) ? 'duplicate' : email && !EMAIL_EXACT.test(email) ? 'invalid_email' : 'ok'
    if (key) seen.add(key)
    return { line, org: org.trim().slice(0, 160), kind, preset, contactName: contact.trim().slice(0, 120) || null, email, status }
  })
}

// ── Member companies ───────────────────────────────────────────────────────

export interface CompanyRow {
  line: number
  name: string
  industry: string | null
  city: string | null
  state: string | null
  contactName: string | null
  contactEmail: string | null
  status: RowStatus
}

const COMPANY_FIELDS = {
  name: ['name', 'company', 'companyname', 'organization', 'employer', 'business', 'member', 'membername'],
  industry: ['industry', 'categories', 'category', 'sector'],
  city: ['city', 'town'],
  state: ['state', 'st'],
  contact: ['contact', 'contactname', 'person'],
  email: ['email', 'contactemail', 'emailaddress'],
}

/** Member companies: a chamber's member list or a board's employer list. A row with no name is skipped. */
export function parseCompanyList(text: string): CompanyRow[] {
  const rows = rowsOf(text)
  if (!rows.length) return []
  const cols = columns(rows[0], COMPANY_FIELDS)
  const body = cols ? rows.slice(1) : rows
  const seen = new Set<string>()
  return body.map((r, i) => {
    const line = i + (cols ? 2 : 1)
    const at = (k: string, pos: number) => ((cols ? (cols[k] >= 0 ? r[cols[k]] : '') : r[pos]) ?? '').trim()
    const name = at('name', 0).slice(0, 120)
    // A member directory lists several categories in one cell ("Advertising/Marketing; Printing"): the first is the industry.
    const industry = at('industry', 1).split(/[;|]/)[0].trim().slice(0, 80) || null
    const state = at('state', 3).toUpperCase()
    const e = splitNameEmail(at('email', 5))
    const key = orgKey(name)
    const status: RowStatus = !name ? 'missing_name' : seen.has(key) ? 'duplicate' : 'ok'
    if (key) seen.add(key)
    return {
      line,
      name,
      industry,
      city: at('city', 2).slice(0, 80) || null,
      state: /^[A-Z]{2}$/.test(state) ? state : null,
      contactName: at('contact', 4).slice(0, 120) || e.name || null,
      contactEmail: e.email && EMAIL_EXACT.test(e.email) ? e.email : null,
      status,
    }
  })
}

/** How many rows each status has, for the preview's one-line summary. */
export function countStatuses(rows: { status: RowStatus }[]): { ok: number; skipped: number } {
  const ok = rows.filter((r) => r.status === 'ok').length
  return { ok, skipped: rows.length - ok }
}
