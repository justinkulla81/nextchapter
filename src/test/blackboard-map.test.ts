import { expect, it } from 'vitest'
import { checkLearnHost, isAppKey, isAppSecret, nextPage, roleChoices, rosterRecord, usersPath } from '@/lib/higher-ed/blackboard/map'

it('checks the Learn address', () => {
  expect(checkLearnHost('https://northfield.blackboard.com/ultra')).toEqual({ host: 'northfield.blackboard.com' })
  expect(checkLearnHost('learn.northfield.edu')).toEqual({ host: 'learn.northfield.edu' })
  expect(checkLearnHost('http://learn.northfield.edu')).toHaveProperty('error')
  expect(checkLearnHost('10.0.0.5')).toHaveProperty('error')
  expect(checkLearnHost('localhost')).toHaveProperty('error')
})

it('checks the application key and secret', () => {
  expect(isAppKey('3f2a9c1e-5b7d-4e8f-9a0b-1c2d3e4f5a6b')).toBe(true)
  expect(isAppKey('nope')).toBe(false)
  expect(isAppSecret('aB3dE5fG7hJ9kL1mN3pQ5rS7tU9vW1xY')).toBe(true)
  expect(isAppSecret('short')).toBe(false)
})

it('lists users by role and follows nextPage only on the same Learn users endpoint', () => {
  const p = decodeURIComponent(usersPath('ALUMNI'))
  expect(p).toContain('/learn/api/public/v1/users?institutionRoleIds=ALUMNI')
  expect(p).toContain('limit=100')
  expect(p).toContain('contact.email')
  expect(nextPage('/learn/api/public/v1/users?offset=100&limit=100', 'school.blackboard.com')).toBe('https://school.blackboard.com/learn/api/public/v1/users?offset=100&limit=100')
  expect(nextPage('https://evil.example.com/learn/api/public/v1/users?offset=100', 'school.blackboard.com')).toBeNull()
  expect(nextPage('/learn/api/public/v1/courses?offset=100', 'school.blackboard.com')).toBeNull()
  expect(nextPage(undefined, 'school.blackboard.com')).toBeNull()
})

it('puts alumni roles first, then students', () => {
  const r = roleChoices([
    { roleId: 'FACULTY', name: 'Faculty' },
    { roleId: 'STUDENT', name: 'Student' },
    { roleId: 'ALUMNI', name: 'Alumni' },
    { roleId: 'bad role!', name: 'x' },
  ])
  expect(r.map((x) => x.id)).toEqual(['ALUMNI', 'STUDENT', 'FACULTY'])
})

it('builds a record, preferring the personal email and the student ID', () => {
  const u = { id: '_12_1', externalId: 'jreyes', studentId: 'S1001', name: { given: 'Jordan', family: 'Reyes' }, contact: { email: 'Jordan@example.com', institutionEmail: 'jreyes@northfield.edu' }, availability: { available: 'No' }, institutionRoleIds: ['ALUMNI'] }
  expect(rosterRecord(u, 'ALUMNI', 'ALUM')).toEqual({ record: { external_id: 'S1001', email: 'jordan@example.com', first_name: 'Jordan', last_name: 'Reyes', affiliation: 'ALUM' } })
  expect(rosterRecord({ ...u, studentId: null, contact: { institutionEmail: 'jreyes@northfield.edu' } }, 'ALUMNI', 'ALUM')).toMatchObject({ record: { external_id: 'jreyes', email: 'jreyes@northfield.edu' } })
  expect(rosterRecord({ ...u, institutionRoleIds: ['STUDENT'] }, 'ALUMNI', 'ALUM')).toEqual({ skip: 'not_in_role' })
  expect(rosterRecord({ ...u, contact: {} }, 'ALUMNI', 'ALUM')).toEqual({ skip: 'no_email' })
  expect(rosterRecord({ ...u, name: { given: 'Jordan' } }, 'ALUMNI', 'ALUM')).toEqual({ skip: 'no_name' })
})
