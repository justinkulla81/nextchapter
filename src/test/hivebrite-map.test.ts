import { expect, it } from 'vitest'
import { apiBase, authUrl, isClientSecret, isZone, passStart, primaryEmail, rosterRecord, usersPath } from '@/lib/higher-ed/hivebrite/map'

it('builds the zone hosts and rejects unknown zones', () => {
  expect(isZone('us')).toBe(true)
  expect(isZone('evil.example.com/')).toBe(false)
  expect(authUrl('eu')).toBe('https://auth.eu.hivebrite.com/oauth2/token')
  expect(apiBase('apac')).toBe('https://api.apac.hivebrite.com')
  expect(isClientSecret('short')).toBe(false)
})

it('asks for full profiles, oldest id first, with updated_since when given', () => {
  const full = decodeURIComponent(usersPath(3, null))
  expect(full).toContain('/admin/v3.1/users?full_profile=true&per_page=30&page=3&order=-id')
  expect(full).not.toContain('updated_since')
  expect(decodeURIComponent(usersPath(1, new Date('2026-12-20T03:00:00.000Z')))).toContain('updated_since=2026-12-20T03:00:00Z')
})

it('starts a new pass, or carries on an unfinished one', () => {
  expect(passStart({ cursorPage: null, cursorSince: null, syncedThrough: null })).toEqual({ page: 1, since: null, startedNew: true })
  expect(passStart({ cursorPage: 41, cursorSince: null, syncedThrough: null })).toEqual({ page: 41, since: null, startedNew: false })
  const next = passStart({ cursorPage: null, cursorSince: null, syncedThrough: new Date('2026-12-20T03:00:00Z') })
  expect(next.since?.toISOString()).toBe('2026-12-20T02:00:00.000Z')
})

it('uses the email the member chose as primary', () => {
  expect(primaryEmail({ email: 'old@northfield.edu', email2: 'Jordan@example.com', primary_email_choice: 'email2' })).toBe('jordan@example.com')
  expect(primaryEmail({ email: 'nope', email2: 'j@example.com' })).toBe('j@example.com')
})

it('builds a record, carries do-not-contact, and sends deceased members to the gone list', () => {
  const u = { id: 4217, email: 'amelia@example.com', firstname: 'Amelia', lastname: 'Rodriguez', external_id: 'S1001', deceased: false, do_not_contact: true }
  expect(rosterRecord(u, 'ALUM')).toEqual({ record: { external_id: 'S1001', email: 'amelia@example.com', first_name: 'Amelia', last_name: 'Rodriguez', affiliation: 'ALUM', do_not_contact: 'true' } })
  expect(rosterRecord({ ...u, external_id: null, do_not_contact: false }, 'ALUM')).toMatchObject({ record: { external_id: 'hivebrite:4217' } })
  expect(rosterRecord({ ...u, deceased: true }, 'ALUM')).toEqual({ skip: 'deceased', externalId: 'S1001' })
  expect(rosterRecord({ ...u, lastname: '' }, 'ALUM')).toMatchObject({ skip: 'no_name' })
})
