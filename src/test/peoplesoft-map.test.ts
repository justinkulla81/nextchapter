import { describe, expect, it } from 'vitest'
import { checkQueryUrl, chooseFields, queryRows, rosterRecord, type FieldMap } from '@/lib/higher-ed/peoplesoft/map'

describe('checkQueryUrl', () => {
  it('rebuilds a pasted address as a JSON, non-file run and keeps prompts', () => {
    const r = checkQueryUrl('https://cs.example.edu:8443/PSIGW/RESTListeningConnector/PSFT_CS/ExecuteQuery.v1/PUBLIC/NC_ALUMNI/XMLP/NOFILE?isconnectedquery=N&maxrows=1000&prompt_uniquepromptname=ACAD_CAREER&prompt_fieldvalue=UGRD')
    expect(r).toEqual({
      url: 'https://cs.example.edu:8443/PSIGW/RESTListeningConnector/PSFT_CS/ExecuteQuery.v1/public/NC_ALUMNI/JSON/NONFILE?prompt_uniquepromptname=ACAD_CAREER&prompt_fieldvalue=UGRD&isconnectedquery=N&json_resp=true',
      host: 'cs.example.edu',
      queryName: 'NC_ALUMNI',
    })
  })
  it('refuses http, logins, private queries and other paths', () => {
    expect(checkQueryUrl('http://cs.example.edu/PSIGW/RESTListeningConnector/N/ExecuteQuery.v1/public/Q/JSON/NONFILE')).toHaveProperty('error')
    expect(checkQueryUrl('https://u:p@cs.example.edu/PSIGW/RESTListeningConnector/N/ExecuteQuery.v1/public/Q')).toHaveProperty('error')
    expect(checkQueryUrl('https://cs.example.edu/PSIGW/RESTListeningConnector/N/ExecuteQuery.v1/private/Q')).toHaveProperty('error')
    expect(checkQueryUrl('https://cs.example.edu/psp/CSPRD/EMPLOYEE/SA/c/QUERY')).toHaveProperty('error')
  })
})

describe('queryRows', () => {
  it('reads the documented JSON answer', () => {
    expect(queryRows({ status: 'success', data: { query: { numrows: 1, queryname: 'Q', rows: [{ 'attr:rownumber': 1, EMPLID: '1' }] } } })).toEqual({ numrows: 1, rows: [{ 'attr:rownumber': 1, EMPLID: '1' }] })
  })
  it('reports a failed run', () => {
    expect(queryRows({ status: 'fail', data: 'For JSON response and NONFILE output format, only JSON output result type is supported.' })).toHaveProperty('error')
  })
})

describe('chooseFields and rosterRecord', () => {
  const keys = ['attr:rownumber', 'EMPLID', 'EMAIL_ADDR', 'FIRST_NAME', 'LAST_NAME', 'DEGR_CONFER_DT', 'DEGREE_DESCR', 'ACAD_PLAN_DESCR', 'DT_OF_DEATH', 'FERPA']
  const m = chooseFields(keys) as FieldMap
  const row = { EMPLID: '0012345', EMAIL_ADDR: 'Pat@Example.edu', FIRST_NAME: 'Pat', LAST_NAME: 'Lee', DEGR_CONFER_DT: '2019-05-18', DEGREE_DESCR: 'Bachelor of Arts', ACAD_PLAN_DESCR: 'History', DT_OF_DEATH: '', FERPA: 'N' }
  it('matches Campus Solutions field names', () => {
    expect(m).toEqual({ externalId: 'EMPLID', email: 'EMAIL_ADDR', firstName: 'FIRST_NAME', lastName: 'LAST_NAME', name: null, classYear: 'DEGR_CONFER_DT', degree: 'DEGREE_DESCR', major: 'ACAD_PLAN_DESCR', deceased: 'DT_OF_DEATH', ferpa: 'FERPA' })
    expect(chooseFields(['EMPLID', 'FIRST_NAME', 'LAST_NAME'])).toEqual({ missing: ['EMAIL_ADDR'] })
  })
  it('maps a row', () => {
    expect(rosterRecord(row, m, 'ALUM')).toEqual({ record: { external_id: '0012345', email: 'pat@example.edu', first_name: 'Pat', last_name: 'Lee', affiliation: 'ALUM', class_year: '2019', degree: 'Bachelor of Arts', major: 'History' } })
  })
  it('splits PeopleSoft NAME when there are no name parts', () => {
    const n = chooseFields(['EMPLID', 'EMAIL_ADDR', 'NAME']) as FieldMap
    expect(rosterRecord({ EMPLID: '7', EMAIL_ADDR: 'a@b.edu', NAME: 'Lee,Pat' }, n, 'STUDENT')).toMatchObject({ record: { first_name: 'Pat', last_name: 'Lee', affiliation: 'STUDENT' } })
  })
  it('leaves out deceased, FERPA-restricted and unreachable people', () => {
    expect(rosterRecord({ ...row, DT_OF_DEATH: '2024-02-01' }, m, 'ALUM')).toEqual({ skip: 'deceased', externalId: '0012345' })
    expect(rosterRecord({ ...row, FERPA: 'Y' }, m, 'ALUM')).toMatchObject({ skip: 'confidential' })
    expect(rosterRecord({ ...row, EMAIL_ADDR: '' }, m, 'ALUM')).toMatchObject({ skip: 'no_email' })
  })
})
