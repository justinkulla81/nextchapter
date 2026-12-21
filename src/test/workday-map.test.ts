import { describe, expect, it } from 'vitest'
import { affiliationOf, checkWorkdayUrl, flat, missingColumns, reportRows, rosterRecord } from '@/lib/higher-ed/workday/map'
import { parseRosterRecords } from '@/lib/higher-ed/crm-csv'

describe('checkWorkdayUrl', () => {
  it('accepts a report address, forces JSON and reads the tenant', () => {
    const r = checkWorkdayUrl('https://wd5-services1.myworkday.com/ccx/service/customreport2/example_u/ISU_NC/NextChapter_Roster?format=csv')
    expect(r).toMatchObject({ host: 'wd5-services1.myworkday.com', tenant: 'example_u' })
    expect('url' in r && new URL(r.url).searchParams.get('format')).toBe('json')
    expect(checkWorkdayUrl('https://wd2-impl-services1.workday.com/ccx/service/customreport2/t/o/r')).toHaveProperty('url')
  })
  it('refuses other hosts, paths, http and logins in the address', () => {
    expect(checkWorkdayUrl('https://evil.example.com/ccx/service/customreport2/t/o/r')).toHaveProperty('error')
    expect(checkWorkdayUrl('https://myworkday.com.evil.io/ccx/service/customreport2/t/o/r')).toHaveProperty('error')
    expect(checkWorkdayUrl('https://wd5.myworkday.com/ccx/service/Human_Resources/v40')).toHaveProperty('error')
    expect(checkWorkdayUrl('http://wd5.myworkday.com/ccx/service/customreport2/t/o/r')).toHaveProperty('error')
    expect(checkWorkdayUrl('https://u:p@wd5.myworkday.com/ccx/service/customreport2/t/o/r')).toHaveProperty('error')
  })
})

describe('reading the report', () => {
  it('flattens references and multi-instance values', () => {
    expect(flat({ descriptor: 'History' })).toBe('History')
    expect(flat([{ descriptor: 'a@x.edu' }, 'b@y.com'])).toBe('a@x.edu; b@y.com')
    expect(flat(2012)).toBe('2012')
  })
  it('reads Report_Entry as a list, a single row or none', () => {
    expect(reportRows({ Report_Entry: [{ 'First Name': 'Pat' }] })).toEqual([{ first_name: 'Pat' }])
    expect(reportRows({ Report_Entry: { email: 'a@b.co' } })).toEqual([{ email: 'a@b.co' }])
    expect(reportRows({})).toEqual([])
    expect(reportRows([1])).toBeNull()
  })
  it('names missing columns', () => {
    expect(missingColumns([{ external_id: '1', email: 'a@b.co' }])).toEqual(['first_name', 'last_name'])
  })
})

describe('rosterRecord', () => {
  const row = { external_id: 'S100', email: 'pat@school.edu; pat@example.com', first_name: 'Pat', last_name: 'Lee', class_year: '2012-05-20', degree: 'BA; MBA', major: 'History' }
  it('makes a roster record the import accepts', () => {
    const r = rosterRecord(row)
    expect(r).toEqual({ record: { external_id: 'S100', email: 'pat@school.edu', first_name: 'Pat', last_name: 'Lee', affiliation: 'ALUM', class_year: '2012', degree: 'BA', major: 'History' } })
    expect(parseRosterRecords([(r as { record: Record<string, unknown> }).record]).rows[0]).toMatchObject({ externalId: 'S100', classYear: 2012, affiliation: 'ALUM' })
  })
  it('leaves out the deceased, confidential and people without email', () => {
    expect(rosterRecord({ ...row, deceased: '1' })).toEqual({ skip: 'deceased', externalId: 'S100' })
    expect(rosterRecord({ ...row, confidential: 'Yes' })).toEqual({ skip: 'confidential', externalId: 'S100' })
    expect(rosterRecord({ ...row, email: '' })).toEqual({ skip: 'no_email', externalId: 'S100' })
  })
  it('maps Workday affiliation words', () => {
    expect(affiliationOf('Alumni')).toBe('ALUM')
    expect(affiliationOf('Graduated')).toBe('ALUM')
    expect(affiliationOf('Student')).toBe('STUDENT')
    expect(affiliationOf('')).toBe('ALUM')
    expect(affiliationOf('Applicant')).toBeNull()
    expect(rosterRecord({ ...row, affiliation: 'Applicant' })).toEqual({ skip: 'not_on_roster', externalId: 'S100' })
  })
})
