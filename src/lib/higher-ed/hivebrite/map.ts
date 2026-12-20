// Pure helpers for the Hivebrite connector. Unit-tested in src/test/hivebrite-map.test.ts.
//
// Hivebrite runs many colleges' alumni communities. A Back Office admin creates a Service App (Integrations, External
// integrations, Service apps), which gives a client ID and secret; NextChapter signs in with them (client credentials,
// audience=partner) at its zone's authorization host and lists the community's members with their full profile:
//   POST https://auth.<zone>.hivebrite.com/oauth2/token        grant_type=client_credentials&audience=partner
//   GET  https://api.<zone>.hivebrite.com/admin/v3.1/users?full_profile=true&per_page=30&page=N&order=-id
// The full profile (first and last name, external_id, deceased, do_not_contact) is capped at 30 a page and 100 calls a
// minute, so a large community's first read runs across several nights; after that only profiles updated since the
// last complete pass are read (updated_since). https://docs.hivebrite.com/partner/admin

export const ZONES = [
  { value: 'us', label: 'United States' },
  { value: 'eu', label: 'Europe' },
  { value: 'apac', label: 'Asia-Pacific' },
  { value: 'ch', label: 'Switzerland' },
] as const
export type HivebriteZone = (typeof ZONES)[number]['value']

export const isZone = (v: string): v is HivebriteZone => ZONES.some((z) => z.value === v)
export const authUrl = (zone: HivebriteZone) => `https://auth.${zone}.hivebrite.com/oauth2/token`
export const apiBase = (zone: HivebriteZone) => `https://api.${zone}.hivebrite.com`

/** Client IDs and secrets are letters, digits and - _ . ~ */
export const isClientId = (v: string) => /^[A-Za-z0-9._~-]{8,200}$/.test(v.trim())
export const isClientSecret = (v: string) => /^[A-Za-z0-9._~-]{16,300}$/.test(v.trim())

export const PER_PAGE = 30

/** One page of full profiles, oldest id first (order=-id is ascending: Hivebrite's order is inverted). */
export function usersPath(page: number, since: Date | null): string {
  const q = new URLSearchParams({ full_profile: 'true', per_page: String(PER_PAGE), page: String(page), order: '-id' })
  if (since) q.set('updated_since', since.toISOString().replace(/\.\d{3}Z$/, 'Z'))
  return `/admin/v3.1/users?${q}`
}

export type HivebriteUser = {
  id?: number
  email?: string | null
  email2?: string | null
  email3?: string | null
  primary_email_choice?: string | null
  firstname?: string | null
  lastname?: string | null
  external_id?: string | null
  deceased?: boolean | null
  do_not_contact?: boolean | null
  is_active?: boolean | null
}

const text = (v: unknown) => (v === null || v === undefined ? '' : String(v).trim())
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** The address the member chose as primary, else the first that is one. */
export function primaryEmail(u: HivebriteUser): string {
  const chosen = u.primary_email_choice === 'email2' ? u.email2 : u.primary_email_choice === 'email3' ? u.email3 : u.email
  return ([chosen, u.email, u.email2, u.email3].map(text).find((x) => EMAIL.test(x)) ?? '').toLowerCase()
}

export type HivebriteSkip = 'deceased' | 'no_email' | 'no_name'

/** A roster record from a member, or why it is left out (a deceased member's ID goes to the sync's gone list). */
export function rosterRecord(u: HivebriteUser, affiliation: 'ALUM' | 'STUDENT'): { record: Record<string, unknown> } | { skip: HivebriteSkip; externalId: string } {
  const externalId = text(u.external_id) || (u.id !== undefined && u.id !== null ? `hivebrite:${u.id}` : '')
  if (u.deceased) return { skip: 'deceased', externalId }
  const email = primaryEmail(u)
  if (!email) return { skip: 'no_email', externalId }
  const first = text(u.firstname)
  const last = text(u.lastname)
  if (!first || !last || !externalId) return { skip: 'no_name', externalId }
  const record: Record<string, unknown> = { external_id: externalId, email, first_name: first, last_name: last, affiliation }
  if (u.do_not_contact) record.do_not_contact = 'true'
  return { record }
}

/** Where a run starts: the saved page of an unfinished pass, else page 1 of a new pass since the last complete one. */
export function passStart(c: { cursorPage: number | null; cursorSince: Date | null; syncedThrough: Date | null }): { page: number; since: Date | null; startedNew: boolean } {
  if (c.cursorPage && c.cursorPage > 0) return { page: c.cursorPage, since: c.cursorSince, startedNew: false }
  // An hour's overlap, so an edit made while the last pass ran is not missed.
  return { page: 1, since: c.syncedThrough ? new Date(c.syncedThrough.getTime() - 3600_000) : null, startedNew: true }
}
