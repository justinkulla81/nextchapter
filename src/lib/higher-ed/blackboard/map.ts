// Pure helpers for the Blackboard Learn connector. Unit-tested in src/test/blackboard-map.test.ts.
//
// Blackboard Learn holds a college's students, and at many colleges its alumni, each with an institution role (STUDENT,
// ALUMNI or one the college made) and the student ID from the records system. The college registers an application on
// the Anthology Developer Portal (developer.anthology.com), which gives it an Application ID, key and secret. A Learn
// system admin adds the Application ID under System Admin > REST API Integrations, with a Learn user whose role can
// view users and institution roles. NextChapter signs in with the key and secret (client credentials) and lists users:
//   POST https://<learn>/learn/api/public/v1/oauth2/token        grant_type=client_credentials, Basic key:secret
//   GET  https://<learn>/learn/api/public/v1/institutionRoles
//   GET  https://<learn>/learn/api/public/v1/users?institutionRoleIds=<role>&limit=100&fields=…
// following paging.nextPage. https://developer.anthology.com/portal/displayApi/Learn

export const API = '/learn/api/public/v1'
export const USER_FIELDS = 'id,externalId,studentId,userName,name.given,name.family,contact.email,contact.institutionEmail,availability.available,institutionRoleIds'

/** The college's Learn address: school.blackboard.com or its own domain (learn.school.edu). */
export function checkLearnHost(raw: string): { host: string } | { error: string } {
  const s = raw.trim()
  if (!s) return { error: 'Enter your Blackboard address, the one you sign in to Blackboard at.' }
  let u: URL
  try {
    u = new URL(/^[a-z]+:\/\//i.test(s) ? s : `https://${s}`)
  } catch {
    return { error: 'That isn’t a web address. It looks like school.blackboard.com or learn.school.edu.' }
  }
  if (u.protocol !== 'https:') return { error: 'The address must start with https://.' }
  if (u.username || u.password || u.port) return { error: 'Enter just the address, like school.blackboard.com.' }
  const host = u.hostname.toLowerCase()
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(host)) return { error: 'That isn’t a Blackboard address. It looks like school.blackboard.com or learn.school.edu.' }
  return { host }
}

/** The application key is a UUID; the secret is letters and digits. */
export const isAppKey = (v: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v.trim())
export const isAppSecret = (v: string) => /^[A-Za-z0-9_-]{16,200}$/.test(v.trim())

/** A role key as Learn stores it (STUDENT, ALUMNI, a custom one). */
export const isRoleId = (v: string) => /^[A-Za-z0-9_.-]{1,100}$/.test(v.trim())

/** The first page of users in a role. */
export const usersPath = (roleId: string) => `${API}/users?${new URLSearchParams({ institutionRoleIds: roleId, limit: '100', sort: 'externalId', fields: USER_FIELDS })}`

/** paging.nextPage (a path, or an address on the same Learn), only if it stays on the users endpoint of that Learn. */
export function nextPage(v: unknown, host: string): string | null {
  if (typeof v !== 'string' || !v) return null
  try {
    const u = new URL(v, `https://${host}`)
    return u.protocol === 'https:' && u.hostname.toLowerCase() === host && u.pathname === `${API}/users` ? u.toString() : null
  } catch {
    return null
  }
}

export type LearnRole = { id?: string; roleId?: string; name?: string; custom?: boolean }

/** The roles to offer, the likeliest first: alumni, then students, then the rest by name. */
export function roleChoices(roles: LearnRole[]): { id: string; name: string }[] {
  const rank = (r: { id: string; name: string }) => (/alum/i.test(`${r.id} ${r.name}`) ? 0 : /student/i.test(`${r.id} ${r.name}`) ? 1 : 2)
  return roles
    .filter((r): r is LearnRole & { roleId: string } => typeof r.roleId === 'string' && isRoleId(r.roleId))
    .map((r) => ({ id: r.roleId, name: String(r.name || r.roleId).slice(0, 200) }))
    .sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name))
}

export type LearnUser = {
  id?: string
  externalId?: string | null
  studentId?: string | null
  userName?: string | null
  name?: { given?: string | null; family?: string | null } | null
  contact?: { email?: string | null; institutionEmail?: string | null } | null
  availability?: { available?: string | null } | null
  institutionRoleIds?: string[] | null
}

const text = (v: unknown) => (v === null || v === undefined ? '' : String(v).trim())
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export type LearnSkip = 'not_in_role' | 'no_email' | 'no_name'

/** A roster record from a Learn user, or why it is left out. */
export function rosterRecord(u: LearnUser, roleId: string, affiliation: 'ALUM' | 'STUDENT'): { record: Record<string, unknown> } | { skip: LearnSkip } {
  // Older Learn releases ignore the role filter, so the role is checked here too.
  if (Array.isArray(u.institutionRoleIds) && !u.institutionRoleIds.some((r) => r.toLowerCase() === roleId.toLowerCase())) return { skip: 'not_in_role' }
  // Availability is not a filter: colleges often make an alum's Learn account unavailable after graduation.
  // An alum's own address is the one that still works after graduation, so it comes first.
  const personal = text(u.contact?.email)
  const school = text(u.contact?.institutionEmail)
  const email = (EMAIL.test(personal) ? personal : EMAIL.test(school) ? school : '').toLowerCase()
  if (!email) return { skip: 'no_email' }
  const first = text(u.name?.given)
  const last = text(u.name?.family)
  const externalId = text(u.studentId) || text(u.externalId) || (text(u.id) ? `blackboard:${text(u.id)}` : '')
  if (!first || !last || !externalId) return { skip: 'no_name' }
  return { record: { external_id: externalId, email, first_name: first, last_name: last, affiliation } }
}
