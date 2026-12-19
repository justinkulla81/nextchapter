// Pure mapping from Ethos data model rows to roster records. Unit-tested in src/test/ellucian-map.test.ts.
// Shapes follow the EEDM objects (persons v12, student-academic-credentials v1); every field is read defensively,
// since Banner and Colleague fill different parts of them.

export type Ref = { id?: string } | null | undefined

export type EthosPerson = {
  id: string
  names?: { type?: { category?: string }; preference?: string; firstName?: string; lastName?: string }[]
  emails?: { address?: string; preference?: string; type?: { emailType?: string } }[]
  roles?: { role?: string; endOn?: string | null }[]
  credentials?: { type?: string; value?: string }[]
  privacyStatus?: { privacyCategory?: string }
  dateDeceased?: string | null
}

export type EthosStudentCredential = {
  id: string
  student?: Ref
  credentials?: { credential?: Ref; earnedOn?: string | null }[]
  disciplines?: { discipline?: Ref }[]
  graduatedOn?: string | null
  graduationYear?: number | string | null
}

export type EthosLookup = { id: string; title?: string; abbreviation?: string; type?: string; code?: string }

export type System = 'BANNER' | 'COLLEAGUE'

export type PersonSkip = 'deceased' | 'confidential' | 'no_email' | 'no_name' | 'not_on_roster'

/** The college's own id for the person (Banner ID or Colleague ID); the Ethos GUID when it has none. Never the SSN. */
export function collegeId(p: EthosPerson, system: System): string {
  const want = system === 'BANNER' ? 'bannerId' : 'colleaguePersonId'
  return p.credentials?.find((c) => c.type === want && c.value?.trim())?.value?.trim() ?? p.id
}

/** Primary email first, then personal (alumni keep it after graduating), then any. */
export function bestEmail(p: EthosPerson): string | null {
  const list = (p.emails ?? []).filter((e) => e.address && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e.address.trim()))
  const pick = list.find((e) => e.preference === 'primary') ?? list.find((e) => e.type?.emailType === 'personal') ?? list[0]
  return pick?.address?.trim().toLowerCase() ?? null
}

function bestName(p: EthosPerson): { first: string; last: string } | null {
  const list = (p.names ?? []).filter((n) => n.firstName?.trim() && n.lastName?.trim())
  const pick = list.find((n) => n.preference === 'preferred') ?? list.find((n) => n.type?.category === 'legal') ?? list[0]
  return pick ? { first: pick.firstName!.trim(), last: pick.lastName!.trim() } : null
}

const activeRole = (p: EthosPerson, role: string) => (p.roles ?? []).some((r) => r.role === role && !r.endOn)

/**
 * A roster record (the roster file's column names, without class year, degree or major: those come from the degree
 * step), or why the person is left out. Confidential (FERPA) people are left out: the roster never holds them.
 * Banner sends no roles: its people (the college's person filter) are alumni, unless the college reads students too;
 * then they come in as students and the degree step makes anyone with an awarded degree an alum, which sticks
 * (`heldAffiliation`, what the roster already says).
 */
export function personRecord(p: EthosPerson, opts: { system: System; includeStudents: boolean; heldAffiliation?: string | null }): { record: Record<string, unknown>; guid: string } | { skip: PersonSkip } {
  if (p.dateDeceased) return { skip: 'deceased' }
  if ((p.privacyStatus?.privacyCategory ?? '').toLowerCase() === 'restricted') return { skip: 'confidential' }
  const hasRoles = (p.roles ?? []).length > 0
  let affiliation: 'ALUM' | 'STUDENT' | null = null
  if (hasRoles) affiliation = activeRole(p, 'alumni') ? 'ALUM' : opts.includeStudents && activeRole(p, 'student') ? 'STUDENT' : null
  else affiliation = !opts.includeStudents || opts.heldAffiliation === 'ALUM' ? 'ALUM' : 'STUDENT'
  if (!affiliation) return { skip: 'not_on_roster' }
  const email = bestEmail(p)
  if (!email) return { skip: 'no_email' }
  const name = bestName(p)
  if (!name) return { skip: 'no_name' }
  return { guid: p.id, record: { external_id: collegeId(p, opts.system), email, first_name: name.first, last_name: name.last, affiliation } }
}

/** Class year, degree and major for one person, from their latest awarded credential. */
export type DegreeFacts = { guid: string; classYear: number | null; degree: string | null; major: string | null; at: string }

const yearOf = (s: string | null | undefined) => {
  const y = s ? Number(String(s).slice(0, 4)) : NaN
  return Number.isInteger(y) && y >= 1900 && y <= 2100 ? y : null
}

export function degreeFacts(c: EthosStudentCredential, credentials: Map<string, EthosLookup>, disciplines: Map<string, EthosLookup>): DegreeFacts | null {
  const guid = c.student?.id
  if (!guid) return null
  const earned = (c.credentials ?? []).map((x) => ({ ref: x.credential?.id, on: x.earnedOn ?? null })).filter((x) => x.ref)
  if (!earned.length && !c.graduatedOn && !c.graduationYear) return null
  const on = c.graduatedOn ?? earned.find((e) => e.on)?.on ?? null
  const classYear = (typeof c.graduationYear === 'number' ? c.graduationYear : yearOf(c.graduationYear ?? null)) ?? yearOf(on)
  const label = (l: EthosLookup | undefined) => (l ? (l.abbreviation || l.title || l.code || '').trim() || null : null)
  const degree = earned.map((e) => label(credentials.get(e.ref!))).find(Boolean) ?? null
  const majors = (c.disciplines ?? []).map((d) => disciplines.get(d.discipline?.id ?? '')).filter((d): d is EthosLookup => !!d)
  const major = (majors.find((d) => (d.type ?? '').toLowerCase() === 'major') ?? majors[0])?.title?.trim() ?? null
  return { guid, classYear, degree, major, at: on ?? String(classYear ?? '') }
}

/** Several degrees for one person: the latest wins (an MBA after a BA). */
export function latestByPerson(facts: DegreeFacts[]): Map<string, DegreeFacts> {
  const out = new Map<string, DegreeFacts>()
  for (const f of facts) {
    const prev = out.get(f.guid)
    if (!prev || f.at > prev.at) out.set(f.guid, f)
  }
  return out
}
