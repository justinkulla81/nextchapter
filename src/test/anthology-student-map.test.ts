import { describe, expect, it } from 'vitest'
import { checkApiRoot, checkFilter, chooseFields, rosterRecord, selectList, type FieldMap } from '@/lib/higher-ed/anthology-student/map'

describe('checkApiRoot', () => {
  it('keeps the origin and drops a pasted /ds path', () => {
    expect(checkApiRoot('https://SampleCollege.campusnexus.cloud/ds/odata/Students')).toEqual({ root: 'https://samplecollege.campusnexus.cloud', host: 'samplecollege.campusnexus.cloud' })
    expect(checkApiRoot('https://sis.example.edu/anthology/')).toEqual({ root: 'https://sis.example.edu/anthology', host: 'sis.example.edu' })
  })
  it('refuses http, logins and non-addresses', () => {
    expect(checkApiRoot('http://samplecollege.campusnexus.cloud')).toHaveProperty('error')
    expect(checkApiRoot('https://u:p@samplecollege.campusnexus.cloud')).toHaveProperty('error')
    expect(checkApiRoot('samplecollege')).toHaveProperty('error')
  })
})

it('checkFilter takes one line under 500 characters', () => {
  expect(checkFilter("  SchoolStatus/Code eq 'GRAD' ")).toEqual({ filter: "SchoolStatus/Code eq 'GRAD'" })
  expect(checkFilter('a\nb')).toHaveProperty('error')
  expect(checkFilter('x'.repeat(501))).toHaveProperty('error')
})

const KEYS = ['@odata.etag', 'Id', 'StudentNumber', 'FirstName', 'LastName', 'EmailAddress', 'OtherEmailAddress', 'GraduationDate', 'IsDeceased', 'DeceasedDate', 'IsFerpa', 'DoNotEmail', 'Person@odata.navigationLink']

describe('chooseFields', () => {
  it('matches fields by name', () => {
    const m = chooseFields(KEYS) as FieldMap
    expect(m).toEqual({ externalId: 'StudentNumber', email: 'EmailAddress', altEmail: 'OtherEmailAddress', firstName: 'FirstName', lastName: 'LastName', gradDate: 'GraduationDate', deceased: ['IsDeceased', 'DeceasedDate'], ferpa: 'IsFerpa', doNotContact: ['DoNotEmail'] })
    expect(selectList(m)).toBe('Id,StudentNumber,EmailAddress,OtherEmailAddress,FirstName,LastName,GraduationDate,IsDeceased,DeceasedDate,IsFerpa,DoNotEmail')
  })
  it('says what is missing', () => {
    expect(chooseFields(['Id', 'FirstName', 'LastName'])).toEqual({ missing: ['EmailAddress'] })
  })
})

describe('rosterRecord', () => {
  const m = chooseFields(KEYS) as FieldMap
  const row = { Id: 51132, StudentNumber: '460900', FirstName: 'Pat', LastName: 'Lee', EmailAddress: 'Pat@Example.edu', OtherEmailAddress: null, GraduationDate: '2019-05-18T00:00:00Z', IsDeceased: false, DeceasedDate: null, IsFerpa: false, DoNotEmail: false }
  it('maps a student', () => {
    expect(rosterRecord(row, m, 'ALUM')).toEqual({ record: { external_id: '460900', email: 'pat@example.edu', first_name: 'Pat', last_name: 'Lee', affiliation: 'ALUM', class_year: '2019' } })
  })
  it('falls back to the other email and carries do not email', () => {
    expect(rosterRecord({ ...row, EmailAddress: '', OtherEmailAddress: 'pat@home.example', DoNotEmail: true }, m, 'STUDENT')).toMatchObject({ record: { email: 'pat@home.example', affiliation: 'STUDENT', do_not_contact: 'true' } })
  })
  it('leaves out deceased (flag or date), FERPA and unreachable students', () => {
    expect(rosterRecord({ ...row, IsDeceased: true }, m, 'ALUM')).toEqual({ skip: 'deceased', externalId: '460900' })
    expect(rosterRecord({ ...row, DeceasedDate: '2024-02-01T00:00:00Z' }, m, 'ALUM')).toMatchObject({ skip: 'deceased' })
    expect(rosterRecord({ ...row, IsFerpa: true }, m, 'ALUM')).toMatchObject({ skip: 'confidential' })
    expect(rosterRecord({ ...row, EmailAddress: 'x' }, m, 'ALUM')).toMatchObject({ skip: 'no_email' })
    expect(rosterRecord({ ...row, LastName: ' ' }, m, 'ALUM')).toMatchObject({ skip: 'no_name' })
  })
})
