// Pure helpers for the Anthology Encompass connector: SOAP envelopes, reading GeneralQuery answers, choosing the site's
// columns, and member rows to roster records. Unit-tested in src/test/encompass-map.test.ts.
//
// Encompass Web Services 2.1 (help.anthology.com/encompass, "Encompass Web Services 2.1 - Engineering Documentation"):
// every call carries <login> (a GUID) and <password> in the body; dates are YYYY-MM-DDThh:mm:ss in North American
// Central time, documented as UTC-5; members come back as
//   <ArrayOfMemberInformation><MemberInformation Constituent_Id=".." Last_Updated=".."><Column Name=".." Value=".."/>
// Errors are <Error Code=".." Description=".."/>. Column names differ from site to site (GetAllColumns lists them).

import { load } from '@/lib/html/dom'

export const NS = 'http://imodules.com/WebServices/GeneralQuery/'

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

export function envelope(method: string, params: Record<string, string>): string {
  const body = Object.entries(params)
    .map(([k, v]) => `<${k}>${esc(v)}</${k}>`)
    .join('')
  return `<?xml version="1.0" encoding="utf-8"?><soap:Envelope xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xsd="http://www.w3.org/2001/XMLSchema" xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body><${method} xmlns="${NS}">${body}</${method}></soap:Body></soap:Envelope>`
}

/** A Date as Encompass reads it: Central time, given as UTC-5. */
export function centralTime(d: Date): string {
  return new Date(d.getTime() - 5 * 3600_000).toISOString().slice(0, 19)
}

/** The answer's XML. ASMX sometimes returns the result as an escaped string inside <...Result>; unwrap it. */
function doc(xml: string) {
  let $ = load(xml, { xml: true })
  if (!$('MemberInformation, AllColumnResults, Error').length) {
    const inner = $('*')
      .filter((_, el) => /Result$/.test((el as { name?: string }).name ?? ''))
      .first()
      .text()
    if (inner && inner.trim().startsWith('<')) $ = load(inner, { xml: true })
  }
  return $
}

export type SoapAnswer<T> = { ok: true; value: T } | { ok: false; code: string; message: string }

function error($: ReturnType<typeof load>): { code: string; message: string } | null {
  const e = $('Error').first()
  if (e.length) return { code: e.attr('Code') ?? '', message: e.attr('Description') ?? 'Encompass returned an error.' }
  const fault = $('faultstring').first().text()
  return fault ? { code: 'fault', message: fault } : null
}

export type Member = { constituentId: string; lastUpdated: string | null; columns: Record<string, string> }

export function readMembers(xml: string): SoapAnswer<Member[]> {
  const $ = doc(xml)
  const err = error($)
  if (err) return { ok: false, ...err }
  const members: Member[] = []
  $('MemberInformation').each((_, el) => {
    const m = $(el)
    const columns: Record<string, string> = {}
    m.children('Column').each((__, c) => {
      const name = $(c).attr('Name')
      if (name) columns[name.toLowerCase()] = ($(c).attr('Value') ?? '').trim()
    })
    const id = m.attr('Constituent_Id')?.trim()
    if (id) members.push({ constituentId: id, lastUpdated: m.attr('Last_Updated') ?? null, columns })
  })
  return { ok: true, value: members }
}

export function readColumns(xml: string): SoapAnswer<string[]> {
  const $ = doc(xml)
  const err = error($)
  if (err) return { ok: false, ...err }
  const out: string[] = []
  $('AllColumnResults').each((_, el) => {
    const c = $(el).attr('Column')
    if (c) out.push(c)
  })
  return { ok: true, value: out }
}

export type ColumnMap = { email: string; firstName: string; lastName: string; classYear: string | null; deceased: string | null; degree: string | null; major: string | null }

const pick = (cols: string[], ...patterns: RegExp[]) => {
  for (const p of patterns) {
    const hit = cols.find((c) => p.test(c))
    if (hit) return hit
  }
  return null
}

/** Chooses the site's columns for each roster field, or names what is missing. */
export function chooseColumns(all: string[]): ColumnMap | { missing: string[] } {
  const cols = all.map((c) => c.toLowerCase())
  const email = pick(cols, /^pref_email$/, /^email$/, /^email_address$/, /^primary_email/, /email/)
  const firstName = pick(cols, /^first_name$/, /^pref_first_name$/, /first_name/)
  const lastName = pick(cols, /^last_name$/, /^pref_last_name$/, /last_name/)
  const missing = [!email && 'email', !firstName && 'first name', !lastName && 'last name'].filter((x): x is string => !!x)
  if (missing.length) return { missing }
  return {
    email: email!,
    firstName: firstName!,
    lastName: lastName!,
    classYear: pick(cols, /^class_year$/, /^pref_class_year$/, /^preferred_class_year$/, /^class$/, /class_year/),
    deceased: pick(cols, /^deceased$/, /^is_deceased$/, /^deceased_flag$/, /deceased/),
    degree: pick(cols, /^degree$/, /^degree_1$/, /^degree_code/, /degree/),
    major: pick(cols, /^major$/, /^major_1$/, /major/),
  }
}

export const columnList = (m: ColumnMap) => [m.email, m.firstName, m.lastName, m.classYear, m.deceased, m.degree, m.major].filter((x): x is string => !!x)

const truthy = (v: string | undefined) => ['true', 'yes', 'y', '1', 'deceased'].includes((v ?? '').trim().toLowerCase())

/** A roster record (every Encompass member is an alum), or why the member is left out. */
export function rosterRecord(m: Member, map: ColumnMap): { record: Record<string, unknown> } | { skip: 'deceased' | 'no_email' | 'no_name' } {
  const c = m.columns
  if (map.deceased && truthy(c[map.deceased])) return { skip: 'deceased' }
  const email = (c[map.email] ?? '').split(/[;,\s]+/).find((e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e))
  if (!email) return { skip: 'no_email' }
  if (!c[map.firstName] || !c[map.lastName]) return { skip: 'no_name' }
  const record: Record<string, unknown> = { external_id: m.constituentId, email, first_name: c[map.firstName], last_name: c[map.lastName], affiliation: 'ALUM' }
  if (map.classYear) record.class_year = ((c[map.classYear] ?? '').match(/\b(19|20)\d{2}\b/) ?? [''])[0]
  if (map.degree) record.degree = c[map.degree] ?? ''
  if (map.major) record.major = c[map.major] ?? ''
  return { record }
}
