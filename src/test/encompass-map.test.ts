import { describe, expect, it } from 'vitest'
import { centralTime, chooseColumns, columnList, envelope, readColumns, readMembers, rosterRecord } from '@/lib/higher-ed/encompass/map'
import { parseRosterRecords } from '@/lib/higher-ed/crm-csv'

const soap = (inner: string) => `<?xml version="1.0"?><soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body><GetMembersChangedDuringResponse xmlns="http://imodules.com/WebServices/GeneralQuery/"><GetMembersChangedDuringResult>${inner}</GetMembersChangedDuringResult></GetMembersChangedDuringResponse></soap:Body></soap:Envelope>`
const members = `<ArrayOfMemberInformation><MemberInformation Constituent_Id="92053" Last_Updated="2010-05-19T13:35:40"><Column Name="First_Name" Value="Jeffrey"/><Column Name="Last_Name" Value="Rohr"/><Column Name="Email" Value="jrohr@example.com"/><Column Name="Class_Year" Value="1998"/></MemberInformation><MemberInformation Constituent_Id="92054"><Column Name="First_Name" Value="Ann"/><Column Name="Last_Name" Value="Ko"/><Column Name="Email" Value=""/></MemberInformation></ArrayOfMemberInformation>`

describe('SOAP', () => {
  it('builds an envelope with escaped values', () => {
    const e = envelope('GetAllColumns', { login: 'g', password: 'a<b&c' })
    expect(e).toContain('<GetAllColumns xmlns="http://imodules.com/WebServices/GeneralQuery/"><login>g</login><password>a&lt;b&amp;c</password></GetAllColumns>')
  })
  it('gives dates in Central time as UTC-5', () => {
    expect(centralTime(new Date('2026-12-19T09:00:00Z'))).toBe('2026-12-19T04:00:00')
  })
})

describe('reading answers', () => {
  it('reads members, as XML or as an escaped string result', () => {
    const r = readMembers(soap(members))
    expect(r.ok && r.value).toEqual([
      { constituentId: '92053', lastUpdated: '2010-05-19T13:35:40', columns: { first_name: 'Jeffrey', last_name: 'Rohr', email: 'jrohr@example.com', class_year: '1998' } },
      { constituentId: '92054', lastUpdated: null, columns: { first_name: 'Ann', last_name: 'Ko', email: '' } },
    ])
    const escaped = readMembers(soap(members.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')))
    expect(escaped.ok && escaped.value.length).toBe(2)
  })
  it('reads errors and faults', () => {
    expect(readMembers(soap('<Error Code="1" Description="Invalid login"/>'))).toEqual({ ok: false, code: '1', message: 'Invalid login' })
    expect(readMembers('<soap:Envelope xmlns:soap="x"><soap:Body><soap:Fault><faultstring>Server was unable</faultstring></soap:Fault></soap:Body></soap:Envelope>')).toMatchObject({ ok: false, message: 'Server was unable' })
  })
  it('reads the column list', () => {
    const r = readColumns(soap('<ArrayOfAllColumnResults><AllColumnResults Column="first_name" Column_Info="nvarchar,75" Instance="false"/><AllColumnResults Column="PREF_EMAIL"/></ArrayOfAllColumnResults>'))
    expect(r.ok && r.value).toEqual(['first_name', 'PREF_EMAIL'])
  })
})

describe('columns and records', () => {
  it('chooses the site columns', () => {
    const m = chooseColumns(['Constituent_Id', 'First_Name', 'Last_Name', 'PREF_EMAIL', 'Email_Address', 'CLASS', 'Is_Deceased', 'Degree_1'])
    expect(m).toEqual({ email: 'pref_email', firstName: 'first_name', lastName: 'last_name', classYear: 'class', deceased: 'is_deceased', degree: 'degree_1', major: null })
    expect(columnList(m as never)).toEqual(['pref_email', 'first_name', 'last_name', 'class', 'is_deceased', 'degree_1'])
    expect(chooseColumns(['First_Name'])).toEqual({ missing: ['email', 'last name'] })
  })
  const map = { email: 'email', firstName: 'first_name', lastName: 'last_name', classYear: 'class_year', deceased: 'deceased', degree: null, major: null }
  it('makes alumni records the import accepts, and leaves out the deceased and people without email', () => {
    const r = rosterRecord({ constituentId: '92053', lastUpdated: null, columns: { first_name: 'Jeffrey', last_name: 'Rohr', email: 'jrohr@example.com', class_year: '1998' } }, map)
    expect(r).toEqual({ record: { external_id: '92053', email: 'jrohr@example.com', first_name: 'Jeffrey', last_name: 'Rohr', affiliation: 'ALUM', class_year: '1998' } })
    expect(parseRosterRecords([(r as { record: Record<string, unknown> }).record]).rows[0]).toMatchObject({ classYear: 1998, degree: undefined })
    expect(rosterRecord({ constituentId: '1', lastUpdated: null, columns: { first_name: 'A', last_name: 'B', email: 'a@b.co', deceased: 'True' } }, map)).toEqual({ skip: 'deceased' })
    expect(rosterRecord({ constituentId: '1', lastUpdated: null, columns: { first_name: 'A', last_name: 'B', email: '' } }, map)).toEqual({ skip: 'no_email' })
  })
})
