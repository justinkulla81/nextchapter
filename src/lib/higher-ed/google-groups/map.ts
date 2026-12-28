// Pure helpers for the Google Workspace groups connector. Unit-tested in src/test/google-groups-map.test.ts.
//
// Many colleges keep their alumni (email for life) or students in a Google group. The college creates a service
// account in its own Google Cloud project with a JSON key, and its super admin grants the account domain-wide
// delegation for three read-only Directory scopes (Admin console > Security > Access and data control > API controls >
// Manage Domain Wide Delegation). NextChapter signs in as the service account acting for an admin the college names,
// reads the group's members (nested groups included) and matches them to the domain's users for names and the
// organization external ID (the student ID). Read only: Google refuses any write with these scopes.
// https://developers.google.com/workspace/admin/directory/reference/rest/v1/members/list
// https://developers.google.com/identity/protocols/oauth2/service-account

export const DIRECTORY = 'https://admin.googleapis.com/admin/directory/v1'
export const TOKEN_URL = 'https://oauth2.googleapis.com/token'
export const GOOGLE_SCOPES = [
  'https://www.googleapis.com/auth/admin.directory.group.readonly',
  'https://www.googleapis.com/auth/admin.directory.group.member.readonly',
  'https://www.googleapis.com/auth/admin.directory.user.readonly',
]

export type ServiceKey = { clientEmail: string; privateKey: string; clientId: string }

/** The service account's JSON key, as Google Cloud downloads it. */
export function parseServiceKey(raw: string): ServiceKey | { error: string } {
  let j: Record<string, unknown>
  try {
    j = JSON.parse(raw.trim()) as Record<string, unknown>
  } catch {
    return { error: 'Paste the whole JSON key file the service account’s Keys tab downloads (it starts with {).' }
  }
  if (j.type !== 'service_account') return { error: 'That JSON isn’t a service account key. Create a key on the service account’s Keys tab, type JSON.' }
  const clientEmail = String(j.client_email ?? '')
  const privateKey = String(j.private_key ?? '')
  const clientId = String(j.client_id ?? '')
  if (!/^[^\s@]+@[a-z0-9-]+\.iam\.gserviceaccount\.com$/.test(clientEmail)) return { error: 'The key has no service account email (client_email).' }
  if (!/-----BEGIN PRIVATE KEY-----[\s\S]+-----END PRIVATE KEY-----/.test(privateKey)) return { error: 'The key has no private key (private_key).' }
  if (!/^\d{10,30}$/.test(clientId)) return { error: 'The key has no client ID (client_id).' }
  return { clientEmail, privateKey, clientId }
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
export const isEmail = (v: string) => EMAIL.test(v.trim())

/** The group's address (alumni@school.edu). */
export const checkGroupEmail = (v: string) => (isEmail(v) ? { groupKey: v.trim().toLowerCase() } : { error: 'Enter the group’s email address, such as alumni@yourcollege.edu.' })

export const membersPath = (groupKey: string, pageToken?: string) =>
  `${DIRECTORY}/groups/${encodeURIComponent(groupKey)}/members?${new URLSearchParams({ includeDerivedMembership: 'true', maxResults: '200', ...(pageToken ? { pageToken } : {}) })}`

/** The domain's users, 500 a page, only the fields we use. */
export const usersPath = (pageToken?: string) =>
  `${DIRECTORY}/users?${new URLSearchParams({ customer: 'my_customer', maxResults: '500', projection: 'full', viewType: 'admin_view', fields: 'nextPageToken,users(id,primaryEmail,name(givenName,familyName),suspended,archived,externalIds)', ...(pageToken ? { pageToken } : {}) })}`

export type Member = { id?: string; email?: string; type?: string; status?: string }
export type DirectoryUser = { id?: string; primaryEmail?: string; name?: { givenName?: string; familyName?: string }; suspended?: boolean; archived?: boolean; externalIds?: { value?: string; type?: string; customType?: string }[] }

const text = (v: unknown) => (v === null || v === undefined ? '' : String(v).trim())

/** The student ID: the organization external ID (Employee ID in the Admin console), else a custom one named for it. */
export function studentId(u: DirectoryUser): string {
  const ids = u.externalIds ?? []
  const org = ids.find((x) => x.type === 'organization' && text(x.value))
  if (org) return text(org.value)
  const custom = ids.find((x) => x.type === 'custom' && /student|sis|banner|colleague|emplid/i.test(text(x.customType)) && text(x.value))
  return custom ? text(custom.value) : ''
}

export type GoogleSkip = 'suspended' | 'outside_domain' | 'no_name'

/** A roster record from a member and the domain user behind it, or why it is left out. */
export function rosterRecord(m: Member, u: DirectoryUser | undefined, affiliation: 'ALUM' | 'STUDENT'): { record: Record<string, unknown> } | { skip: GoogleSkip } {
  // A member from outside the domain (a personal address) has no directory record, so no name to file them under.
  if (!u) return { skip: 'outside_domain' }
  if (u.suspended || u.archived) return { skip: 'suspended' }
  const email = (EMAIL.test(text(u.primaryEmail)) ? text(u.primaryEmail) : text(m.email)).toLowerCase()
  const first = text(u.name?.givenName)
  const last = text(u.name?.familyName)
  const externalId = studentId(u) || (text(u.id) ? `google:${text(u.id)}` : '')
  if (!EMAIL.test(email) || !first || !last || !externalId) return { skip: 'no_name' }
  return { record: { external_id: externalId, email, first_name: first, last_name: last, affiliation } }
}
