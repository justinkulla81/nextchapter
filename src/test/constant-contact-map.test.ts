import { expect, it } from 'vitest'
import { contactsPath, fieldMap, isClientId, isListId, nextHref, rosterRecord } from '@/lib/higher-ed/constant-contact/map'

const LIST = '6f3c1a2e-8b4d-4e9f-a1c2-3d4e5f6a7b8c'

it('reads a list 500 at a time with custom fields, and follows only contacts pages on api.cc.email', () => {
  expect(decodeURIComponent(contactsPath(LIST))).toBe(`/contacts?lists=${LIST}&include=custom_fields&limit=500`)
  expect(nextHref('/v3/contacts?cursor=bGltaXQ9NTAw')).toBe('/contacts?cursor=bGltaXQ9NTAw')
  expect(nextHref('https://api.cc.email/v3/contacts?cursor=abc')).toBe('/contacts?cursor=abc')
  expect(nextHref('https://evil.example.com/v3/contacts?cursor=abc')).toBeNull()
  expect(nextHref('/v3/account/summary')).toBeNull()
  expect(nextHref(undefined)).toBeNull()
})

it('checks the shape of the API key and list ID', () => {
  expect(isClientId('1a2b3c4d-5e6f-7a8b-9c0d-1e2f3a4b5c6d')).toBe(true)
  expect(isClientId('nope')).toBe(false)
  expect(isListId(LIST)).toBe(true)
  expect(isListId('../contacts')).toBe(false)
})

it('finds the student ID and class year custom fields by label or name', () => {
  const m = fieldMap([
    { custom_field_id: 'f1', label: 'Student ID', name: 'student_id' },
    { custom_field_id: 'f2', label: 'Class Year', name: 'class_year' },
    { custom_field_id: 'f3', label: 'Favorite color', name: 'color' },
  ])
  expect(m).toEqual({ studentId: 'f1', studentIdLabel: 'Student ID', classYear: 'f2' })
  expect(fieldMap([])).toEqual({ studentId: null, studentIdLabel: null, classYear: null })
})

it('builds a record, carries unsubscribes over, and leaves out deleted or nameless contacts', () => {
  const map = { studentId: 'f1', studentIdLabel: 'Student ID', classYear: 'f2' }
  const c = {
    contact_id: 'c-1',
    email_address: { address: 'Jordan@Example.com', permission_to_send: 'implicit' },
    first_name: 'Jordan',
    last_name: 'Reyes',
    custom_fields: [{ custom_field_id: 'f1', value: 'S1001' }, { custom_field_id: 'f2', value: 'Class of 2019' }],
  }
  expect(rosterRecord(c, map, 'ALUM')).toEqual({ record: { external_id: 'S1001', email: 'jordan@example.com', first_name: 'Jordan', last_name: 'Reyes', affiliation: 'ALUM', class_year: '2019' } })
  const unsub = rosterRecord({ ...c, custom_fields: [], email_address: { address: 'a@example.com', permission_to_send: 'unsubscribed' } }, map, 'STUDENT')
  expect(unsub).toEqual({ record: { external_id: 'constantcontact:c-1', email: 'a@example.com', first_name: 'Jordan', last_name: 'Reyes', affiliation: 'STUDENT', do_not_contact: 'true' } })
  expect(rosterRecord({ ...c, deleted_at: '2026-01-01' }, map, 'ALUM')).toEqual({ skip: 'deleted' })
  expect(rosterRecord({ ...c, last_name: '' }, map, 'ALUM')).toEqual({ skip: 'no_name' })
  expect(rosterRecord({ ...c, email_address: null }, map, 'ALUM')).toEqual({ skip: 'no_email' })
})
