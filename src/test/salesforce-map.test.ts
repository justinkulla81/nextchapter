import { describe, expect, it } from 'vitest'
import { checkMyDomain, chooseFields, isSalesforceId, rosterRecord, viewQuery, type FieldMap } from '@/lib/higher-ed/salesforce/map'

describe('checkMyDomain', () => {
  it('accepts My Domain hosts, production and sandbox', () => {
    expect(checkMyDomain('https://Riverside.my.salesforce.com/lightning/page/home')).toEqual({ host: 'riverside.my.salesforce.com' })
    expect(checkMyDomain('riverside--uat.sandbox.my.salesforce.com')).toEqual({ host: 'riverside--uat.sandbox.my.salesforce.com' })
  })
  it('refuses other hosts', () => {
    expect(checkMyDomain('riverside.my.salesforce.com.evil.test')).toHaveProperty('error')
    expect(checkMyDomain('login.salesforce.com')).toHaveProperty('error')
    expect(checkMyDomain('evil.test/riverside.my.salesforce.com')).toHaveProperty('error')
  })
})

it('isSalesforceId takes 15 and 18 character ids', () => {
  expect(isSalesforceId('00B5e00000AbCdE')).toBe(true)
  expect(isSalesforceId('00B5e00000AbCdEFGH')).toBe(true)
  expect(isSalesforceId("00B' OR 1=1")).toBe(false)
})

const EDA = ['Id', 'Email', 'FirstName', 'LastName', 'HasOptedOutOfEmail', 'hed__AlternateEmail__c', 'hed__Deceased__c', 'hed__FERPA__c', 'hed__Do_Not_Contact__c', 'Student_ID__c', 'Class_Year__c', 'Degree__c', 'Major__c']

describe('chooseFields', () => {
  it('finds EDA and custom fields', () => {
    expect(chooseFields(EDA)).toEqual({
      externalId: 'Student_ID__c',
      email: 'Email',
      altEmail: 'hed__AlternateEmail__c',
      firstName: 'FirstName',
      lastName: 'LastName',
      classYear: 'Class_Year__c',
      degree: 'Degree__c',
      major: 'Major__c',
      deceased: 'hed__Deceased__c',
      ferpa: 'hed__FERPA__c',
      doNotContact: ['HasOptedOutOfEmail', 'hed__Do_Not_Contact__c'],
    })
  })
  it('falls back to the Salesforce Id and the standard fields', () => {
    const m = chooseFields(['Id', 'Email', 'FirstName', 'LastName']) as FieldMap
    expect(m.externalId).toBe('Id')
    expect(m.classYear).toBeNull()
    expect(m.doNotContact).toEqual([])
  })
  it('says which required field the user cannot read', () => {
    expect(chooseFields(['Id', 'FirstName', 'LastName'])).toEqual({ missing: ['Email'] })
  })
})

describe('viewQuery', () => {
  const m = chooseFields(['Id', 'Email', 'FirstName', 'LastName', 'Class_Year__c']) as FieldMap
  it('keeps the view filter and swaps in our columns', () => {
    expect(viewQuery("SELECT Name, Account.Name, Id FROM Contact WHERE Alumni__c = true ORDER BY Name ASC NULLS FIRST, Id ASC NULLS FIRST", m)).toBe(
      'SELECT Id, Email, FirstName, LastName, Class_Year__c FROM Contact WHERE Alumni__c = true ORDER BY Id',
    )
    expect(viewQuery('SELECT Id FROM Contact USING SCOPE mine ORDER BY Name LIMIT 50', m)).toBe('SELECT Id, Email, FirstName, LastName, Class_Year__c FROM Contact USING SCOPE mine ORDER BY Id')
    expect(viewQuery('SELECT Id FROM Contact', m)).toBe('SELECT Id, Email, FirstName, LastName, Class_Year__c FROM Contact ORDER BY Id')
  })
  it('refuses anything that is not a Contact query', () => {
    expect(viewQuery('SELECT Id FROM Account', m)).toBeNull()
    expect(viewQuery('SELECT Id FROM ContactPointEmail', m)).toBeNull()
  })
})

describe('rosterRecord', () => {
  const m = chooseFields(EDA) as FieldMap
  const row = { Id: '0035e00000AbCdEAAA', Student_ID__c: 'S100', Email: 'Pat@Example.edu', FirstName: 'Pat', LastName: 'Lee', Class_Year__c: 'Class of 2019', Degree__c: 'BA', Major__c: 'History', hed__Deceased__c: false, hed__FERPA__c: false, HasOptedOutOfEmail: false, hed__Do_Not_Contact__c: false }
  it('maps a contact', () => {
    expect(rosterRecord(row, m, 'ALUM')).toEqual({ record: { external_id: 'S100', email: 'pat@example.edu', first_name: 'Pat', last_name: 'Lee', affiliation: 'ALUM', class_year: '2019', degree: 'BA', major: 'History' } })
  })
  it('uses the alternate email and carries opt-outs', () => {
    const r = rosterRecord({ ...row, Email: '', hed__AlternateEmail__c: 'pat@home.example', HasOptedOutOfEmail: true }, m, 'STUDENT')
    expect(r).toMatchObject({ record: { email: 'pat@home.example', affiliation: 'STUDENT', do_not_contact: 'true' } })
  })
  it('leaves out deceased, FERPA-confidential and unreachable contacts', () => {
    expect(rosterRecord({ ...row, hed__Deceased__c: true }, m, 'ALUM')).toEqual({ skip: 'deceased', externalId: 'S100' })
    expect(rosterRecord({ ...row, hed__FERPA__c: true }, m, 'ALUM')).toEqual({ skip: 'confidential', externalId: 'S100' })
    expect(rosterRecord({ ...row, Email: 'nope' }, m, 'ALUM')).toMatchObject({ skip: 'no_email' })
    expect(rosterRecord({ ...row, FirstName: '' }, m, 'ALUM')).toMatchObject({ skip: 'no_name' })
  })
})
