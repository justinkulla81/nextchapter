// Pure helpers for the Slate connector: checking the addresses a Slate admin pastes, reading a query's rows, and the
// rows sent back to the source format. Unit-tested in src/test/slate-map.test.ts.

import { createHash } from 'node:crypto'

export type SlateUrlKind = 'query' | 'import'

/**
 * A pasted Slate address, checked: https, no login in the address, and the path Slate uses for a query web service
 * (/manage/query/run or the older /manage/query/process) or a source format upload (/manage/service/import). A query is
 * always asked for JSON. Returns the cleaned URL or what is wrong, in words the admin can act on.
 */
export function checkSlateUrl(raw: string, kind: SlateUrlKind): { url: string; host: string } | { error: string } {
  const label = kind === 'query' ? 'query' : 'source format'
  let u: URL
  try {
    u = new URL(raw.trim())
  } catch {
    return { error: `The ${label} address isn’t a web address. Copy it from Slate as it is shown.` }
  }
  if (u.protocol !== 'https:') return { error: `The ${label} address must start with https://.` }
  if (u.username || u.password) return { error: 'Leave the login out of the address and put it in the username and password boxes.' }
  const path = u.pathname.toLowerCase().replace(/\/+$/, '')
  if (kind === 'query') {
    if (path !== '/manage/query/run' && path !== '/manage/query/process') {
      return { error: 'That isn’t a query web service address. In Slate, open the query, then Edit Query, then Web Services, and copy the address shown there.' }
    }
    if (!u.searchParams.get('id')) return { error: 'The query address has no id=. Copy the whole address from Slate.' }
    u.searchParams.set('output', 'json')
  } else {
    if (path !== '/manage/service/import') {
      return { error: 'That isn’t a source format upload address. In Slate, open Source Formats, pick the format, then Web Services, and copy the address shown there.' }
    }
    if (!u.searchParams.get('format')) return { error: 'The upload address has no format=. Copy the whole address from Slate.' }
    u.searchParams.set('cmd', 'load')
  }
  return { url: u.toString(), host: u.hostname.toLowerCase() }
}

/** Slate names its rows "row"; one row comes back as an object, none as a missing key. Keys are normalized like CSV headers. */
export function queryRows(body: unknown): Record<string, unknown>[] | null {
  if (!body || typeof body !== 'object') return null
  const row = (body as { row?: unknown }).row
  const list = row === undefined || row === null ? [] : Array.isArray(row) ? row : [row]
  if (!list.every((r) => r && typeof r === 'object')) return null
  return list.map((r) => Object.fromEntries(Object.entries(r as Record<string, unknown>).map(([k, v]) => [k.trim().toLowerCase().replace(/\s+/g, '_'), v])))
}

/** Columns the roster query must have (the roster file's own names). */
export const ROSTER_REQUIRED = ['external_id', 'email', 'first_name', 'last_name', 'affiliation'] as const
export const GIFT_REQUIRED = ['external_id', 'gift_date', 'amount'] as const

/** The columns a query is missing, judged on its first row (no rows: nothing to judge yet). */
export function missingColumns(rows: Record<string, unknown>[], required: readonly string[]): string[] {
  if (!rows.length) return []
  return required.filter((c) => !(c in rows[0]))
}

/** Slate dates come back as text in the format the query chose; gifts need YYYY-MM-DD. Accepts M/D/YYYY too. */
export function isoDay(v: unknown): unknown {
  if (typeof v !== 'string') return v
  const s = v.trim()
  const us = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/)
  if (us) return `${us[3]}-${us[1].padStart(2, '0')}-${us[2].padStart(2, '0')}`
  const iso = s.match(/^(\d{4}-\d{2}-\d{2})/)
  return iso ? iso[1] : s
}

/** The fields of the CRM updates export that go back to Slate. Never the transition itself: only do-not-solicit. */
export type PushSource = { external_id: string | null; email: string; employer: string | null; title: string | null; start_date: Date | null; do_not_solicit: boolean }

export type PushRow = { external_id: string; email: string; employer: string; title: string; start_date: string; do_not_solicit: string; updated: string }

const day = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : '')

/** One row for the source format, or null when the alum has shared nothing to send. Every value is text (Slate turns JSON into XML). */
export function pushRow(r: PushSource, now = new Date()): PushRow | null {
  if (!r.external_id) return null
  if (!r.employer && !r.title && !r.do_not_solicit) return null
  return { external_id: r.external_id, email: r.email, employer: r.employer ?? '', title: r.title ?? '', start_date: day(r.start_date), do_not_solicit: r.do_not_solicit ? 'Y' : 'N', updated: day(now) }
}

/** What decides whether a row is sent again: everything but the date it was sent. */
export function rowHash(r: PushSource): string {
  return createHash('sha256')
    .update([r.employer ?? '', r.title ?? '', day(r.start_date), r.do_not_solicit ? 1 : 0].join('|').toLowerCase())
    .digest('hex')
    .slice(0, 32)
}

/** A roster member as the database holds them, the fields an import writes. */
export type HeldMember = { externalId: string | null; email: string; firstName: string | null; lastName: string | null; affiliation: string; classYear: number | null; degree: string | null; major: string | null; school: string | null; department: string | null; lastKnownEmployer: string | null; lastKnownTitle: string | null; doNotContact: boolean }

type IncomingRow = { externalId: string; email: string; firstName: string; lastName: string; affiliation: string; classYear: number | null; degree: string | null; major: string | null; school?: string | null; department?: string | null; employer?: string | null; title?: string | null; doNotContact: boolean }

/**
 * True when importing this row would change nothing, so the nightly read of a whole Slate query only writes what moved.
 * A column the query doesn't have (undefined) leaves the roster's value alone, so it can't differ.
 */
export function sameAsHeld(r: IncomingRow, m: HeldMember | undefined): boolean {
  if (!m) return false
  const eq = (a: unknown, b: unknown) => (a ?? null) === (b ?? null)
  const opt = (v: string | null | undefined, held: string | null) => v === undefined || eq(v, held)
  return (
    eq(m.externalId, r.externalId) && m.email.toLowerCase() === r.email && eq(m.firstName, r.firstName) && eq(m.lastName, r.lastName) &&
    m.affiliation === r.affiliation && eq(m.classYear, r.classYear) && eq(m.degree, r.degree) && eq(m.major, r.major) &&
    opt(r.school, m.school) && opt(r.department, m.department) && opt(r.employer, m.lastKnownEmployer) && opt(r.title, m.lastKnownTitle) &&
    m.doNotContact === r.doNotContact
  )
}
