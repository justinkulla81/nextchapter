// Pure helpers for the Constant Contact connector. Unit-tested in src/test/constant-contact-map.test.ts.
//
// Many alumni offices keep their alumni mailing list in Constant Contact, as a contact list, often with a student ID
// or class year as a custom field. The college creates its own app in Constant Contact's developer portal with our
// redirect URI, gives us its API key and secret, and an account user signs in once (OAuth 2 authorization code, scope
// contact_data and offline_access for a refresh token). NextChapter then lists the contact lists and reads the chosen
// one's contacts, 500 a call, following _links.next:
//   GET https://api.cc.email/v3/contact_lists?limit=500&include_membership_count=all
//   GET https://api.cc.email/v3/contact_custom_fields?limit=100
//   GET https://api.cc.email/v3/contacts?lists=<id>&include=custom_fields&limit=500
// https://developer.constantcontact.com/api_reference/index.html

export const API_BASE = 'https://api.cc.email/v3'
export const AUTHORIZE_URL = 'https://authz.constantcontact.com/oauth2/default/v1/authorize'
export const TOKEN_URL = 'https://authz.constantcontact.com/oauth2/default/v1/token'
export const REVOKE_URL = 'https://authz.constantcontact.com/oauth2/default/v1/revoke'
export const SCOPE = 'contact_data offline_access'
export const PER_PAGE = 500

/** An app's API key is a UUID; older keys are 24 or so letters and digits. */
export const isClientId = (v: string) => /^[A-Za-z0-9-]{16,64}$/.test(v.trim())
export const isClientSecret = (v: string) => /^\S{8,200}$/.test(v.trim())
export const isListId = (v: string) => /^[0-9a-f-]{36}$/i.test(v.trim())

export const listsPath = () => `/contact_lists?${new URLSearchParams({ limit: '500', include_membership_count: 'all', status: 'active' })}`
export const customFieldsPath = () => `/contact_custom_fields?${new URLSearchParams({ limit: '100' })}`
export const contactsPath = (listId: string) => `/contacts?${new URLSearchParams({ lists: listId, include: 'custom_fields', limit: String(PER_PAGE) })}`

/** The next page's address from _links.next.href, only if it is another contacts page on api.cc.email. */
export function nextHref(href: unknown): string | null {
  if (typeof href !== 'string' || !href) return null
  try {
    const u = new URL(href, 'https://api.cc.email')
    if (u.protocol !== 'https:' || u.host !== 'api.cc.email' || u.pathname !== '/v3/contacts') return null
    return `${u.pathname.slice(3)}${u.search}`
  } catch {
    return null
  }
}

export type CustomField = { custom_field_id?: string; label?: string | null; name?: string | null }
export type FieldMap = { studentId: string | null; classYear: string | null; studentIdLabel: string | null }

/** Which custom fields hold the student ID and the class year, found by label or name. */
export function fieldMap(fields: CustomField[]): FieldMap {
  const all = fields.filter((f): f is CustomField & { custom_field_id: string } => typeof f.custom_field_id === 'string' && !!f.custom_field_id)
  const find = (re: RegExp) => all.find((f) => re.test(String(f.label ?? '')) || re.test(String(f.name ?? '')))
  const sid = find(/student\s*_?(id|number|no)|^sid$|\bsis\b|banner|colleague|emplid|alumni\s*_?id|constituent\s*_?id|id\s*_?number/i)
  const year = find(/class\s*_?(of|year)|grad(uation)?\s*_?(year|yr)|^classyr$|^year$/i)
  return { studentId: sid?.custom_field_id ?? null, studentIdLabel: sid ? String(sid.label || sid.name || 'student ID') : null, classYear: year?.custom_field_id ?? null }
}

export type ConstantContact = {
  contact_id?: string
  email_address?: { address?: string | null; permission_to_send?: string | null } | null
  first_name?: string | null
  last_name?: string | null
  custom_fields?: { custom_field_id?: string; value?: unknown }[] | null
  deleted_at?: string | null
}

const text = (v: unknown) => (v === null || v === undefined ? '' : String(v).trim())
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export type ConstantContactSkip = 'deleted' | 'no_email' | 'no_name'

/** A roster record from a contact, or why it is left out. */
export function rosterRecord(c: ConstantContact, map: FieldMap, affiliation: 'ALUM' | 'STUDENT'): { record: Record<string, unknown> } | { skip: ConstantContactSkip } {
  if (c.deleted_at) return { skip: 'deleted' }
  const email = text(c.email_address?.address).toLowerCase()
  if (!EMAIL.test(email)) return { skip: 'no_email' }
  const first = text(c.first_name)
  const last = text(c.last_name)
  const custom = new Map((c.custom_fields ?? []).map((f) => [text(f.custom_field_id), text(f.value)]))
  const externalId = (map.studentId && custom.get(map.studentId)) || (text(c.contact_id) ? `constantcontact:${text(c.contact_id)}` : '')
  if (!first || !last || !externalId) return { skip: 'no_name' }
  const record: Record<string, unknown> = { external_id: externalId, email, first_name: first, last_name: last, affiliation }
  const year = map.classYear ? custom.get(map.classYear)?.match(/\b(19|20)\d{2}\b/)?.[0] : undefined
  if (year) record.class_year = year
  // Someone who unsubscribed from the college's email asked not to be emailed: that carries over.
  if (c.email_address?.permission_to_send === 'unsubscribed') record.do_not_contact = 'true'
  return { record }
}
