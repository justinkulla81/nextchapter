// Pure helpers for the Dataverse connector (Anthology Reach and Raise run on Microsoft Dynamics 365). Unit-tested in
// src/test/dataverse-map.test.ts.
//
// Rows come from a saved contact view the college picks, so which people (alumni, not prospects) and which columns are
// the college's choice. Keys are column logical names; Reach and Raise add their own columns with a publisher prefix,
// so the student id, class year, degree, major and deceased columns are found by pattern.

export function checkEnvUrl(raw: string): { url: string; host: string } | { error: string } {
  let u: URL
  try {
    u = new URL(raw.trim().replace(/\/+$/, ''))
  } catch {
    return { error: 'That isn’t a web address. Copy your environment URL from the Power Platform admin center (it looks like https://yourcollege.crm.dynamics.com).' }
  }
  const host = u.hostname.toLowerCase()
  if (u.protocol !== 'https:' || !/^[a-z0-9-]+\.crm\d{0,2}\.dynamics\.com$/.test(host)) {
    return { error: 'The environment URL must look like https://yourcollege.crm.dynamics.com (crm2, crm4 and so on for other regions).' }
  }
  return { url: `https://${host}`, host }
}

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export const isGuid = (s: string) => GUID.test(s.trim())
/** Entra tenant: a GUID or a domain like college.onmicrosoft.com. */
export const isTenant = (s: string) => isGuid(s) || /^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(s.trim())

export type ColumnMap = { externalId: string; email: string; firstName: string; lastName: string; classYear: string | null; degree: string | null; major: string | null; deceased: string | null; doNotEmail: string | null }

// A view built on another table (Recruit's opportunities) brings contact columns in as "<alias>.<column>"; match on
// the bare column name.
const bare = (k: string) => k.slice(k.lastIndexOf('.') + 1)

const pick = (keys: string[], ...patterns: RegExp[]) => {
  for (const p of patterns) {
    const hit = keys.find((k) => p.test(bare(k)))
    if (hit) return hit
  }
  return null
}

/** The view's columns for each roster field, judged on the keys of its first rows. */
export function chooseColumns(rows: Record<string, unknown>[]): ColumnMap | { missing: string[] } {
  const keys = [...new Set(rows.slice(0, 50).flatMap((r) => Object.keys(r)))].filter((k) => !k.includes('@'))
  const email = pick(keys, /^emailaddress1$/, /^emailaddress2$/, /^(?!donotemail).*email/)
  const firstName = pick(keys, /^firstname$/, /first_?name/)
  const lastName = pick(keys, /^lastname$/, /last_?name/)
  const missing = [!email && 'email (emailaddress1)', !firstName && 'first name', !lastName && 'last name'].filter((x): x is string => !!x)
  if (missing.length) return { missing }
  const custom = (re: RegExp) => keys.find((k) => re.test(bare(k)) && !bare(k).startsWith('_')) ?? null
  return {
    externalId:
      custom(/(student_?(id|number)|sis_?id|constituent_?id|externalid|banner_?id|colleague_?id|erp_?id)$/) ??
      pick(keys, /^contactid$/, /^_parentcontactid_value$/, /^_customerid_value$/) ??
      'contactid',
    email: email!,
    firstName: firstName!,
    lastName: lastName!,
    classYear: custom(/(class_?year|preferred_?class|graduation_?year|grad_?year|classof|expected_?graduation_?year)$/),
    degree: custom(/degree/),
    major: custom(/(major|program_?of_?interest|academic_?program)$/),
    deceased: custom(/deceased/),
    doNotEmail: pick(keys, /^donotemail$/),
  }
}

/** A cell as text, preferring Dataverse's formatted value (option sets and lookups come back as numbers or ids). */
export function cell(row: Record<string, unknown>, key: string | null): string {
  if (!key) return ''
  const formatted = row[`${key}@OData.Community.Display.V1.FormattedValue`]
  const v = typeof formatted === 'string' && !/^(true|false)$/i.test(String(row[key])) ? formatted : row[key]
  return v === null || v === undefined ? '' : String(v).trim()
}

const truthy = (v: string) => ['true', 'yes', '1'].includes(v.toLowerCase())

export type RecordOptions = { affiliation?: 'ALUM' | 'STUDENT'; table?: 'contact' | 'opportunity' }

/** A roster record (everyone in the view has the connection's affiliation, alumni by default), or why they are left out. */
export function rosterRecord(row: Record<string, unknown>, map: ColumnMap, opts: RecordOptions = {}): { record: Record<string, unknown> } | { skip: 'deceased' | 'inactive' | 'no_email' | 'no_name'; externalId: string } {
  const externalId = cell(row, map.externalId) || cell(row, 'contactid')
  if (map.deceased && truthy(cell(row, map.deceased))) return { skip: 'deceased', externalId }
  // statecode 1 is an inactive (deactivated) contact. On an opportunity it means won, so it isn't read there.
  if ((opts.table ?? 'contact') === 'contact' && row.statecode === 1) return { skip: 'inactive', externalId }
  const email = cell(row, map.email).toLowerCase()
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { skip: 'no_email', externalId }
  if (!cell(row, map.firstName) || !cell(row, map.lastName)) return { skip: 'no_name', externalId }
  const record: Record<string, unknown> = { external_id: externalId, email, first_name: cell(row, map.firstName), last_name: cell(row, map.lastName), affiliation: opts.affiliation ?? 'ALUM' }
  if (map.classYear) record.class_year = (cell(row, map.classYear).match(/\b(19|20)\d{2}\b/) ?? [''])[0]
  if (map.degree) record.degree = cell(row, map.degree)
  if (map.major) record.major = cell(row, map.major)
  if (map.doNotEmail && truthy(cell(row, map.doNotEmail))) record.do_not_contact = 'true'
  return { record }
}
