import { describe, expect, it } from 'vitest'
import { bestEmail, collegeId, degreeFacts, latestByPerson, personRecord, type EthosPerson } from '@/lib/higher-ed/ellucian/map'
import { readCursor } from '@/lib/higher-ed/ellucian/settings'
import { parseRosterRecords } from '@/lib/higher-ed/crm-csv'

const pat: EthosPerson = {
  id: 'guid-1',
  names: [
    { type: { category: 'legal' }, firstName: 'Patricia', lastName: 'Lee' },
    { type: { category: 'personal' }, preference: 'preferred', firstName: 'Pat', lastName: 'Lee' },
  ],
  emails: [
    { address: 'plee@school.edu', type: { emailType: 'school' } },
    { address: 'Pat.Lee@Example.com', type: { emailType: 'personal' } },
  ],
  roles: [{ role: 'alumni' }],
  credentials: [
    { type: 'ssn', value: '000-00-0000' },
    { type: 'colleaguePersonId', value: '0012345' },
    { type: 'bannerId', value: 'A00012345' },
  ],
}

describe('person fields', () => {
  it('uses the college ID for the system, never the SSN, and the GUID without one', () => {
    expect(collegeId(pat, 'COLLEAGUE')).toBe('0012345')
    expect(collegeId(pat, 'BANNER')).toBe('A00012345')
    expect(collegeId({ id: 'g' , credentials: [{ type: 'ssn', value: '1' }] }, 'BANNER')).toBe('g')
  })
  it('prefers the primary email, then personal', () => {
    expect(bestEmail(pat)).toBe('pat.lee@example.com')
    expect(bestEmail({ ...pat, emails: [{ address: 'a@b.co' }, { address: 'p@b.co', preference: 'primary' }] })).toBe('p@b.co')
    expect(bestEmail({ ...pat, emails: [{ address: 'nope' }] })).toBeNull()
  })
})

describe('personRecord', () => {
  it('makes a roster record with the preferred name', () => {
    const r = personRecord(pat, { system: 'COLLEAGUE', includeStudents: false })
    expect(r).toEqual({ guid: 'guid-1', record: { external_id: '0012345', email: 'pat.lee@example.com', first_name: 'Pat', last_name: 'Lee', affiliation: 'ALUM' } })
    expect(parseRosterRecords([(r as { record: Record<string, unknown> }).record]).rows[0]).toMatchObject({ externalId: '0012345', classYear: undefined, degree: undefined })
  })
  it('leaves out the deceased, confidential, and people without email or name', () => {
    expect(personRecord({ ...pat, dateDeceased: '2025-01-01' }, { system: 'COLLEAGUE', includeStudents: false })).toEqual({ skip: 'deceased' })
    expect(personRecord({ ...pat, privacyStatus: { privacyCategory: 'restricted' } }, { system: 'COLLEAGUE', includeStudents: false })).toEqual({ skip: 'confidential' })
    expect(personRecord({ ...pat, emails: [] }, { system: 'COLLEAGUE', includeStudents: false })).toEqual({ skip: 'no_email' })
    expect(personRecord({ ...pat, names: [] }, { system: 'COLLEAGUE', includeStudents: false })).toEqual({ skip: 'no_name' })
  })
  it('reads roles on Colleague', () => {
    const student = { ...pat, roles: [{ role: 'student' }] }
    expect(personRecord(student, { system: 'COLLEAGUE', includeStudents: false })).toEqual({ skip: 'not_on_roster' })
    expect(personRecord(student, { system: 'COLLEAGUE', includeStudents: true })).toMatchObject({ record: { affiliation: 'STUDENT' } })
    expect(personRecord({ ...pat, roles: [{ role: 'alumni', endOn: '2020-01-01' }] }, { system: 'COLLEAGUE', includeStudents: false })).toEqual({ skip: 'not_on_roster' })
  })
  it('on Banner (no roles) takes the filter as alumni, or as students who keep ALUM once a degree made them one', () => {
    const b = { ...pat, roles: [] }
    expect(personRecord(b, { system: 'BANNER', includeStudents: false })).toMatchObject({ record: { affiliation: 'ALUM', external_id: 'A00012345' } })
    expect(personRecord(b, { system: 'BANNER', includeStudents: true })).toMatchObject({ record: { affiliation: 'STUDENT' } })
    expect(personRecord(b, { system: 'BANNER', includeStudents: true, heldAffiliation: 'ALUM' })).toMatchObject({ record: { affiliation: 'ALUM' } })
  })
})

describe('degrees', () => {
  const creds = new Map([['c-ba', { id: 'c-ba', abbreviation: 'BA', title: 'Bachelor of Arts' }], ['c-mba', { id: 'c-mba', title: 'Master of Business Administration' }]])
  const disc = new Map([['d-min', { id: 'd-min', title: 'French', type: 'minor' }], ['d-maj', { id: 'd-maj', title: 'History', type: 'major' }]])
  it('reads class year, degree and major', () => {
    expect(degreeFacts({ id: 'x', student: { id: 'guid-1' }, credentials: [{ credential: { id: 'c-ba' }, earnedOn: '2012-05-20' }], disciplines: [{ discipline: { id: 'd-min' } }, { discipline: { id: 'd-maj' } }], graduatedOn: '2012-05-20' }, creds, disc)).toEqual({ guid: 'guid-1', classYear: 2012, degree: 'BA', major: 'History', at: '2012-05-20' })
    expect(degreeFacts({ id: 'x', student: { id: 'g' }, graduationYear: '2019' }, creds, disc)).toMatchObject({ classYear: 2019, degree: null })
    expect(degreeFacts({ id: 'x', student: { id: 'g' } }, creds, disc)).toBeNull()
    expect(degreeFacts({ id: 'x', credentials: [{ credential: { id: 'c-ba' } }] }, creds, disc)).toBeNull()
  })
  it('keeps the latest degree per person', () => {
    const ba = degreeFacts({ id: '1', student: { id: 'g' }, credentials: [{ credential: { id: 'c-ba' } }], graduatedOn: '2012-05-20' }, creds, disc)!
    const mba = degreeFacts({ id: '2', student: { id: 'g' }, credentials: [{ credential: { id: 'c-mba' } }], graduatedOn: '2018-05-20' }, creds, disc)!
    expect(latestByPerson([mba, ba]).get('g')?.degree).toBe('Master of Business Administration')
  })
  it('reads a saved cursor safely', () => {
    expect(readCursor({ phase: 'credentials', offset: 1500 })).toEqual({ phase: 'credentials', offset: 1500 })
    expect(readCursor({ phase: 'x', offset: -3 })).toEqual({ phase: 'persons', offset: 0 })
  })
})

describe('contributions (Colleague Advancement gifts)', async () => {
  const { contributionGift } = await import('@/lib/higher-ed/ellucian/map')
  const { readSettings } = await import('@/lib/higher-ed/ellucian/settings')
  const gift = { id: 'c1', type: 'gift', donor: { person: { id: 'p1' } }, amount: { value: 250, currency: 'USD' }, contributedOn: '2026-11-03T00:00:00Z', designations: [{ designation: { id: 'd1', title: 'Annual Fund' } }], campaign: { id: 'k1', title: 'Giving Day' } }
  it('reads a gift', () => {
    expect(contributionGift(gift)).toEqual({ gift: { contributionId: 'c1', personGuid: 'p1', giftDate: '2026-11-03', amountCents: 25000, fund: 'Annual Fund', appeal: 'Giving Day' } })
  })
  it('takes the donor, amount and date from other fields', () => {
    expect(contributionGift({ id: 'c2', constituent: { id: 'p2' }, amount: '1,000.50', receivedOn: '2025-06-30' })).toMatchObject({ gift: { personGuid: 'p2', amountCents: 100050, giftDate: '2025-06-30', fund: null } })
  })
  it('leaves out pledges, organizations and incomplete rows', () => {
    expect(contributionGift({ ...gift, type: { category: 'pledge' } })).toEqual({ skip: 'pledge' })
    expect(contributionGift({ ...gift, donor: { organization: { id: 'o1' } } })).toEqual({ skip: 'organization' })
    expect(contributionGift({ ...gift, donor: undefined })).toEqual({ skip: 'no_donor' })
    expect(contributionGift({ ...gift, amount: { value: 0 } })).toEqual({ skip: 'no_amount' })
    expect(contributionGift({ ...gift, contributedOn: null })).toEqual({ skip: 'no_date' })
  })
  it('keeps gifts off unless turned on, and resumes the gifts phase', () => {
    expect(readSettings({})).toEqual({ includeStudents: false, includeGifts: false })
    expect(readSettings({ includeGifts: true }).includeGifts).toBe(true)
    expect(readCursor({ phase: 'gifts', offset: 500 })).toEqual({ phase: 'gifts', offset: 500 })
  })
})
