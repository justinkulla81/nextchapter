import { expect, it } from 'vitest'
import { checkCanvasHost, isClientId, isClientSecret, nextLink, rosterRecord, splitName } from '@/lib/higher-ed/canvas/map'

it('checkCanvasHost takes a bare host or an address, https only', () => {
  expect(checkCanvasHost('northfield.instructure.com')).toEqual({ host: 'northfield.instructure.com' })
  expect(checkCanvasHost('https://Canvas.Northfield.edu/courses/12')).toEqual({ host: 'canvas.northfield.edu' })
  expect(checkCanvasHost('http://canvas.northfield.edu')).toHaveProperty('error')
  expect(checkCanvasHost('https://canvas.northfield.edu:8443')).toHaveProperty('error')
  expect(checkCanvasHost('localhost')).toHaveProperty('error')
  expect(checkCanvasHost('')).toHaveProperty('error')
})

it('checks the developer key fields', () => {
  expect(isClientId('10000000000123')).toBe(true)
  expect(isClientId('abc')).toBe(false)
  expect(isClientSecret('a'.repeat(64))).toBe(true)
  expect(isClientSecret('short')).toBe(false)
})

it('nextLink follows rel="next" only on the same Canvas', () => {
  const h = 'northfield.instructure.com'
  const link = `<https://${h}/api/v1/accounts/self/users?page=1&per_page=100>; rel="current",<https://${h}/api/v1/accounts/self/users?page=2&per_page=100>; rel="next",<https://${h}/api/v1/accounts/self/users?page=1&per_page=100>; rel="first"`
  expect(nextLink(link, h)).toBe(`https://${h}/api/v1/accounts/self/users?page=2&per_page=100`)
  expect(nextLink(`<https://evil.example/x>; rel="next"`, h)).toBeNull()
  expect(nextLink(`<https://${h}/x>; rel="last"`, h)).toBeNull()
  expect(nextLink(null, h)).toBeNull()
})

it('splitName uses Canvas names, then sortable_name, then the display name', () => {
  expect(splitName({ first_name: 'Ana', last_name: 'Ruiz' })).toEqual({ first: 'Ana', last: 'Ruiz' })
  expect(splitName({ sortable_name: 'Ruiz Gomez, Ana Maria' })).toEqual({ first: 'Ana Maria', last: 'Ruiz Gomez' })
  expect(splitName({ name: 'Ana Ruiz' })).toEqual({ first: 'Ana', last: 'Ruiz' })
  expect(splitName({ name: 'Ana' })).toEqual({ first: '', last: '' })
})

it('rosterRecord brings a student in with the SIS ID, else the Canvas ID', () => {
  expect(rosterRecord({ id: 7, sortable_name: 'Ruiz, Ana', sis_user_id: 'S100', email: 'Ana@Northfield.edu' })).toEqual({
    record: { external_id: 'S100', email: 'ana@northfield.edu', first_name: 'Ana', last_name: 'Ruiz', affiliation: 'STUDENT' },
  })
  expect(rosterRecord({ id: 8, name: 'Bo Chen', login_id: 'bo@northfield.edu' })).toMatchObject({ record: { external_id: 'canvas:8', email: 'bo@northfield.edu' } })
  expect(rosterRecord({ id: 9, name: 'Test Student', login_id: 'teststudent' })).toEqual({ skip: 'no_email' })
  expect(rosterRecord({ id: 10, name: 'Cy', email: 'cy@northfield.edu' })).toEqual({ skip: 'no_name' })
})
