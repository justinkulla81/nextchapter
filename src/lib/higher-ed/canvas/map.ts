// Pure helpers for the Canvas LMS connector. Unit-tested in src/test/canvas-map.test.ts.
//
// Canvas is where most colleges' current students are, each with the student ID from the college's records system
// (sis_user_id), so it is the way in for a college whose records system has no API we can read. The college's Canvas
// admin creates an API developer key for NextChapter (its redirect URI is ours), a Canvas account admin signs in once
// through Canvas's OAuth 2 flow, and each night NextChapter lists the account's users with a student enrollment:
//   GET https://<canvas>/api/v1/accounts/self/users?enrollment_type=student&sort=id&order=asc&per_page=100
// following the Link header's rel="next". https://canvas.instructure.com/doc/api/users.html

/** The college's Canvas address: school.instructure.com or its own domain (canvas.school.edu). */
export function checkCanvasHost(raw: string): { host: string } | { error: string } {
  const s = raw.trim()
  if (!s) return { error: 'Enter your Canvas address, the one you sign in to Canvas at.' }
  let u: URL
  try {
    u = new URL(/^[a-z]+:\/\//i.test(s) ? s : `https://${s}`)
  } catch {
    return { error: 'That isn’t a web address. It looks like school.instructure.com or canvas.school.edu.' }
  }
  if (u.protocol !== 'https:') return { error: 'The address must start with https://.' }
  if (u.username || u.password || u.port) return { error: 'Enter just the address, like school.instructure.com.' }
  const host = u.hostname.toLowerCase()
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(host)) return { error: 'That isn’t a Canvas address. It looks like school.instructure.com or canvas.school.edu.' }
  return { host }
}

/** Developer key IDs are numbers (10000000000123); keys (the secret) are letters and digits. */
export const isClientId = (v: string) => /^\d{1,25}$/.test(v.trim())
export const isClientSecret = (v: string) => /^[A-Za-z0-9~_-]{20,200}$/.test(v.trim())

/** The scope NextChapter asks for, used when the developer key enforces scopes. */
export const CANVAS_SCOPE = 'url:GET|/api/v1/accounts/:account_id/users'

/** The rel="next" address from a Link header, only if it stays on the college's Canvas. */
export function nextLink(header: string | null, host: string): string | null {
  if (!header) return null
  for (const part of header.split(',')) {
    const m = /<([^>]+)>\s*;\s*rel="?next"?/i.exec(part)
    if (!m) continue
    try {
      const u = new URL(m[1])
      return u.protocol === 'https:' && u.hostname.toLowerCase() === host ? u.toString() : null
    } catch {
      return null
    }
  }
  return null
}

export type CanvasUser = {
  id?: number | string
  name?: string
  sortable_name?: string
  first_name?: string
  last_name?: string
  short_name?: string
  sis_user_id?: string | null
  login_id?: string | null
  email?: string | null
}

const text = (v: unknown) => (v === null || v === undefined ? '' : String(v).trim())
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** First and last name: Canvas's own fields, else "Last, First" from sortable_name, else the display name split. */
export function splitName(u: CanvasUser): { first: string; last: string } {
  const first = text(u.first_name)
  const last = text(u.last_name)
  if (first && last) return { first, last }
  const sortable = text(u.sortable_name)
  const comma = sortable.indexOf(',')
  if (comma > 0) {
    const l = sortable.slice(0, comma).trim()
    const f = sortable.slice(comma + 1).trim()
    if (l && f) return { first: f, last: l }
  }
  const parts = text(u.name).split(/\s+/).filter(Boolean)
  return parts.length >= 2 ? { first: parts.slice(0, -1).join(' '), last: parts[parts.length - 1] } : { first: '', last: '' }
}

export type CanvasSkip = 'no_email' | 'no_name'

/** A roster record from a Canvas user, or why it is left out. Canvas holds current students. */
export function rosterRecord(u: CanvasUser): { record: Record<string, unknown> } | { skip: CanvasSkip } {
  const email = (EMAIL.test(text(u.email)) ? text(u.email) : EMAIL.test(text(u.login_id)) ? text(u.login_id) : '').toLowerCase()
  if (!email) return { skip: 'no_email' }
  const { first, last } = splitName(u)
  const externalId = text(u.sis_user_id) || (text(u.id) ? `canvas:${text(u.id)}` : '')
  if (!first || !last || !externalId) return { skip: 'no_name' }
  return { record: { external_id: externalId, email, first_name: first, last_name: last, affiliation: 'STUDENT' } }
}
