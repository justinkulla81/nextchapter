import { describe, expect, it } from 'vitest'
import { checkListId, chooseFields, isHubSpotKey, propertyList, rosterRecord } from '@/lib/higher-ed/hubspot/map'

it('checkListId takes an ID or a list address', () => {
  expect(checkListId('611')).toEqual({ listId: '611' })
  expect(checkListId('https://app.hubspot.com/contacts/1234567/objectLists/611/filters')).toEqual({ listId: '611' })
  expect(checkListId('https://app.hubspot.com/contacts/1234567/lists/42')).toEqual({ listId: '42' })
  expect(checkListId('alumni')).toHaveProperty('error')
})

it('isHubSpotKey wants a pat- key', () => {
  // Built at runtime so secret scanning doesn't mistake the made-up key for a real one.
  expect(isHubSpotKey(['pat', 'na1', 'x'.repeat(8), 'y'.repeat(4), 'z'.repeat(12)].join('-'))).toBe(true)
  expect(isHubSpotKey('Bearer x')).toBe(false)
})

describe('chooseFields and rosterRecord', () => {
  const names = ['email', 'firstname', 'lastname', 'hs_email_optout', 'student_id', 'class_year', 'degree', 'major', 'deceased', 'lifecyclestage']
  const m = chooseFields(names)
  it('finds the account’s own properties', () => {
    expect(m).toEqual({ externalId: 'student_id', classYear: 'class_year', degree: 'degree', major: 'major', deceased: 'deceased', doNotContact: ['hs_email_optout'] })
    expect(propertyList(m)).toEqual(['email', 'firstname', 'lastname', 'student_id', 'class_year', 'degree', 'major', 'deceased', 'hs_email_optout'])
    expect(chooseFields([])).toEqual({ externalId: null, classYear: null, degree: null, major: null, deceased: null, doNotContact: [] })
  })
  const c = { id: '101', properties: { email: 'Pat@Example.edu', firstname: 'Pat', lastname: 'Lee', student_id: 'S100', class_year: '2019', degree: 'BA', major: 'History', deceased: 'false', hs_email_optout: 'false' } }
  it('maps a contact', () => {
    expect(rosterRecord(c, m, 'ALUM')).toEqual({ record: { external_id: 'S100', email: 'pat@example.edu', first_name: 'Pat', last_name: 'Lee', affiliation: 'ALUM', class_year: '2019', degree: 'BA', major: 'History' } })
  })
  it('falls back to the HubSpot ID and carries an opt-out', () => {
    expect(rosterRecord({ ...c, properties: { ...c.properties, student_id: '', hs_email_optout: 'true' } }, m, 'STUDENT')).toMatchObject({ record: { external_id: 'hubspot:101', affiliation: 'STUDENT', do_not_contact: 'true' } })
  })
  it('leaves out deceased and unreachable contacts', () => {
    expect(rosterRecord({ ...c, properties: { ...c.properties, deceased: 'true' } }, m, 'ALUM')).toEqual({ skip: 'deceased', externalId: 'S100' })
    expect(rosterRecord({ ...c, properties: { ...c.properties, email: '' } }, m, 'ALUM')).toMatchObject({ skip: 'no_email' })
    expect(rosterRecord({ ...c, properties: { ...c.properties, lastname: '' } }, m, 'ALUM')).toMatchObject({ skip: 'no_name' })
  })
})
