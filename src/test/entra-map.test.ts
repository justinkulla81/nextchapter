import { expect, it } from 'vitest'
import { checkSearch, groupSearchPath, isGuid, isTenant, membersPath, nextLink, rosterRecord } from '@/lib/higher-ed/entra/map'

it('checks tenant and client IDs', () => {
  expect(isGuid('3f2a9c1e-5b7d-4e8f-9a0b-1c2d3e4f5a6b')).toBe(true)
  expect(isTenant('northfield.onmicrosoft.com')).toBe(true)
  expect(isTenant('not a tenant')).toBe(false)
})

it('checkSearch keeps searches to words', () => {
  expect(checkSearch(' Alumni ')).toEqual({ q: 'Alumni' })
  expect(checkSearch('Alumni (email for life)')).toEqual({ q: 'Alumni (email for life)' })
  expect(checkSearch('a" OR "x')).toHaveProperty('error')
})

it('builds the search and members addresses with the cast and $count', () => {
  expect(decodeURIComponent(groupSearchPath('Alumni'))).toContain('$search="displayName:Alumni"')
  const m = decodeURIComponent(membersPath('g1'))
  expect(m).toContain('/v1.0/groups/g1/transitiveMembers/microsoft.graph.user?')
  expect(m).toContain('$count=true')
  expect(m).toContain('employeeId')
})

it('nextLink stays on Microsoft Graph', () => {
  expect(nextLink('https://graph.microsoft.com/v1.0/groups/g1/transitiveMembers?$skiptoken=x')).toMatch(/^https:\/\/graph\.microsoft\.com\//)
  expect(nextLink('https://evil.example/next')).toBeNull()
  expect(nextLink(undefined)).toBeNull()
})

it('rosterRecord uses employeeId, mail before UPN, and leaves out disabled accounts', () => {
  expect(rosterRecord({ id: 'u1', givenName: 'Ana', surname: 'Ruiz', mail: 'Ana@alumni.northfield.edu', employeeId: 'S100' }, 'ALUM')).toEqual({
    record: { external_id: 'S100', email: 'ana@alumni.northfield.edu', first_name: 'Ana', last_name: 'Ruiz', affiliation: 'ALUM' },
  })
  expect(rosterRecord({ id: 'u2', displayName: 'Bo Chen', userPrincipalName: 'bo@northfield.edu' }, 'STUDENT')).toMatchObject({ record: { external_id: 'entra:u2', email: 'bo@northfield.edu', first_name: 'Bo' } })
  expect(rosterRecord({ id: 'u3', givenName: 'Cy', surname: 'Dee', userPrincipalName: 'cy_gmail.com#EXT#@northfield.onmicrosoft.com' }, 'ALUM')).toEqual({ skip: 'no_email' })
  expect(rosterRecord({ id: 'u4', givenName: 'Di', surname: 'Eve', mail: 'di@northfield.edu', accountEnabled: false }, 'ALUM')).toEqual({ skip: 'disabled' })
})
