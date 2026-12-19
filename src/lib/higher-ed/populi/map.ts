// Pure helpers for the Populi connector. Unit-tested in src/test/populi-map.test.ts.
//
// Populi API v2 (https://populi.co/api/): https://<school>.populiweb.com/api2/<route>, "Authorization: Bearer sk_...".
// GET /people takes a report filter; NextChapter filters on one tag the college picks (Populi's own Alumni tag,
// which degrees can grant automatically, or any other). Each person in a list carries report_data with the primary
// email, the visible student ID and is_alum, so no expand is needed and a page holds 1,000 people.

/** The school's Populi host, e.g. riverside.populiweb.com. */
export function checkPopuliHost(raw: string): { host: string } | { error: string } {
  const host = raw.trim().replace(/^https:\/\//i, '').replace(/\/.*$/, '').toLowerCase()
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)*\.populiweb\.com$/.test(host)) return { error: 'Enter your Populi address, like yourcollege.populiweb.com.' }
  return { host }
}

export const isPopuliKey = (k: string) => /^sk_[A-Za-z0-9_]{10,200}$/.test(k.trim())

/** The /people filter for one tag, in Populi's report filter format. */
export function tagFilter(tag: { id: string; name: string }) {
  return { '0': { logic: 'ALL', fields: [{ name: 'tag', value: { display_text: tag.name, id: String(tag.id) }, positive: '1' }] } }
}

type PopuliPerson = {
  id?: number | string
  first_name?: string | null
  last_name?: string | null
  preferred_name?: string | null
  status?: string | null
  deceased_date?: string | null
  private_profile?: boolean | number | null
  report_data?: { contact_primary_email?: string | null; visible_student_id?: string | null; is_alum?: number | string | null } | null
}

export type PopuliSkip = 'deceased' | 'private' | 'no_email' | 'no_name'

/**
 * A roster record, or why the person is left out. Populi's "private profile" is the directory-privacy choice, so those
 * people are left out like FERPA-confidential ones. The visible student ID is the external ID (it matches roster files
 * exported from Populi), else the Populi person ID. Populi says who is an alum (is_alum); everyone else is a student.
 */
export function rosterRecord(p: PopuliPerson): { record: Record<string, unknown> } | { skip: PopuliSkip; externalId: string } {
  const sid = String(p.report_data?.visible_student_id ?? '').trim()
  const externalId = sid || (p.id === undefined || p.id === null ? '' : `populi:${p.id}`)
  if (p.status === 'deceased' || (p.deceased_date && /^\d{4}-\d{2}-\d{2}/.test(p.deceased_date))) return { skip: 'deceased', externalId }
  if (p.private_profile === true || p.private_profile === 1) return { skip: 'private', externalId }
  const email = String(p.report_data?.contact_primary_email ?? '').trim().toLowerCase()
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { skip: 'no_email', externalId }
  const first = String(p.preferred_name || p.first_name || '').trim()
  const last = String(p.last_name ?? '').trim()
  if (!first || !last || !externalId) return { skip: 'no_name', externalId }
  const alum = p.report_data?.is_alum
  const affiliation = alum === undefined || alum === null || Number(alum) === 1 ? 'ALUM' : 'STUDENT'
  return { record: { external_id: externalId, email, first_name: first, last_name: last, affiliation } }
}
