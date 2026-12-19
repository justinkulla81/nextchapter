// Pure helpers for the Salesforce Education Cloud connector. Unit-tested in src/test/salesforce-map.test.ts.
//
// The college picks a Contact list view (its alumni, say). Salesforce describes the view as a SOQL query; NextChapter
// keeps the view's filter (WHERE, USING SCOPE) and swaps in its own columns, chosen from the Contact fields the org
// has: standard fields, Education Data Architecture (hed__ prefix) and the org's own custom fields, found by pattern.

/** The org's My Domain host, e.g. riverside.my.salesforce.com (sandboxes: riverside--uat.sandbox.my.salesforce.com). */
export function checkMyDomain(raw: string): { host: string } | { error: string } {
  const host = raw.trim().replace(/^https:\/\//i, '').replace(/\/.*$/, '').toLowerCase()
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)*\.my\.salesforce\.com$/.test(host)) {
    return { error: 'Enter your My Domain address, like riverside.my.salesforce.com (Setup > My Domain). A sandbox looks like riverside--uat.sandbox.my.salesforce.com.' }
  }
  return { host }
}

export const isSalesforceId = (s: string) => /^[a-zA-Z0-9]{15}([a-zA-Z0-9]{3})?$/.test(s.trim())

export type FieldMap = {
  externalId: string
  email: string
  altEmail: string | null
  firstName: string
  lastName: string
  classYear: string | null
  degree: string | null
  major: string | null
  deceased: string | null
  ferpa: string | null
  doNotContact: string[]
}

const find = (fields: string[], ...patterns: RegExp[]) => {
  for (const p of patterns) {
    const hit = fields.find((f) => p.test(f))
    if (hit) return hit
  }
  return null
}

/** The Contact fields for each roster field, from the names the org's Contact describe lists. */
export function chooseFields(names: string[]): FieldMap | { missing: string[] } {
  const custom = names.filter((n) => n.endsWith('__c'))
  const missing = ['Email', 'FirstName', 'LastName'].filter((f) => !names.includes(f))
  if (missing.length) return { missing }
  return {
    externalId: find(custom, /school_?id__c$/i, /student_?(id|number)__c$/i, /(sis|banner|colleague|emplid|erp)_?id__c$/i, /external_?id__c$/i, /constituent_?id__c$/i) ?? 'Id',
    email: 'Email',
    altEmail: find(custom, /^hed__alternateemail__c$/i, /personal_?email__c$/i, /alternate_?email__c$/i),
    firstName: 'FirstName',
    lastName: 'LastName',
    classYear: find(custom, /class_?year__c$/i, /preferred_?class(_?year)?__c$/i, /grad(uation)?_?year__c$/i, /class_?of__c$/i),
    degree: find(custom, /degree__c$/i),
    major: find(custom, /major__c$/i),
    deceased: find(custom, /^hed__deceased__c$/i, /deceased__c$/i) ?? (names.includes('IsDeceased') ? 'IsDeceased' : null),
    ferpa: find(custom, /^hed__ferpa__c$/i, /ferpa__c$/i),
    doNotContact: [names.includes('HasOptedOutOfEmail') ? 'HasOptedOutOfEmail' : null, find(custom, /^hed__do_not_contact__c$/i, /do_?not_?contact__c$/i)].filter((x): x is string => !!x),
  }
}

export const selectList = (m: FieldMap) =>
  [...new Set(['Id', m.externalId, m.email, m.altEmail, m.firstName, m.lastName, m.classYear, m.degree, m.major, m.deceased, m.ferpa, ...m.doNotContact].filter((x): x is string => !!x))].join(', ')

/**
 * The list view's query with NextChapter's columns: "SELECT <ours> FROM Contact <the view's filter>". The view's
 * ORDER BY is replaced by Id, so paging is stable. Refuses anything that isn't a plain Contact query.
 */
export function viewQuery(listViewSoql: string, m: FieldMap): string | null {
  const match = /^\s*SELECT\s+[\s\S]+?\s+FROM\s+Contact\b([\s\S]*)$/i.exec(listViewSoql)
  if (!match) return null
  // The view's own ORDER BY (and any LIMIT or OFFSET after it) goes; the filter stays.
  const rest = match[1].replace(/\bORDER\s+BY\b[\s\S]*$/i, '').replace(/\b(LIMIT|OFFSET)\s+\d+/gi, '').trim()
  return `SELECT ${selectList(m)} FROM Contact${rest ? ` ${rest}` : ''} ORDER BY Id`
}

const text = (v: unknown) => (v === null || v === undefined ? '' : String(v).trim())
const yes = (v: unknown) => v === true || /^(true|yes|1)$/i.test(text(v))

export type SalesforceSkip = 'deceased' | 'confidential' | 'no_email' | 'no_name'

/** A roster record (everyone in the view has the connection's affiliation), or why the contact is left out. */
export function rosterRecord(row: Record<string, unknown>, m: FieldMap, affiliation: 'ALUM' | 'STUDENT'): { record: Record<string, unknown> } | { skip: SalesforceSkip; externalId: string } {
  const externalId = text(row[m.externalId]) || text(row.Id)
  if (m.deceased && yes(row[m.deceased])) return { skip: 'deceased', externalId }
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
  if (m.classYear) record.class_year = (text(row[m.classYear]).match(/\b(19|20)\d{2}\b/) ?? [''])[0]
  if (m.degree) record.degree = text(row[m.degree])
  if (m.major) record.major = text(row[m.major])
  if (m.doNotContact.some((f) => yes(row[f]))) record.do_not_contact = 'true'
  return { record }
}
