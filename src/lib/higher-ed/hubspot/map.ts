// Pure helpers for the HubSpot connector. Unit-tested in src/test/hubspot-map.test.ts.
//
// The college creates a service key in its own HubSpot account (Development > Keys > Service keys; legacy private apps
// can't be created since October 2026) with read scopes for lists, contacts and contact properties, and gives the ID of
// the contact list to bring in (the number in the list's address). NextChapter reads the list's members, then the
// contacts 100 at a time with the properties chosen here: email, firstname, lastname, and the account's own properties
// for class year, student ID, degree, major, deceased and email opt-out, found by name.

/** A list ID, or the list's address in HubSpot (…/objectLists/123/… or …/lists/123). */
export function checkListId(raw: string): { listId: string } | { error: string } {
  const s = raw.trim()
  const id = /^\d{1,12}$/.test(s) ? s : (/(?:objectLists|lists)\/(\d{1,12})(?:[/?#]|$)/.exec(s) ?? [])[1]
  if (!id) return { error: 'Enter the list’s ID: the number in its address when you open it in HubSpot (…/objectLists/123/…).' }
  return { listId: id }
}

/** HubSpot service keys and private app tokens start with pat-. */
export const isHubSpotKey = (k: string) => /^pat-[a-z0-9]+-[A-Za-z0-9-]{20,200}$/.test(k.trim())

export type FieldMap = {
  externalId: string | null
  classYear: string | null
  degree: string | null
  major: string | null
  deceased: string | null
  doNotContact: string[]
}

/** The account's contact properties for each roster field, by internal name. */
export function chooseFields(names: string[]): FieldMap {
  const one = (...patterns: RegExp[]) => {
    for (const p of patterns) {
      const hit = names.find((n) => p.test(n))
      if (hit) return hit
    }
    return null
  }
  return {
    externalId: one(/^(student|school|sis|banner|colleague|emplid|erp|constituent)_?id$/i, /(student|school|sis|banner|colleague|constituent)_?id/i),
    classYear: one(/^class_?year$/i, /^(preferred_)?class(_of)?$/i, /^grad(uation)?_?year$/i, /class_?year/i, /grad(uation)?_?year/i),
    degree: one(/^degree$/i, /^degree_?(name|type)?$/i),
    major: one(/^major$/i, /^(primary_)?major$/i, /major/i),
    deceased: one(/^(is_)?deceased$/i, /deceased/i),
    doNotContact: names.filter((n) => n === 'hs_email_optout' || /^do_?not_?(contact|email)$/i.test(n)),
  }
}

export const STANDARD = ['email', 'firstname', 'lastname'] as const

export const propertyList = (m: FieldMap) => [...new Set([...STANDARD, m.externalId, m.classYear, m.degree, m.major, m.deceased, ...m.doNotContact].filter((x): x is string => !!x))]

const text = (v: unknown) => (v === null || v === undefined ? '' : String(v).trim())
const yes = (v: unknown) => v === true || /^(true|yes|y|1)$/i.test(text(v))

export type HubSpotSkip = 'deceased' | 'no_email' | 'no_name'

/** A roster record from a contact ({ id, properties }), or why it is left out. */
export function rosterRecord(c: { id?: string | number; properties?: Record<string, unknown> }, m: FieldMap, affiliation: 'ALUM' | 'STUDENT'): { record: Record<string, unknown> } | { skip: HubSpotSkip; externalId: string } {
  const p = c.properties ?? {}
  const externalId = (m.externalId && text(p[m.externalId])) || (c.id !== undefined && c.id !== null ? `hubspot:${c.id}` : '')
  if (m.deceased && (yes(p[m.deceased]) || /^\d{4}-\d{2}-\d{2}/.test(text(p[m.deceased])))) return { skip: 'deceased', externalId }
  const email = text(p.email).toLowerCase()
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { skip: 'no_email', externalId }
  const first = text(p.firstname)
  const last = text(p.lastname)
  if (!first || !last || !externalId) return { skip: 'no_name', externalId }
  const record: Record<string, unknown> = { external_id: externalId, email, first_name: first, last_name: last, affiliation }
  const year = m.classYear ? (text(p[m.classYear]).match(/(19|20)\d{2}/) ?? [''])[0] : ''
  if (year) record.class_year = year
  if (m.degree && text(p[m.degree])) record.degree = text(p[m.degree])
  if (m.major && text(p[m.major])) record.major = text(p[m.major])
  if (m.doNotContact.some((f) => yes(p[f]))) record.do_not_contact = 'true'
  return { record }
}
