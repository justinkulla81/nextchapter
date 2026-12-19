import { describe, expect, it } from 'vitest'
import { checkSlateUrl, isoDay, missingColumns, pushRow, queryRows, rowHash, sameAsHeld, ROSTER_REQUIRED } from '@/lib/higher-ed/slate/map'
import { parseGiftRecords } from '@/lib/higher-ed/crm-csv'

describe('checkSlateUrl', () => {
  it('accepts a query web service address and forces JSON', () => {
    const r = checkSlateUrl('https://apply.example.edu/manage/query/run?id=abc&cmd=service&output=xml&h=tok', 'query')
    expect(r).toMatchObject({ host: 'apply.example.edu' })
    expect('url' in r && new URL(r.url).searchParams.get('output')).toBe('json')
  })
  it('accepts the older process path', () => {
    expect(checkSlateUrl('https://x.technolutions.net/manage/query/process?id=abc&h=t', 'query')).toHaveProperty('url')
  })
  it('refuses http, logins in the address, other paths and missing ids', () => {
    expect(checkSlateUrl('http://apply.example.edu/manage/query/run?id=a', 'query')).toHaveProperty('error')
    expect(checkSlateUrl('https://u:p@apply.example.edu/manage/query/run?id=a', 'query')).toHaveProperty('error')
    expect(checkSlateUrl('https://apply.example.edu/manage/lookup/x?id=a', 'query')).toHaveProperty('error')
    expect(checkSlateUrl('https://apply.example.edu/manage/query/run', 'query')).toHaveProperty('error')
    expect(checkSlateUrl('not a url', 'query')).toHaveProperty('error')
  })
  it('checks upload addresses', () => {
    const ok = checkSlateUrl('https://apply.example.edu/manage/service/import?format=guid', 'import')
    expect('url' in ok && new URL(ok.url).searchParams.get('cmd')).toBe('load')
    expect(checkSlateUrl('https://apply.example.edu/manage/service/import?cmd=load', 'import')).toHaveProperty('error')
    expect(checkSlateUrl('https://apply.example.edu/manage/query/run?id=a', 'import')).toHaveProperty('error')
  })
})

describe('queryRows', () => {
  it('reads row lists, a single row and none, and normalizes keys', () => {
    expect(queryRows({ row: [{ 'First Name': 'Pat' }] })).toEqual([{ first_name: 'Pat' }])
    expect(queryRows({ row: { email: 'a@b.co' } })).toEqual([{ email: 'a@b.co' }])
    expect(queryRows({})).toEqual([])
    expect(queryRows('x')).toBeNull()
    expect(queryRows({ row: ['x'] })).toBeNull()
  })
})

describe('columns and dates', () => {
  it('names missing roster columns', () => {
    expect(missingColumns([{ external_id: '1', email: 'a@b.co' }], ROSTER_REQUIRED)).toEqual(['first_name', 'last_name', 'affiliation'])
    expect(missingColumns([], ROSTER_REQUIRED)).toEqual([])
  })
  it('turns Slate dates into gift dates', () => {
    expect(isoDay('3/7/2026')).toBe('2026-03-07')
    expect(isoDay('2026-03-07T00:00:00')).toBe('2026-03-07')
    const g = parseGiftRecords([{ external_id: '1', gift_date: isoDay('12/1/2026'), amount: '$1,250.00', fund: 'Annual' }])
    expect(g.rows[0]).toMatchObject({ externalId: '1', amountCents: 125000, fund: 'Annual' })
    expect(parseGiftRecords([{ external_id: '1', gift_date: 'soon', amount: '5' }]).errors).toHaveLength(1)
  })
})

describe('push rows', () => {
  const base = { external_id: 'g-1', email: 'pat@example.edu', employer: 'Acme', title: 'Analyst', start_date: new Date('2026-05-01T00:00:00Z'), do_not_solicit: false }
  it('sends text values, and nothing for an alum who shared nothing', () => {
    expect(pushRow(base, new Date('2026-12-19T00:00:00Z'))).toEqual({ external_id: 'g-1', email: 'pat@example.edu', employer: 'Acme', title: 'Analyst', start_date: '2026-05-01', do_not_solicit: 'N', updated: '2026-12-19' })
    expect(pushRow({ ...base, employer: null, title: null })).toBeNull()
    expect(pushRow({ ...base, employer: null, title: null, do_not_solicit: true })).toMatchObject({ do_not_solicit: 'Y' })
    expect(pushRow({ ...base, external_id: null })).toBeNull()
  })
  it('hashes only what is sent, not the email', () => {
    expect(rowHash(base)).toBe(rowHash({ ...base, email: 'other@example.edu' }))
    expect(rowHash(base)).not.toBe(rowHash({ ...base, title: 'Manager' }))
  })
})

describe('sameAsHeld', () => {
  const held = { externalId: '1', email: 'pat@example.edu', firstName: 'Pat', lastName: 'Lee', affiliation: 'ALUM', classYear: 2010, degree: 'BA', major: null, school: 'Arts', department: null, lastKnownEmployer: 'Acme', lastKnownTitle: null, doNotContact: false }
  const row = { externalId: '1', email: 'pat@example.edu', firstName: 'Pat', lastName: 'Lee', affiliation: 'ALUM', classYear: 2010, degree: 'BA', major: null, doNotContact: false }
  it('skips a row that changes nothing, including columns the query lacks', () => {
    expect(sameAsHeld(row, held)).toBe(true)
    expect(sameAsHeld({ ...row, school: 'Arts' }, held)).toBe(true)
  })
  it('imports a row that differs or is new', () => {
    expect(sameAsHeld({ ...row, classYear: 2011 }, held)).toBe(false)
    expect(sameAsHeld({ ...row, school: 'Law' }, held)).toBe(false)
    expect(sameAsHeld({ ...row, doNotContact: true }, held)).toBe(false)
    expect(sameAsHeld(row, undefined)).toBe(false)
  })
})
