// Pure helpers for the Oracle PeopleSoft Campus Solutions connector. Unit-tested in src/test/peoplesoft-map.test.ts.
//
// The college saves a public PeopleSoft query (Query Manager) of the people to bring in, and NextChapter runs it over
// REST through Query Access Services:
//   GET https://<host>/PSIGW/RESTListeningConnector/<node>/ExecuteQuery.v1/public/<QUERY>/JSON/NONFILE
//       ?isconnectedquery=N&maxrows=<n>&json_resp=true
// The JSON answer is { status, data: { query: { numrows, rows: [ { "attr:rownumber": 1, <FIELD>: value } ] } } }, keyed
// by PeopleSoft field name (EMPLID, EMAIL_ADDR, FIRST_NAME ...), so columns are matched on Campus Solutions' own names.
// https://docs.oracle.com/cd/F28299_01/pt857pbr3/eng/pt/trws/task_ExecutingtheQuery-5e7fb0.html

/** The query address the college pastes, rebuilt as a JSON, non-file, unconnected run. Prompt values are kept. */
export function checkQueryUrl(raw: string): { url: string; host: string; queryName: string } | { error: string } {
  let u: URL
  try {
    u = new URL(raw.trim())
  } catch {
    return { error: 'Paste the query’s REST address, the one with /PSIGW/RESTListeningConnector/ and /ExecuteQuery.v1/ in it.' }
  }
  if (u.protocol !== 'https:') return { error: 'The address must start with https://.' }
  if (u.username || u.password) return { error: 'Leave the login out of the address and put it in the username and password boxes.' }
  const m = /^(.*)\/PSIGW\/RESTListeningConnector\/([^/]+)\/ExecuteQuery\.v1\/(public|private)\/([^/?]+)/i.exec(u.pathname)
  if (!m) return { error: 'That isn’t a Query Access Services address. It looks like https://<host>/PSIGW/RESTListeningConnector/<node>/ExecuteQuery.v1/public/<QUERY>/…' }
  if (m[3].toLowerCase() !== 'public') return { error: 'Make the query public in Query Manager: private queries run only as their owner.' }
  const queryName = decodeURIComponent(m[4])
  if (!/^[A-Za-z0-9_]{1,30}$/.test(queryName)) return { error: 'PeopleSoft query names are letters, digits and underscores.' }
  const out = new URL(`${u.origin}${m[1]}/PSIGW/RESTListeningConnector/${m[2]}/ExecuteQuery.v1/public/${queryName}/JSON/NONFILE`)
  for (const k of ['prompt_uniquepromptname', 'prompt_fieldvalue']) {
    const v = u.searchParams.get(k)
    if (v) out.searchParams.set(k, v)
  }
  out.searchParams.set('isconnectedquery', 'N')
  out.searchParams.set('json_resp', 'true')
  return { url: out.toString(), host: u.hostname.toLowerCase(), queryName }
}

/** The query's rows from the JSON answer, or why there are none. */
export function queryRows(body: unknown): { rows: Record<string, unknown>[]; numrows: number } | { error: string } {
  const b = body as { status?: string; data?: unknown } | null
  if (!b || typeof b !== 'object') return { error: 'PeopleSoft didn’t answer with JSON.' }
  if (b.status && b.status !== 'success') return { error: `PeopleSoft couldn’t run the query: ${String(typeof b.data === 'string' ? b.data : b.status).slice(0, 200)}` }
  const q = (b.data as { query?: { numrows?: number; rows?: unknown } } | undefined)?.query
  if (!q) return { error: 'PeopleSoft’s answer had no query results.' }
  const rows = Array.isArray(q.rows) ? (q.rows as Record<string, unknown>[]) : q.rows && typeof q.rows === 'object' ? [q.rows as Record<string, unknown>] : []
  return { rows, numrows: typeof q.numrows === 'number' ? q.numrows : rows.length }
}

export type FieldMap = {
  externalId: string
  email: string
  firstName: string | null
  lastName: string | null
  name: string | null
  classYear: string | null
  degree: string | null
  major: string | null
  deceased: string | null
  ferpa: string | null
}

export function chooseFields(names: string[]): FieldMap | { missing: string[] } {
  const keys = names.filter((n) => !n.startsWith('attr:'))
  const one = (...want: string[]) => {
    for (const w of want) {
      const hit = keys.find((k) => k.toLowerCase() === w.toLowerCase())
      if (hit) return hit
    }
    return null
  }
  const externalId = one('EMPLID', 'external_id')
  const email = one('EMAIL_ADDR', 'EMAIL', 'email')
  const firstName = one('FIRST_NAME', 'first_name')
  const lastName = one('LAST_NAME', 'last_name')
  const name = one('NAME', 'NAME_DISPLAY')
  const missing = [!externalId && 'EMPLID', !email && 'EMAIL_ADDR', !(firstName && lastName) && !name && 'FIRST_NAME and LAST_NAME (or NAME)'].filter((x): x is string => !!x)
  if (missing.length || !externalId || !email) return { missing }
  return {
    externalId,
    email,
    firstName: firstName && lastName ? firstName : null,
    lastName: firstName && lastName ? lastName : null,
    name,
    classYear: one('class_year', 'DEGR_CONFER_DT', 'CONFER_DT', 'EXP_GRAD_DATE'),
    degree: one('DEGREE_DESCR', 'degree', 'DEGREE'),
    major: one('ACAD_PLAN_DESCR', 'major', 'ACAD_PLAN'),
    deceased: one('DT_OF_DEATH', 'DECEASED'),
    ferpa: one('FERPA'),
  }
}

const text = (v: unknown) => (v === null || v === undefined ? '' : String(v).trim())
const yes = (v: unknown) => v === true || /^(true|yes|y|1)$/i.test(text(v))

export type PeopleSoftSkip = 'deceased' | 'confidential' | 'no_email' | 'no_name'

/** "Lee,Pat" (PeopleSoft's NAME) → first and last. */
function splitName(v: string): [string, string] {
  const [last, first] = v.split(',', 2).map((s) => s.trim())
  return [first ?? '', last ?? '']
}

export function rosterRecord(row: Record<string, unknown>, m: FieldMap, affiliation: 'ALUM' | 'STUDENT'): { record: Record<string, unknown> } | { skip: PeopleSoftSkip; externalId: string } {
  const externalId = text(row[m.externalId])
  if (m.deceased && (yes(row[m.deceased]) || /^\d{4}-\d{2}-\d{2}/.test(text(row[m.deceased])))) return { skip: 'deceased', externalId }
  if (m.ferpa && yes(row[m.ferpa])) return { skip: 'confidential', externalId }
  const email = text(row[m.email]).toLowerCase()
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { skip: 'no_email', externalId }
  const [first, last] = m.firstName && m.lastName ? [text(row[m.firstName]), text(row[m.lastName])] : splitName(text(m.name ? row[m.name] : ''))
  if (!first || !last || !externalId) return { skip: 'no_name', externalId }
  const record: Record<string, unknown> = { external_id: externalId, email, first_name: first, last_name: last, affiliation }
  const year = m.classYear ? (text(row[m.classYear]).match(/(19|20)\d{2}/) ?? [''])[0] : ''
  if (year) record.class_year = year
  if (m.degree && text(row[m.degree])) record.degree = text(row[m.degree])
  if (m.major && text(row[m.major])) record.major = text(row[m.major])
  return { record }
}
