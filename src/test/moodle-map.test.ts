import { expect, it } from 'vitest'
import { checkMoodleUrl, explain, formParams, isMoodleToken, rosterRecord, wsError } from '@/lib/higher-ed/moodle/map'

it('checkMoodleUrl keeps a path the site sits under and drops pages after it', () => {
  expect(checkMoodleUrl('moodle.northfield.edu')).toEqual({ base: 'https://moodle.northfield.edu', host: 'moodle.northfield.edu' })
  expect(checkMoodleUrl('https://www.northfield.edu/moodle/login/index.php')).toEqual({ base: 'https://www.northfield.edu/moodle', host: 'www.northfield.edu' })
  expect(checkMoodleUrl('https://moodle.northfield.edu/my/')).toMatchObject({ base: 'https://moodle.northfield.edu' })
  expect(checkMoodleUrl('http://moodle.northfield.edu')).toHaveProperty('error')
  expect(checkMoodleUrl('https://moodle.northfield.edu:8080')).toHaveProperty('error')
  expect(checkMoodleUrl('')).toHaveProperty('error')
})

it('isMoodleToken wants 32 hex characters', () => {
  expect(isMoodleToken('0123456789abcdef'.repeat(2))).toBe(true)
  expect(isMoodleToken('xyz')).toBe(false)
})

it('formParams writes arrays as name[i]', () => {
  expect(formParams({ field: 'id', values: [4, 9] })).toEqual([['field', 'id'], ['values[0]', '4'], ['values[1]', '9']])
})

it('wsError and explain read Moodle error answers', () => {
  expect(wsError([{ id: 1 }])).toBeNull()
  const bad = wsError({ exception: 'moodle_exception', errorcode: 'invalidtoken', message: 'Invalid token' })
  expect(bad).not.toBeNull()
  expect(explain(bad!).auth).toBe(true)
  expect(explain({ exception: 'webservice_access_exception', errorcode: 'accessexception', message: '' }).auth).toBe(false)
  expect(explain({ exception: 'required_capability_exception', errorcode: 'nopermissions', message: '' }).text).toMatch(/moodle\/cohort:view/)
})

it('rosterRecord uses the ID number, else the Moodle ID, and leaves out suspended accounts', () => {
  expect(rosterRecord({ id: 5, firstname: 'Ana', lastname: 'Ruiz', email: 'Ana@Northfield.edu', idnumber: 'S100' }, 'ALUM')).toEqual({
    record: { external_id: 'S100', email: 'ana@northfield.edu', first_name: 'Ana', last_name: 'Ruiz', affiliation: 'ALUM' },
  })
  expect(rosterRecord({ id: 6, firstname: 'Bo', lastname: 'Chen', email: 'bo@northfield.edu' }, 'STUDENT')).toMatchObject({ record: { external_id: 'moodle:6', affiliation: 'STUDENT' } })
  expect(rosterRecord({ id: 7, firstname: 'Cy', lastname: 'Dee', email: 'cy@northfield.edu', suspended: true }, 'ALUM')).toEqual({ skip: 'suspended' })
  expect(rosterRecord({ id: 8, firstname: 'Di', lastname: 'Eve' }, 'ALUM')).toEqual({ skip: 'no_email' })
})
