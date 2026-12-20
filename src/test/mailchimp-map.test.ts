import { expect, it } from 'vitest'
import { apiBase, dataCenter, fieldMap, membersPath, rosterRecord } from '@/lib/higher-ed/mailchimp/map'

// A made-up key, built at run time so it is never a key-shaped string in the repository.
const FAKE = '0123456789abcdef'.repeat(2)

it('reads the data center from the key, and only from a real key shape', () => {
  expect(dataCenter(`${FAKE}-us6`)).toBe('us6')
  expect(dataCenter(`${FAKE}-evil.example.com`)).toBeNull()
  expect(dataCenter('nope')).toBeNull()
  expect(apiBase('us6')).toBe('https://us6.api.mailchimp.com/3.0')
})

it('pages members 1,000 at a time, oldest sign-up first', () => {
  const p = decodeURIComponent(membersPath('a1b2c3d4e5', 2000))
  expect(p).toContain('/lists/a1b2c3d4e5/members?count=1000&offset=2000')
  expect(p).toContain('sort_field=timestamp_signup')
  expect(p).toContain('members.merge_fields')
})

it('finds the name, student ID and class year fields by tag or label', () => {
  const m = fieldMap([{ tag: 'FNAME', name: 'First Name' }, { tag: 'LNAME', name: 'Last Name' }, { tag: 'MMERGE5', name: 'Student ID' }, { tag: 'CLASSYR', name: 'Class Year' }, { tag: 'PHONE', name: 'Phone' }])
  expect(m).toEqual({ first: 'FNAME', last: 'LNAME', studentId: 'MMERGE5', classYear: 'CLASSYR' })
  expect(fieldMap([{ tag: 'FNAME' }, { tag: 'LNAME' }])).toEqual({ first: 'FNAME', last: 'LNAME', studentId: null, classYear: null })
})

it('builds a record, carries unsubscribes over, and leaves out bounced and archived', () => {
  const map = { first: 'FNAME', last: 'LNAME', studentId: 'MMERGE5', classYear: 'CLASSYR' }
  const m = { id: 'abc123', email_address: 'Jordan@Example.com', status: 'subscribed', merge_fields: { FNAME: 'Jordan', LNAME: 'Reyes', MMERGE5: 'S1001', CLASSYR: 'Class of 2019' } }
  expect(rosterRecord(m, map, 'ALUM')).toEqual({ record: { external_id: 'S1001', email: 'jordan@example.com', first_name: 'Jordan', last_name: 'Reyes', affiliation: 'ALUM', class_year: '2019' } })
  expect(rosterRecord({ ...m, status: 'unsubscribed' }, map, 'ALUM')).toMatchObject({ record: { do_not_contact: 'true' } })
  expect(rosterRecord({ ...m, status: 'cleaned' }, map, 'ALUM')).toEqual({ skip: 'bounced' })
  expect(rosterRecord({ ...m, status: 'archived' }, map, 'ALUM')).toEqual({ skip: 'archived' })
  expect(rosterRecord({ ...m, merge_fields: {}, full_name: 'Jordan Reyes' }, { ...map, studentId: null }, 'ALUM')).toMatchObject({ record: { external_id: 'mailchimp:abc123', first_name: 'Jordan', last_name: 'Reyes' } })
  expect(rosterRecord({ ...m, merge_fields: {} }, map, 'ALUM')).toEqual({ skip: 'no_name' })
})
