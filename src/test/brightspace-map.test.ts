import { expect, it } from 'vitest'
import { checkBrightspaceHost, checkRoleName, findRoleId, inRole, isClientId, lpVersion, rosterRecord, splitName } from '@/lib/higher-ed/brightspace/map'

it('checkBrightspaceHost takes a bare host or an address, https only, never the auth service', () => {
  expect(checkBrightspaceHost('northfield.brightspace.com')).toEqual({ host: 'northfield.brightspace.com' })
  expect(checkBrightspaceHost('https://D2L.Northfield.edu/d2l/home')).toEqual({ host: 'd2l.northfield.edu' })
  expect(checkBrightspaceHost('http://d2l.northfield.edu')).toHaveProperty('error')
  expect(checkBrightspaceHost('auth.brightspace.com')).toHaveProperty('error')
})

it('checks the app fields and the role name', () => {
  expect(isClientId('3f2a9c1e-5b7d-4e8f-9a0b-1c2d3e4f5a6b')).toBe(true)
  expect(isClientId('12345')).toBe(false)
  expect(checkRoleName('Student')).toEqual({ roleName: 'Student' })
  expect(checkRoleName('<script>')).toHaveProperty('error')
})

it('lpVersion reads the newest lp version', () => {
  expect(lpVersion([{ ProductCode: 'le', LatestVersion: '1.88' }, { ProductCode: 'lp', LatestVersion: '1.52', SupportedVersions: ['1.49', '1.52'] }])).toBe('1.52')
  expect(lpVersion({})).toBeNull()
})

it('findRoleId and inRole match by name or code, any case', () => {
  const roles = [{ Identifier: '110', DisplayName: 'Learner', Code: 'student' }, { Identifier: '109', DisplayName: 'Instructor', Code: 'instr' }]
  expect(findRoleId(roles, 'learner')).toBe('110')
  expect(findRoleId(roles, 'Student')).toBe('110')
  expect(findRoleId(roles, 'Alumni')).toBeNull()
  expect(inRole({ Role: { Id: 110, Code: 'student', Name: 'Learner' } }, 'Learner')).toBe(true)
  expect(inRole({ Role: { Id: 109, Code: 'instr', Name: 'Instructor' } }, 'Learner')).toBe(false)
})

it('splitName reads "Last, First" and "First Last"', () => {
  expect(splitName('Ruiz, Ana')).toEqual({ first: 'Ana', last: 'Ruiz' })
  expect(splitName('Ana Maria Ruiz')).toEqual({ first: 'Ana Maria', last: 'Ruiz' })
  expect(splitName('Ana')).toEqual({ first: '', last: '' })
})

it('rosterRecord uses the Org Defined ID, else the Brightspace ID', () => {
  expect(rosterRecord({ User: { Identifier: '501', DisplayName: 'Ana Ruiz', EmailAddress: 'Ana@Northfield.edu', OrgDefinedId: 'S100' } }, 'STUDENT')).toEqual({
    record: { external_id: 'S100', email: 'ana@northfield.edu', first_name: 'Ana', last_name: 'Ruiz', affiliation: 'STUDENT' },
  })
  expect(rosterRecord({ User: { Identifier: '502', DisplayName: 'Bo Chen', UserName: 'bo@northfield.edu' } }, 'ALUM')).toMatchObject({ record: { external_id: 'd2l:502', affiliation: 'ALUM' } })
  expect(rosterRecord({ User: { Identifier: '503', DisplayName: 'Cy Dee' } }, 'STUDENT')).toEqual({ skip: 'no_email' })
})
