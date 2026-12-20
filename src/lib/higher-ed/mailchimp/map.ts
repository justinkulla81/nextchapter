// Pure helpers for the Mailchimp connector. Unit-tested in src/test/mailchimp-map.test.ts.
//
// Many alumni offices keep their alumni mailing list as a Mailchimp audience, with first and last name, and often a
// student ID or class year, as merge fields. An account owner or admin creates an API key (Profile, Extras, API keys);
// its suffix names the data center (…-us6 → us6.api.mailchimp.com). NextChapter lists the audiences, then reads the
// chosen one's members, 1,000 a call:
//   GET https://<dc>.api.mailchimp.com/3.0/lists?count=100
//   GET https://<dc>.api.mailchimp.com/3.0/lists/<id>/merge-fields?count=100
//   GET https://<dc>.api.mailchimp.com/3.0/lists/<id>/members?count=1000&offset=N&fields=…
// https://mailchimp.com/developer/marketing/api/list-members/

/** The data center from an API key (32 hex, a dash, then us6 or the like), or null. */
export function dataCenter(key: string): string | null {
  const m = key.trim().match(/^[0-9a-f]{32}-([a-z]{2,4}\d{1,3})$/i)
  return m ? m[1].toLowerCase() : null
}

export const apiBase = (dc: string) => `https://${dc}.api.mailchimp.com/3.0`

export const isListId = (v: string) => /^[0-9a-f]{10}$/i.test(v.trim())

export const PER_PAGE = 1000
export const MEMBER_FIELDS = 'members.id,members.email_address,members.status,members.full_name,members.merge_fields,total_items'

export const listsPath = () => `/lists?${new URLSearchParams({ count: '100', fields: 'lists.id,lists.name,lists.stats.member_count,lists.stats.unsubscribe_count' })}`
export const mergeFieldsPath = (listId: string) => `/lists/${encodeURIComponent(listId)}/merge-fields?${new URLSearchParams({ count: '100', fields: 'merge_fields.tag,merge_fields.name,merge_fields.type' })}`
export const membersPath = (listId: string, offset: number) =>
  `/lists/${encodeURIComponent(listId)}/members?${new URLSearchParams({ count: String(PER_PAGE), offset: String(offset), fields: MEMBER_FIELDS, sort_field: 'timestamp_signup', sort_dir: 'ASC' })}`

export type MergeField = { tag?: string; name?: string; type?: string }
export type FieldMap = { first: string; last: string; studentId: string | null; classYear: string | null }

/** Which merge tags hold the name, the student ID and the class year, found by tag or label. */
export function fieldMap(fields: MergeField[]): FieldMap {
  const all = fields.filter((f): f is MergeField & { tag: string } => typeof f.tag === 'string' && !!f.tag)
  const find = (re: RegExp) => all.find((f) => re.test(f.tag) || re.test(String(f.name ?? '')))?.tag ?? null
  return {
    first: all.some((f) => f.tag === 'FNAME') ? 'FNAME' : (find(/first\s*name/i) ?? 'FNAME'),
    last: all.some((f) => f.tag === 'LNAME') ? 'LNAME' : (find(/last\s*name|surname/i) ?? 'LNAME'),
    studentId: find(/student\s*(id|number|no)|^sid$|\bsis\b|banner|colleague|emplid|alumni\s*id|constituent\s*id|id\s*number/i),
    classYear: find(/class\s*(of|year)|grad(uation)?\s*(year|yr)|^classyr$|^year$/i),
  }
}

export type MailchimpMember = { id?: string; email_address?: string | null; status?: string | null; full_name?: string | null; merge_fields?: Record<string, unknown> | null }

const text = (v: unknown) => (v === null || v === undefined ? '' : String(v).trim())
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export type MailchimpSkip = 'bounced' | 'archived' | 'no_email' | 'no_name'

/** A roster record from an audience member, or why it is left out. */
export function rosterRecord(m: MailchimpMember, map: FieldMap, affiliation: 'ALUM' | 'STUDENT'): { record: Record<string, unknown> } | { skip: MailchimpSkip } {
  // Cleaned: the address bounced for good, so it reaches no one.
  if (m.status === 'cleaned') return { skip: 'bounced' }
  if (m.status === 'archived') return { skip: 'archived' }
  const email = text(m.email_address).toLowerCase()
  if (!EMAIL.test(email)) return { skip: 'no_email' }
  const f = m.merge_fields ?? {}
  let first = text(f[map.first])
  let last = text(f[map.last])
  if (!first || !last) {
    const parts = text(m.full_name).split(/\s+/).filter(Boolean)
    if (parts.length >= 2) {
      first = first || parts.slice(0, -1).join(' ')
      last = last || parts[parts.length - 1]
    }
  }
  const externalId = (map.studentId && text(f[map.studentId])) || (text(m.id) ? `mailchimp:${text(m.id)}` : '')
  if (!first || !last || !externalId) return { skip: 'no_name' }
  const record: Record<string, unknown> = { external_id: externalId, email, first_name: first, last_name: last, affiliation }
  const year = map.classYear ? text(f[map.classYear]).match(/\b(19|20)\d{2}\b/)?.[0] : undefined
  if (year) record.class_year = year
  // Someone who unsubscribed from the college's email asked not to be emailed: that carries over.
  if (m.status === 'unsubscribed') record.do_not_contact = 'true'
  return { record }
}
