import { expect, it } from 'vitest'
import { fieldMap, isAccountId, isGroupId, membersPath, rosterRecord } from '@/lib/higher-ed/emma/map'

it('pages a group 500 members at a time', () => {
  expect(membersPath('1234567', '150', 1000)).toBe('/1234567/groups/150/members?start=1000&end=1500')
  expect(isAccountId('1234567')).toBe(true)
  expect(isAccountId('12/../x')).toBe(false)
  expect(isGroupId('150')).toBe(true)
  expect(isGroupId('150/members')).toBe(false)
})

it('finds the name, student ID and class year fields by shortcut or display name', () => {
  const m = fieldMap([
    { shortcut_name: 'first_name', display_name: 'First Name' },
    { shortcut_name: 'last_name', display_name: 'Last Name' },
    { shortcut_name: 'sis_number', display_name: 'Student ID' },
    { shortcut_name: 'grad_year', display_name: 'Graduation Year' },
    { shortcut_name: 'favorite_food', display_name: 'Favorite food' },
  ])
  expect(m).toEqual({ first: 'first_name', last: 'last_name', studentId: 'sis_number', studentIdLabel: 'Student ID', classYear: 'grad_year' })
  expect(fieldMap([])).toEqual({ first: 'first_name', last: 'last_name', studentId: null, studentIdLabel: null, classYear: null })
})

it('builds a record, carries opt-outs over, and leaves out bouncing or deleted members', () => {
  const map = { first: 'first_name', last: 'last_name', studentId: 'sis_number', studentIdLabel: 'Student ID', classYear: 'grad_year' }
  const m = { member_id: 200, email: 'Jordan@Example.com', status: 'active', member_status_id: 'a', fields: { first_name: 'Jordan', last_name: 'Reyes', sis_number: 'S1001', grad_year: 'Class of 2019' }, deleted_at: null }
  expect(rosterRecord(m, map, 'ALUM')).toEqual({ record: { external_id: 'S1001', email: 'jordan@example.com', first_name: 'Jordan', last_name: 'Reyes', affiliation: 'ALUM', class_year: '2019' } })
  const out = rosterRecord({ ...m, member_status_id: 'o', status: 'opt-out', fields: { first_name: 'Jordan', last_name: 'Reyes' } }, map, 'STUDENT')
  expect(out).toEqual({ record: { external_id: 'emma:200', email: 'jordan@example.com', first_name: 'Jordan', last_name: 'Reyes', affiliation: 'STUDENT', do_not_contact: 'true' } })
  expect(rosterRecord({ ...m, member_status_id: 'e' }, map, 'ALUM')).toEqual({ skip: 'bounced' })
  expect(rosterRecord({ ...m, deleted_at: '@D:2011-01-02T10:27:43' }, map, 'ALUM')).toEqual({ skip: 'deleted' })
  expect(rosterRecord({ ...m, fields: { first_name: 'Jordan' } }, map, 'ALUM')).toEqual({ skip: 'no_name' })
})
