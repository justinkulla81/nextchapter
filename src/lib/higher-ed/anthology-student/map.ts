// Pure helpers for the Anthology Student (formerly CampusNexus Student) connector. Unit-tested in
// src/test/anthology-student-map.test.ts.
//
// Anthology Student serves its records as OData at <API root>/ds/odata/<entity set>, with an application key in the
// header "Authorization: ApplicationKey <key>". Anthology doesn't publish the Students entity's fields, so they are
// matched by name on the first record the college's key can read (EmailAddress, FirstName, StudentNumber and so on),
// the way the other connectors match a view's columns. Which students come in is the college's own OData filter (its
// graduates' school status, say), checked against its own server when it is saved.

/** The "Anthology Rest API Root URL" the college gives: its origin (and any path before /ds/). */
export function checkApiRoot(raw: string): { root: string; host: string } | { error: string } {
  let u: URL
  try {
    u = new URL(raw.trim())
  } catch {
    return { error: 'Enter your Anthology Student web address, like https://yourcollege.campusnexus.cloud.' }
  }
  if (u.protocol !== 'https:') return { error: 'The address must start with https://.' }
  if (u.username || u.password) return { error: 'Leave any login out of the address.' }
  const path = u.pathname.replace(/\/ds(\/.*)?$/i, '').replace(/\/+$/, '')
  return { root: `${u.origin}${path}`.toLowerCase(), host: u.hostname.toLowerCase() }
}

/** An OData $filter the college writes, or blank for everyone in Students. Passed as one query parameter. */
export function checkFilter(raw: string): { filter: string } | { error: string } {
  const filter = raw.trim()
  if (filter.length > 500) return { error: 'Keep the filter under 500 characters.' }
  if (/[\r\n]/.test(filter)) return { error: 'Put the filter on one line.' }
  return { filter }
}

export type FieldMap = {
  externalId: string
  email: string
  altEmail: string | null
  firstName: string
  lastName: string
  gradDate: string | null
  deceased: string[]
  ferpa: string | null
  doNotContact: string[]
}

/** The Students fields for each roster field, from the names on a record (OData annotations ignored). */
export function chooseFields(names: string[]): FieldMap | { missing: string[] } {
  const props = names.filter((n) => !n.includes('@') && !n.includes('.'))
  const one = (...patterns: RegExp[]) => {
    for (const p of patterns) {
      const hit = props.find((f) => p.test(f))
      if (hit) return hit
    }
    return null
  }
  const email = one(/^EmailAddress$/i, /^Email$/i, /^PrimaryEmail(Address)?$/i)
  const firstName = one(/^FirstName$/i)
  const lastName = one(/^LastName$/i)
  const missing = [!email && 'EmailAddress', !firstName && 'FirstName', !lastName && 'LastName'].filter((x): x is string => !!x)
  if (missing.length || !email || !firstName || !lastName) return { missing }
  return {
    externalId: one(/^StudentNumber$/i, /^StudentId$/i) ?? one(/^Id$/i) ?? 'Id',
    email,
    altEmail: one(/^OtherEmail(Address)?$/i, /^AlternateEmail(Address)?$/i, /^PersonalEmail(Address)?$/i),
    firstName,
    lastName,
    gradDate: one(/^(Expected)?GraduationDate$/i, /^GradDate$/i),
    deceased: props.filter((f) => /deceased/i.test(f)),
    ferpa: one(/^(Is)?Ferpa(Restricted|Hold|Block)?$/i, /^(Is)?DirectoryInfo(rmation)?(Restricted|Withheld|Hold)$/i),
    doNotContact: props.filter((f) => /^(Is)?(DoNotContact|DoNotEmail|NoEmail|EmailOptOut|OptOutEmail)$/i.test(f)),
  }
}

export const selectList = (m: FieldMap) =>
  [...new Set(['Id', m.externalId, m.email, m.altEmail, m.firstName, m.lastName, m.gradDate, ...m.deceased, m.ferpa, ...m.doNotContact].filter((x): x is string => !!x))].join(',')

const text = (v: unknown) => (v === null || v === undefined ? '' : String(v).trim())
const yes = (v: unknown) => v === true || /^(true|yes|y|1)$/i.test(text(v))

export type AnthologySkip = 'deceased' | 'confidential' | 'no_email' | 'no_name'

/** A roster record (everyone the filter returns has the connection's affiliation), or why the student is left out. */
export function rosterRecord(row: Record<string, unknown>, m: FieldMap, affiliation: 'ALUM' | 'STUDENT'): { record: Record<string, unknown> } | { skip: AnthologySkip; externalId: string } {
  const externalId = text(row[m.externalId]) || text(row.Id)
  // A deceased flag is true, or a date of death is filled in.
  if (m.deceased.some((f) => yes(row[f]) || /^\d{4}-\d{2}-\d{2}/.test(text(row[f])))) return { skip: 'deceased', externalId }
  if (m.ferpa && yes(row[m.ferpa])) return { skip: 'confidential', externalId }
  const valid = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)
  const primary = text(row[m.email]).toLowerCase()
  const alt = m.altEmail ? text(row[m.altEmail]).toLowerCase() : ''
  const email = valid(primary) ? primary : valid(alt) ? alt : ''
  if (!email) return { skip: 'no_email', externalId }
  const first = text(row[m.firstName])
  const last = text(row[m.lastName])
  if (!first || !last) return { skip: 'no_name', externalId }
  const record: Record<string, unknown> = { external_id: externalId, email, first_name: first, last_name: last, affiliation }
  const year = m.gradDate ? (text(row[m.gradDate]).match(/^(19|20)\d{2}/) ?? [''])[0] : ''
  if (year) record.class_year = year
  if (m.doNotContact.some((f) => yes(row[f]))) record.do_not_contact = 'true'
  return { record }
}
