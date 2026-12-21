// Pure helpers for the Microsoft Entra ID (Microsoft 365) groups connector. Unit-tested in src/test/entra-map.test.ts.
//
// Many colleges keep their alumni (email for life) or students in a Microsoft 365 group, with the student ID in the
// user's employeeId. The college registers an app in its Entra ID with the application permissions GroupMember.Read.All
// and User.Read.All (admin consent) and a client secret; NextChapter reads the group's members, nested groups included:
//   GET https://graph.microsoft.com/v1.0/groups/<id>/transitiveMembers/microsoft.graph.user
//       ?$count=true&$top=999&$select=…   (ConsistencyLevel: eventual, required with an OData cast)
// following @odata.nextLink. https://learn.microsoft.com/graph/api/group-list-transitivemembers

export const GRAPH = 'https://graph.microsoft.com'
export const USER_SELECT = 'id,givenName,surname,displayName,mail,userPrincipalName,employeeId,accountEnabled'

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export const isGuid = (v: string) => GUID.test(v.trim())

/** A tenant is a GUID or a verified domain (northfield.edu, northfield.onmicrosoft.com). */
export const isTenant = (v: string) => isGuid(v) || /^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(v.trim())

/** Client secrets are 30-50 printable characters. */
export const isClientSecret = (v: string) => /^[\x21-\x7e]{20,200}$/.test(v.trim())

/** A group search: words only, so it is safe inside $search="displayName:…". */
export function checkSearch(raw: string): { q: string } | { error: string } {
  const q = raw.trim()
  if (!/^[\p{L}\p{N} ._&'(),-]{2,80}$/u.test(q)) return { error: 'Search for the group by a word in its name, such as Alumni.' }
  return { q: q.replace(/"/g, '') }
}

/** The groups search address. */
export const groupSearchPath = (q: string) => `/v1.0/groups?${new URLSearchParams({ $search: `"displayName:${q}"`, $select: 'id,displayName,description', $top: '50', $count: 'true' })}`

/** The first page of a group's user members. */
export const membersPath = (groupId: string) => `/v1.0/groups/${encodeURIComponent(groupId)}/transitiveMembers/microsoft.graph.user?${new URLSearchParams({ $count: 'true', $top: '999', $select: USER_SELECT })}`

/** The @odata.nextLink, only if it stays on Microsoft Graph. */
export function nextLink(v: unknown): string | null {
  if (typeof v !== 'string') return null
  try {
    const u = new URL(v)
    return u.origin === GRAPH ? u.toString() : null
  } catch {
    return null
  }
}

export type GraphUser = { id?: string; givenName?: string | null; surname?: string | null; displayName?: string | null; mail?: string | null; userPrincipalName?: string | null; employeeId?: string | null; accountEnabled?: boolean | null }

const text = (v: unknown) => (v === null || v === undefined ? '' : String(v).trim())
const EMAIL = /^[^\s@#]+@[^\s@]+\.[^\s@]+$/

export type EntraSkip = 'disabled' | 'no_email' | 'no_name'

/** A roster record from a group member, or why it is left out. */
export function rosterRecord(u: GraphUser, affiliation: 'ALUM' | 'STUDENT'): { record: Record<string, unknown> } | { skip: EntraSkip } {
  if (u.accountEnabled === false) return { skip: 'disabled' }
  // A guest's userPrincipalName is a mangled #EXT# name, never an address; mail is the real one.
  const email = (EMAIL.test(text(u.mail)) ? text(u.mail) : EMAIL.test(text(u.userPrincipalName)) ? text(u.userPrincipalName) : '').toLowerCase()
  if (!email) return { skip: 'no_email' }
  let first = text(u.givenName)
  let last = text(u.surname)
  if (!first || !last) {
    const parts = text(u.displayName).split(/\s+/).filter(Boolean)
    if (parts.length >= 2) {
      first = parts.slice(0, -1).join(' ')
      last = parts[parts.length - 1]
    }
  }
  const externalId = text(u.employeeId) || (text(u.id) ? `entra:${text(u.id)}` : '')
  if (!first || !last || !externalId) return { skip: 'no_name' }
  return { record: { external_id: externalId, email, first_name: first, last_name: last, affiliation } }
}
