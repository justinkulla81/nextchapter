// Pure helpers for the Emma connector. Unit-tested in src/test/emma-map.test.ts.
//
// Many university alumni and advancement offices send their email with Emma (Marigold), keeping alumni in a member
// group with first and last name, and often a student ID or class year, as fields. An account user generates an API
// key (Account settings, API Key tab, Generate API Key): a public and a private key, sent as HTTP Basic, with the
// account ID as the first part of every path. NextChapter lists the groups, then reads the chosen one's members, 500
// a call (start and end):
//   GET https://api.e2ma.net/<account>/groups?group_types=g,h
//   GET https://api.e2ma.net/<account>/fields
//   GET https://api.e2ma.net/<account>/groups/<group>/members?start=N&end=N+500
// https://api.myemma.com/api/external/members.html, https://api.myemma.com/pagination.html

export const API_BASE = 'https://api.e2ma.net'
export const PER_PAGE = 500

export const isAccountId = (v: string) => /^\d{1,12}$/.test(v.trim())
export const isKey = (v: string) => /^[A-Za-z0-9]{8,64}$/.test(v.trim())
export const isGroupId = (v: string) => /^\d{1,15}$/.test(v.trim())

export const groupsPath = (account: string) => `/${account}/groups?${new URLSearchParams({ group_types: 'g,h' })}`
export const fieldsPath = (account: string) => `/${account}/fields`
export const membersPath = (account: string, group: string, start: number) => `/${account}/groups/${group}/members?${new URLSearchParams({ start: String(start), end: String(start + PER_PAGE) })}`

export type EmmaField = { shortcut_name?: string | null; display_name?: string | null }
export type FieldMap = { first: string; last: string; studentId: string | null; studentIdLabel: string | null; classYear: string | null }

/** Which fields hold the name, the student ID and the class year, found by shortcut or display name. */
export function fieldMap(fields: EmmaField[]): FieldMap {
  const all = fields.filter((f): f is EmmaField & { shortcut_name: string } => typeof f.shortcut_name === 'string' && !!f.shortcut_name)
  const find = (re: RegExp) => all.find((f) => re.test(f.shortcut_name) || re.test(String(f.display_name ?? '')))
  const has = (n: string) => all.some((f) => f.shortcut_name === n)
  const sid = find(/student[\s_-]*(id|number|no)|^sid$|\bsis\b|banner|colleague|emplid|alumni[\s_-]*id|constituent[\s_-]*id|id[\s_-]*number/i)
  return {
    first: has('first_name') ? 'first_name' : (find(/first[\s_-]*name/i)?.shortcut_name ?? 'first_name'),
    last: has('last_name') ? 'last_name' : (find(/last[\s_-]*name|surname/i)?.shortcut_name ?? 'last_name'),
    studentId: sid?.shortcut_name ?? null,
    studentIdLabel: sid ? String(sid.display_name || sid.shortcut_name) : null,
    classYear: find(/class[\s_-]*(of|year)|grad(uation)?[\s_-]*(year|yr)|^classyr$|^year$/i)?.shortcut_name ?? null,
  }
}

export type EmmaMember = { member_id?: number | string; email?: string | null; status?: string | null; member_status_id?: string | null; fields?: Record<string, unknown> | null; deleted_at?: string | null }

const text = (v: unknown) => (v === null || v === undefined ? '' : String(v).trim())
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export type EmmaSkip = 'deleted' | 'bounced' | 'no_email' | 'no_name'

/** A roster record from a group member, or why it is left out. */
export function rosterRecord(m: EmmaMember, map: FieldMap, affiliation: 'ALUM' | 'STUDENT'): { record: Record<string, unknown> } | { skip: EmmaSkip } {
  if (m.deleted_at) return { skip: 'deleted' }
  // Error: the address bounces, so it reaches no one.
  if (m.member_status_id === 'e' || m.status === 'error') return { skip: 'bounced' }
  const email = text(m.email).toLowerCase()
  if (!EMAIL.test(email)) return { skip: 'no_email' }
  const f = m.fields ?? {}
  const first = text(f[map.first])
  const last = text(f[map.last])
  const externalId = (map.studentId && text(f[map.studentId])) || (text(m.member_id) ? `emma:${text(m.member_id)}` : '')
  if (!first || !last || !externalId) return { skip: 'no_name' }
  const record: Record<string, unknown> = { external_id: externalId, email, first_name: first, last_name: last, affiliation }
  const year = map.classYear ? text(f[map.classYear]).match(/\b(19|20)\d{2}\b/)?.[0] : undefined
  if (year) record.class_year = year
  // Someone who opted out of the college's email asked not to be emailed: that carries over.
  if (m.member_status_id === 'o' || m.status === 'opt-out') record.do_not_contact = 'true'
  return { record }
}
