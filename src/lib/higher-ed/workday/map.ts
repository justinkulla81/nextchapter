// Pure helpers for the Workday Student connector: checking the report address a Workday admin pastes, reading the
// report's rows into roster records. Unit-tested in src/test/workday-map.test.ts.
//
// The report is an Advanced custom report with "Enable As Web Service" ticked (Reports-as-a-Service). Its JSON answer
// is { "Report_Entry": [ { <column>: value, ... } ] }; column keys are the fields' XML aliases, which the college sets
// to the roster file's names. Multi-instance and reference values are read defensively (Workday's JSON for them isn't
// publicly documented).

export function checkWorkdayUrl(raw: string): { url: string; host: string; tenant: string } | { error: string } {
  let u: URL
  try {
    u = new URL(raw.trim())
  } catch {
    return { error: 'That isn’t a web address. In Workday, open the report’s menu, then Web Service, then View URLs, and copy the JSON address.' }
  }
  if (u.protocol !== 'https:') return { error: 'The report address must start with https://.' }
  if (u.username || u.password) return { error: 'Leave the login out of the address and put it in the username and password boxes.' }
  const host = u.hostname.toLowerCase()
  if (!host.endsWith('.workday.com') && !host.endsWith('.myworkday.com')) return { error: 'The report address must be on your Workday host (ending in workday.com or myworkday.com).' }
  const parts = u.pathname.split('/').filter(Boolean)
  // /ccx/service/customreport2/<tenant>/<owner>/<report>
  if (parts.length < 6 || parts[0] !== 'ccx' || parts[1] !== 'service' || parts[2] !== 'customreport2') {
    return { error: 'That isn’t a report web service address (it has /ccx/service/customreport2/ in it). In Workday, open the report’s menu, then Web Service, then View URLs.' }
  }
  u.searchParams.set('format', 'json')
  return { url: u.toString(), host, tenant: decodeURIComponent(parts[3]) }
}

/** A Workday value as text: arrays joined with "; ", references by their descriptor. */
export function flat(v: unknown): string {
  if (v === null || v === undefined) return ''
  if (typeof v === 'string') return v.trim()
  if (typeof v === 'number' || typeof v === 'boolean') return String(v)
  if (Array.isArray(v)) return v.map(flat).filter(Boolean).join('; ')
  if (typeof v === 'object') {
    const o = v as Record<string, unknown>
    for (const k of ['descriptor', 'Descriptor', 'value', 'Value', 'ID', 'id']) if (typeof o[k] === 'string' || typeof o[k] === 'number') return String(o[k]).trim()
  }
  return ''
}

export function reportRows(body: unknown): Record<string, string>[] | null {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null
  const entry = (body as { Report_Entry?: unknown }).Report_Entry
  const list = entry === undefined || entry === null ? [] : Array.isArray(entry) ? entry : [entry]
  if (!list.every((r) => r && typeof r === 'object' && !Array.isArray(r))) return null
  return list.map((r) => Object.fromEntries(Object.entries(r as Record<string, unknown>).map(([k, v]) => [k.trim().toLowerCase().replace(/[\s-]+/g, '_'), flat(v)])))
}

export const REQUIRED = ['external_id', 'email', 'first_name', 'last_name'] as const

export function missingColumns(rows: Record<string, string>[]): string[] {
  if (!rows.length) return []
  return REQUIRED.filter((c) => !(c in rows[0]))
}

const truthy = (v: string | undefined) => ['true', 'yes', 'y', '1'].includes((v ?? '').trim().toLowerCase())

/** Workday's words for who someone is, to the roster's. No affiliation column: alumni. */
export function affiliationOf(v: string | undefined): 'ALUM' | 'STUDENT' | 'PARENT' | 'STAFF_ALUM' | null {
  const s = (v ?? '').trim().toLowerCase()
  if (!s) return 'ALUM'
  if (/^(alum|alumni|alumnus|alumna|graduate|graduated|completed)/.test(s)) return 'ALUM'
  if (/^staff_?alum/.test(s)) return 'STAFF_ALUM'
  if (/^(student|enrolled|active|current)/.test(s)) return 'STUDENT'
  if (/^parent/.test(s)) return 'PARENT'
  return null
}

export type Skip = 'deceased' | 'confidential' | 'no_email' | 'not_on_roster'

/**
 * A roster record, or why the row is left out. Optional columns deceased and confidential (FERPA) leave the person out
 * (and the sync marks them do-not-contact if the roster already holds them). Multi-instance email takes the first
 * address; class_year accepts a date.
 */
export function rosterRecord(r: Record<string, string>): { record: Record<string, unknown> } | { skip: Skip; externalId: string } {
  const externalId = (r.external_id ?? '').trim()
  if (truthy(r.deceased)) return { skip: 'deceased', externalId }
  if (truthy(r.confidential)) return { skip: 'confidential', externalId }
  const email = (r.email ?? '').split(/[;,\s]+/).find((e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e))
  if (!email) return { skip: 'no_email', externalId }
  const affiliation = affiliationOf(r.affiliation)
  if (!affiliation) return { skip: 'not_on_roster', externalId }
  const record: Record<string, unknown> = { external_id: externalId, email, first_name: r.first_name, last_name: r.last_name, affiliation }
  if ('class_year' in r) record.class_year = (r.class_year.match(/\b(19|20)\d{2}\b/) ?? [''])[0]
  for (const k of ['degree', 'major', 'school', 'department', 'do_not_contact'] as const) if (k in r) record[k] = r[k].split('; ')[0]
  return { record }
}
