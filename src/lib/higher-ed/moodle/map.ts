// Pure helpers for the Moodle connector. Unit-tested in src/test/moodle-map.test.ts.
//
// The college's Moodle admin turns on web services and REST, makes an external service with three functions
// (core_cohort_get_cohorts, core_cohort_get_cohort_members, core_user_get_users_by_field) and a token for a user whose
// system role can see cohorts and user details, and picks the cohort to bring in (a cohort of alumni or of current
// students; many colleges fill cohorts from their records system). Calls go to <moodle>/webservice/rest/server.php
// with wstoken, wsfunction and moodlewsrestformat=json; a failure comes back as HTTP 200 with
// { exception, errorcode, message }. Facts from Moodle's source (cohort/externallib.php, user/externallib.php,
// lib/classes/user.php, webservice/lib.php) and https://docs.moodle.org/en/Using_web_services.

/** The Moodle site's address, which may sit under a path (https://school.edu/moodle). Pages after it are dropped. */
export function checkMoodleUrl(raw: string): { base: string; host: string } | { error: string } {
  const s = raw.trim()
  if (!s) return { error: 'Enter your Moodle address, the one you sign in to Moodle at.' }
  let u: URL
  try {
    u = new URL(/^[a-z]+:\/\//i.test(s) ? s : `https://${s}`)
  } catch {
    return { error: 'That isn’t a web address. It looks like moodle.school.edu.' }
  }
  if (u.protocol !== 'https:') return { error: 'The address must start with https://.' }
  if (u.username || u.password || u.port) return { error: 'Enter just the address, like moodle.school.edu.' }
  const host = u.hostname.toLowerCase()
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(host)) return { error: 'That isn’t a Moodle address. It looks like moodle.school.edu.' }
  const path = u.pathname
    .replace(/\/(login|my|course|admin|webservice|user|cohort|index\.php)(\/.*)?$/i, '')
    .replace(/\/+$/, '')
  if (!/^(\/[A-Za-z0-9._~-]+)*$/.test(path)) return { error: 'Enter just the address, like moodle.school.edu.' }
  return { base: `https://${host}${path}`, host }
}

/** Moodle web service tokens are 32 hex characters. */
export const isMoodleToken = (t: string) => /^[a-f0-9]{32}$/i.test(t.trim())

export const FUNCTIONS = ['core_cohort_get_cohorts', 'core_cohort_get_cohort_members', 'core_user_get_users_by_field'] as const

/** The error Moodle answered with (HTTP 200, JSON), or null if the answer isn't one. */
export function wsError(body: unknown): { exception: string; errorcode: string; message: string } | null {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null
  const b = body as Record<string, unknown>
  if (typeof b.exception !== 'string') return null
  return { exception: b.exception, errorcode: String(b.errorcode ?? ''), message: String(b.message ?? '').slice(0, 300) }
}

/** Plain-language advice for a Moodle error. */
export function explain(e: { exception: string; errorcode: string; message: string }): { auth: boolean; text: string } {
  if (e.errorcode === 'invalidtoken') return { auth: true, text: 'Moodle didn’t accept the token. Check it in Site administration, Server, Web services, Manage tokens.' }
  if (e.errorcode === 'accessexception') {
    return { auth: false, text: `Moodle refused the call: the token’s service needs the functions ${FUNCTIONS.join(', ')}, web services and REST must be on, and the user needs webservice/rest:use.` }
  }
  if (e.errorcode === 'nopermissions' || /required_capability_exception/.test(e.exception)) {
    return { auth: false, text: 'The token’s user can’t see cohorts or users. Give it a system role with moodle/cohort:view, moodle/user:viewdetails, moodle/user:viewalldetails and moodle/site:viewuseridentity.' }
  }
  return { auth: false, text: `Moodle answered: ${e.message || e.errorcode || e.exception}` }
}

/** Form fields for a call, with arrays as name[0]=… as Moodle's REST server reads them. */
export function formParams(params: Record<string, string | number | (string | number)[]>): [string, string][] {
  const out: [string, string][] = []
  for (const [k, v] of Object.entries(params)) {
    if (Array.isArray(v)) v.forEach((x, i) => out.push([`${k}[${i}]`, String(x)]))
    else out.push([k, String(v)])
  }
  return out
}

export type MoodleUser = { id?: number; username?: string; firstname?: string; lastname?: string; fullname?: string; email?: string; idnumber?: string; suspended?: boolean }

const text = (v: unknown) => (v === null || v === undefined ? '' : String(v).trim())
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export type MoodleSkip = 'suspended' | 'no_email' | 'no_name'

/** A roster record from a Moodle user, or why it is left out. */
export function rosterRecord(u: MoodleUser, affiliation: 'ALUM' | 'STUDENT'): { record: Record<string, unknown> } | { skip: MoodleSkip } {
  if (u.suspended === true) return { skip: 'suspended' }
  const email = text(u.email).toLowerCase()
  if (!EMAIL.test(email)) return { skip: 'no_email' }
  const first = text(u.firstname)
  const last = text(u.lastname)
  const externalId = text(u.idnumber) || (text(u.id) ? `moodle:${text(u.id)}` : '')
  if (!first || !last || !externalId) return { skip: 'no_name' }
  return { record: { external_id: externalId, email, first_name: first, last_name: last, affiliation } }
}
