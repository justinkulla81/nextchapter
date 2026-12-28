// Pure helpers for the Okta groups connector. Unit-tested in src/test/okta-map.test.ts.
//
// Many colleges run student and alumni sign-in on Okta and keep their alumni (or students) in an Okta group, with the
// student ID in the profile's employeeNumber. An Okta admin with the Read-Only Administrator role creates an API token
// (Security > API > Tokens); NextChapter lists the groups by name and reads the chosen group's members:
//   GET https://<org>.okta.com/api/v1/groups?q=<name>&limit=50
//   GET https://<org>.okta.com/api/v1/groups/<id>/users?limit=200    (Authorization: SSWS <token>)
// following the Link header's rel="next". https://developer.okta.com/docs/api/openapi/okta-management/management/tag/Group/

/** The college's Okta address: northfield.okta.com (or oktapreview, okta-emea) or its custom domain (login.northfield.edu). */
export function checkOktaHost(raw: string): { host: string } | { error: string } {
  const s = raw.trim()
  if (!s) return { error: 'Enter your Okta address, such as northfield.okta.com.' }
  let u: URL
  try {
    u = new URL(/^[a-z]+:\/\//i.test(s) ? s : `https://${s}`)
  } catch {
    return { error: 'That isn’t a web address. It looks like northfield.okta.com.' }
  }
  if (u.protocol !== 'https:') return { error: 'The address must start with https://.' }
  if (u.username || u.password || u.port) return { error: 'Enter just the address, like northfield.okta.com.' }
  // The admin console address (northfield-admin.okta.com) is the same org without -admin.
  const host = u.hostname.toLowerCase().replace(/-admin(\.(okta|oktapreview|okta-emea)\.com)$/, '$1')
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(host)) return { error: 'That isn’t an Okta address. It looks like northfield.okta.com.' }
  return { host }
}

/** Okta API tokens are about 42 characters of letters, digits, _ and -. */
export const isApiToken = (v: string) => /^[A-Za-z0-9_-]{30,100}$/.test(v.trim())

/** Okta group IDs: 00g followed by letters and digits. */
export const isGroupId = (v: string) => /^00g[A-Za-z0-9]{10,30}$/.test(v.trim())

/** A group search: words only (q matches the start of a group's name). */
export function checkSearch(raw: string): { q: string } | { error: string } {
  const q = raw.trim()
  if (!/^[\p{L}\p{N} ._&'(),-]{2,80}$/u.test(q)) return { error: 'Search for the group by the start of its name, such as Alumni.' }
  return { q }
}

export const groupSearchPath = (q: string) => `/api/v1/groups?${new URLSearchParams({ q, limit: '50' })}`
export const membersPath = (groupId: string) => `/api/v1/groups/${encodeURIComponent(groupId)}/users?limit=200`

/** The Link header's rel="next", only if it stays on the same Okta and the same group's members. */
export function nextLink(header: string | null, host: string, groupId: string): string | null {
  if (!header) return null
  for (const part of header.split(',')) {
    const m = part.match(/<([^>]+)>\s*;\s*rel="?next"?/)
    if (!m) continue
    try {
      const u = new URL(m[1])
      return u.protocol === 'https:' && u.hostname.toLowerCase() === host && u.pathname === `/api/v1/groups/${groupId}/users` ? u.toString() : null
    } catch {
      return null
    }
  }
  return null
}

export type OktaGroup = { id?: string; profile?: { name?: string | null } | null }
export type OktaUser = {
  id?: string
  status?: string | null
  profile?: { firstName?: string | null; lastName?: string | null; email?: string | null; secondEmail?: string | null; login?: string | null; employeeNumber?: string | null } | null
}

const text = (v: unknown) => (v === null || v === undefined ? '' : String(v).trim())
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export type OktaSkip = 'deactivated' | 'no_email' | 'no_name'

/** A roster record from a group member, or why it is left out. */
export function rosterRecord(u: OktaUser, affiliation: 'ALUM' | 'STUDENT'): { record: Record<string, unknown> } | { skip: OktaSkip } {
  if (u.status === 'DEPROVISIONED' || u.status === 'SUSPENDED') return { skip: 'deactivated' }
  const p = u.profile ?? {}
  const email = ([p.email, p.secondEmail, p.login].map(text).find((x) => EMAIL.test(x)) ?? '').toLowerCase()
  if (!email) return { skip: 'no_email' }
  const first = text(p.firstName)
  const last = text(p.lastName)
  const externalId = text(p.employeeNumber) || (text(u.id) ? `okta:${text(u.id)}` : '')
  if (!first || !last || !externalId) return { skip: 'no_name' }
  return { record: { external_id: externalId, email, first_name: first, last_name: last, affiliation } }
}
