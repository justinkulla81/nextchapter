import { expect, it } from 'vitest'
import { checkOktaHost, checkSearch, groupSearchPath, isApiToken, isGroupId, membersPath, nextLink, rosterRecord } from '@/lib/higher-ed/okta/map'

it('checks the Okta address, dropping -admin', () => {
  expect(checkOktaHost('https://northfield-admin.okta.com/admin/dashboard')).toEqual({ host: 'northfield.okta.com' })
  expect(checkOktaHost('login.northfield.edu')).toEqual({ host: 'login.northfield.edu' })
  expect(checkOktaHost('http://northfield.okta.com')).toHaveProperty('error')
  expect(checkOktaHost('127.0.0.1')).toHaveProperty('error')
})

it('checks tokens, group IDs and searches', () => {
  expect(isApiToken('00aBcDeFgHiJkLmNoPqRsTuVwXyZ0123456789_-AB')).toBe(true)
  expect(isApiToken('short')).toBe(false)
  expect(isGroupId('00g1abcdEFGH2345ijkl')).toBe(true)
  expect(checkSearch(' Alumni ')).toEqual({ q: 'Alumni' })
  expect(checkSearch('a" or "b')).toHaveProperty('error')
  expect(groupSearchPath('Class of 2020')).toBe('/api/v1/groups?q=Class+of+2020&limit=50')
  expect(membersPath('00g1abcdEFGH2345ijkl')).toBe('/api/v1/groups/00g1abcdEFGH2345ijkl/users?limit=200')
})

it('follows rel="next" only on the same Okta and group', () => {
  const g = '00g1abcdEFGH2345ijkl'
  const ok = `<https://northfield.okta.com/api/v1/groups/${g}/users?limit=200>; rel="self", <https://northfield.okta.com/api/v1/groups/${g}/users?after=00u9&limit=200>; rel="next"`
  expect(nextLink(ok, 'northfield.okta.com', g)).toBe(`https://northfield.okta.com/api/v1/groups/${g}/users?after=00u9&limit=200`)
  expect(nextLink(`<https://evil.example.com/api/v1/groups/${g}/users?after=1>; rel="next"`, 'northfield.okta.com', g)).toBeNull()
  expect(nextLink(`<https://northfield.okta.com/api/v1/users?after=1>; rel="next"`, 'northfield.okta.com', g)).toBeNull()
  expect(nextLink(null, 'northfield.okta.com', g)).toBeNull()
})

it('builds a record or says why a member is left out', () => {
  const u = { id: '00u1', status: 'ACTIVE', profile: { firstName: 'Jordan', lastName: 'Reyes', email: 'Jordan.Reyes@alumni.northfield.edu', login: 'jreyes', employeeNumber: 'S1001' } }
  expect(rosterRecord(u, 'ALUM')).toEqual({ record: { external_id: 'S1001', email: 'jordan.reyes@alumni.northfield.edu', first_name: 'Jordan', last_name: 'Reyes', affiliation: 'ALUM' } })
  expect(rosterRecord({ ...u, profile: { ...u.profile, employeeNumber: null } }, 'STUDENT')).toMatchObject({ record: { external_id: 'okta:00u1', affiliation: 'STUDENT' } })
  expect(rosterRecord({ ...u, status: 'DEPROVISIONED' }, 'ALUM')).toEqual({ skip: 'deactivated' })
  expect(rosterRecord({ ...u, profile: { ...u.profile, email: 'x', login: 'jreyes' } }, 'ALUM')).toEqual({ skip: 'no_email' })
  expect(rosterRecord({ ...u, profile: { ...u.profile, lastName: '' } }, 'ALUM')).toEqual({ skip: 'no_name' })
})
