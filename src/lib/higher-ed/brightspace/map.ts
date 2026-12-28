// Pure helpers for the D2L Brightspace connector. Unit-tested in src/test/brightspace-map.test.ts.
//
// The college's Brightspace admin registers an OAuth 2.0 app for NextChapter (Admin Tools > Manage Extensibility >
// OAuth 2.0 > Register an app: Authorization grant, our Redirect URI, the scopes below, refresh tokens on), and an
// admin signs in once. Each night NextChapter reads the users enrolled at the organization level in the role the
// college names (Student, say), active only:
//   GET https://<brightspace>/d2l/api/lp/<ver>/enrollments/orgUnits/<orgId>/users/?roleId=<id>&isActive=true&bookmark=…
// a PagedResultSet { PagingInfo: { Bookmark, HasMoreItems }, Items: [ { User: {…}, Role: { Id, Code, Name } } ] }.
// https://docs.valence.desire2learn.com/res/enroll.html, https://docs.valence.desire2learn.com/basic/oauth2.html

export const AUTHORIZE_URL = 'https://auth.brightspace.com/oauth2/auth'
export const TOKEN_URL = 'https://auth.brightspace.com/core/connect/token'
export const BRIGHTSPACE_SCOPES = 'enrollment:orgunit:read role:detail:read'

/** The college's Brightspace address: school.brightspace.com or its own domain (d2l.school.edu). */
export function checkBrightspaceHost(raw: string): { host: string } | { error: string } {
  const s = raw.trim()
  if (!s) return { error: 'Enter your Brightspace address, the one you sign in to Brightspace at.' }
  let u: URL
  try {
    u = new URL(/^[a-z]+:\/\//i.test(s) ? s : `https://${s}`)
  } catch {
    return { error: 'That isn’t a web address. It looks like school.brightspace.com or d2l.school.edu.' }
  }
  if (u.protocol !== 'https:') return { error: 'The address must start with https://.' }
  if (u.username || u.password || u.port) return { error: 'Enter just the address, like school.brightspace.com.' }
  const host = u.hostname.toLowerCase()
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(host) || host === 'auth.brightspace.com') return { error: 'That isn’t a Brightspace address. It looks like school.brightspace.com or d2l.school.edu.' }
  return { host }
}

/** Brightspace OAuth client IDs are GUIDs; secrets are long strings of letters, digits and symbols. */
export const isClientId = (v: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v.trim())
export const isClientSecret = (v: string) => /^[\x21-\x7e]{20,200}$/.test(v.trim())

/** The role to read: its name or code, as Brightspace shows it. */
export const checkRoleName = (v: string) => {
  const s = v.trim()
  return /^[\p{L}\p{N} ._()&'-]{2,80}$/u.test(s) ? { roleName: s } : { error: 'Enter the role’s name as Brightspace shows it, such as Student.' }
}

/** The newest "lp" API version the site supports, from GET /d2l/api/versions/. */
export function lpVersion(body: unknown): string | null {
  if (!Array.isArray(body)) return null
  const lp = body.find((p) => p && typeof p === 'object' && String((p as { ProductCode?: unknown }).ProductCode).toLowerCase() === 'lp') as { LatestVersion?: unknown } | undefined
  const v = lp ? String(lp.LatestVersion ?? '') : ''
  return /^\d+\.\d+$/.test(v) ? v : null
}

const norm = (s: unknown) => String(s ?? '').trim().toLowerCase()

/** The role's ID from GET /d2l/api/lp/<ver>/roles/, matched by display name or code. */
export function findRoleId(roles: unknown, roleName: string): string | null {
  if (!Array.isArray(roles)) return null
  const want = norm(roleName)
  const hit = roles.find((r) => r && typeof r === 'object' && (norm((r as Record<string, unknown>).DisplayName) === want || norm((r as Record<string, unknown>).Code) === want)) as Record<string, unknown> | undefined
  return hit && hit.Identifier !== undefined ? String(hit.Identifier) : null
}

export type OrgUnitUser = {
  User?: { Identifier?: string; DisplayName?: string; EmailAddress?: string; OrgDefinedId?: string; UserName?: string }
  Role?: { Id?: number | string; Code?: string; Name?: string }
}

/** Whether an enrollment is in the chosen role (when the role's ID couldn't be read, the list is filtered here). */
export const inRole = (e: OrgUnitUser, roleName: string) => norm(e.Role?.Name) === norm(roleName) || norm(e.Role?.Code) === norm(roleName)

const text = (v: unknown) => (v === null || v === undefined ? '' : String(v).trim())
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** First and last name from a display name: "Last, First" or "First Last". */
export function splitName(display: string): { first: string; last: string } {
  const d = display.trim()
  const comma = d.indexOf(',')
  if (comma > 0) {
    const last = d.slice(0, comma).trim()
    const first = d.slice(comma + 1).trim()
    if (first && last) return { first, last }
  }
  const parts = d.split(/\s+/).filter(Boolean)
  return parts.length >= 2 ? { first: parts.slice(0, -1).join(' '), last: parts[parts.length - 1] } : { first: '', last: '' }
}

export type BrightspaceSkip = 'no_email' | 'no_name'

/** A roster record from an enrollment, or why it is left out. */
export function rosterRecord(e: OrgUnitUser, affiliation: 'ALUM' | 'STUDENT'): { record: Record<string, unknown> } | { skip: BrightspaceSkip } {
  const u = e.User ?? {}
  const email = (EMAIL.test(text(u.EmailAddress)) ? text(u.EmailAddress) : EMAIL.test(text(u.UserName)) ? text(u.UserName) : '').toLowerCase()
  if (!email) return { skip: 'no_email' }
  const { first, last } = splitName(text(u.DisplayName))
  const externalId = text(u.OrgDefinedId) || (text(u.Identifier) ? `d2l:${text(u.Identifier)}` : '')
  if (!first || !last || !externalId) return { skip: 'no_name' }
  return { record: { external_id: externalId, email, first_name: first, last_name: last, affiliation } }
}
