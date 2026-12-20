import { expect, it } from 'vitest'
import { GOOGLE_SCOPES, checkGroupEmail, membersPath, parseServiceKey, rosterRecord, studentId, usersPath } from '@/lib/higher-ed/google-groups/map'

const key = JSON.stringify({ type: 'service_account', client_email: 'nextchapter@northfield-roster.iam.gserviceaccount.com', client_id: '104829384756102938475', private_key: '-----BEGIN PRIVATE KEY-----\nMIIE\n-----END PRIVATE KEY-----\n' })

it('reads a service account key and explains a bad one', () => {
  expect(parseServiceKey(key)).toMatchObject({ clientEmail: 'nextchapter@northfield-roster.iam.gserviceaccount.com', clientId: '104829384756102938475' })
  expect(parseServiceKey('not json')).toHaveProperty('error')
  expect(parseServiceKey(JSON.stringify({ type: 'authorized_user' }))).toHaveProperty('error')
})

it('asks only for read-only scopes', () => {
  expect(GOOGLE_SCOPES).toHaveLength(3)
  for (const s of GOOGLE_SCOPES) expect(s).toMatch(/\.readonly$/)
})

it('checks the group address and builds the paths', () => {
  expect(checkGroupEmail(' Alumni@Northfield.edu ')).toEqual({ groupKey: 'alumni@northfield.edu' })
  expect(checkGroupEmail('alumni')).toHaveProperty('error')
  const m = membersPath('alumni@northfield.edu', 'tok')
  expect(m).toContain('/groups/alumni%40northfield.edu/members?')
  expect(m).toContain('includeDerivedMembership=true')
  expect(m).toContain('pageToken=tok')
  expect(decodeURIComponent(usersPath())).toContain('customer=my_customer')
})

it('takes the Employee ID as the student ID, else a named custom ID', () => {
  expect(studentId({ externalIds: [{ type: 'organization', value: 'S1001' }] })).toBe('S1001')
  expect(studentId({ externalIds: [{ type: 'custom', customType: 'Student ID', value: 'S2002' }] })).toBe('S2002')
  expect(studentId({ externalIds: [{ type: 'custom', customType: 'Locker', value: '9' }] })).toBe('')
})

it('builds a record or says why a member is left out', () => {
  const u = { id: '115', primaryEmail: 'Jordan.Reyes@alumni.northfield.edu', name: { givenName: 'Jordan', familyName: 'Reyes' } }
  expect(rosterRecord({ id: '115' }, u, 'ALUM')).toEqual({ record: { external_id: 'google:115', email: 'jordan.reyes@alumni.northfield.edu', first_name: 'Jordan', last_name: 'Reyes', affiliation: 'ALUM' } })
  expect(rosterRecord({ id: 'x', email: 'someone@gmail.com' }, undefined, 'ALUM')).toEqual({ skip: 'outside_domain' })
  expect(rosterRecord({ id: '115' }, { ...u, suspended: true }, 'ALUM')).toEqual({ skip: 'suspended' })
  expect(rosterRecord({ id: '115' }, { ...u, name: { givenName: 'Jordan' } }, 'STUDENT')).toEqual({ skip: 'no_name' })
})
