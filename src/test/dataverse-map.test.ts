import { describe, expect, it } from 'vitest'
import { cell, checkEnvUrl, chooseColumns, isGuid, isTenant, rosterRecord, type ColumnMap } from '@/lib/higher-ed/dataverse/map'

const F = '@OData.Community.Display.V1.FormattedValue'

describe('checkEnvUrl', () => {
  it('accepts Dynamics environment addresses in any region', () => {
    expect(checkEnvUrl('https://College.crm.dynamics.com/')).toEqual({ url: 'https://college.crm.dynamics.com', host: 'college.crm.dynamics.com' })
    expect(checkEnvUrl('https://uni-raise.crm4.dynamics.com')).toMatchObject({ host: 'uni-raise.crm4.dynamics.com' })
  })
  it('refuses other hosts and plain http', () => {
    expect(checkEnvUrl('http://college.crm.dynamics.com')).toHaveProperty('error')
    expect(checkEnvUrl('https://college.crm.dynamics.com.evil.test')).toHaveProperty('error')
    expect(checkEnvUrl('https://evil.test/college.crm.dynamics.com')).toHaveProperty('error')
    expect(checkEnvUrl('not a url')).toHaveProperty('error')
  })
})

describe('ids', () => {
  it('checks GUIDs and tenants', () => {
    expect(isGuid('3fa85f64-5717-4562-b3fc-2c963f66afa6')).toBe(true)
    expect(isGuid('3fa85f64')).toBe(false)
    expect(isTenant('college.onmicrosoft.com')).toBe(true)
    expect(isTenant('college')).toBe(false)
  })
})

describe('chooseColumns', () => {
  it('finds the standard and publisher-prefixed columns', () => {
    const m = chooseColumns([{ contactid: 'a', emailaddress1: 'x@y.edu', firstname: 'A', lastname: 'B', mshied_studentid: 'S1', mshied_preferredclassyear: 2010, [`mshied_preferredclassyear${F}`]: '2010', anth_degree: 'BA', anth_major: 'History', mshied_isdeceased: false, donotemail: false, _parentcustomerid_value: 'z' }])
    expect(m).toEqual({ externalId: 'mshied_studentid', email: 'emailaddress1', firstName: 'firstname', lastName: 'lastname', classYear: 'mshied_preferredclassyear', degree: 'anth_degree', major: 'anth_major', deceased: 'mshied_isdeceased', doNotEmail: 'donotemail' })
  })
  it('falls back to contactid and says what is missing', () => {
    expect(chooseColumns([{ contactid: 'a', emailaddress1: 'x@y.edu', firstname: 'A', lastname: 'B' }])).toMatchObject({ externalId: 'contactid', classYear: null })
    expect(chooseColumns([{ contactid: 'a', fullname: 'A B' }])).toEqual({ missing: ['email (emailaddress1)', 'first name', 'last name'] })
  })
})

describe('cell and rosterRecord', () => {
  const map: ColumnMap = { externalId: 'mshied_studentid', email: 'emailaddress1', firstName: 'firstname', lastName: 'lastname', classYear: 'classyear', degree: 'degree', major: null, deceased: 'isdeceased', doNotEmail: 'donotemail' }
  const base = { contactid: 'c1', mshied_studentid: 'S1', emailaddress1: ' Pat@College.EDU ', firstname: 'Pat', lastname: 'Lee', classyear: 2011, degree: 3, [`degree${F}`]: 'Bachelor of Arts', isdeceased: false, [`isdeceased${F}`]: 'No', donotemail: false, statecode: 0 }
  it('prefers formatted values for option sets, raw values for booleans', () => {
    expect(cell(base, 'degree')).toBe('Bachelor of Arts')
    expect(cell(base, 'isdeceased')).toBe('false')
    expect(cell(base, null)).toBe('')
  })
  it('maps an alum', () => {
    expect(rosterRecord(base, map)).toEqual({ record: { external_id: 'S1', email: 'pat@college.edu', first_name: 'Pat', last_name: 'Lee', affiliation: 'ALUM', class_year: '2011', degree: 'Bachelor of Arts' } })
  })
  it('carries do not email over', () => {
    expect(rosterRecord({ ...base, donotemail: true }, map)).toMatchObject({ record: { do_not_contact: 'true' } })
  })
  it('leaves out deceased, inactive, no email and no name', () => {
    expect(rosterRecord({ ...base, isdeceased: true }, map)).toEqual({ skip: 'deceased', externalId: 'S1' })
    expect(rosterRecord({ ...base, statecode: 1 }, map)).toEqual({ skip: 'inactive', externalId: 'S1' })
    expect(rosterRecord({ ...base, emailaddress1: null }, map)).toMatchObject({ skip: 'no_email' })
    expect(rosterRecord({ ...base, lastname: '' }, map)).toMatchObject({ skip: 'no_name' })
  })
  it('uses contactid when the student id is blank', () => {
    expect(rosterRecord({ ...base, mshied_studentid: null }, map)).toMatchObject({ record: { external_id: 'c1' } })
  })
})
