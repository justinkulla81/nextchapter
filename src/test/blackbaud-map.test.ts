import { describe, expect, it } from 'vitest'
import { affiliationFor, affiliationFromCode, careerHash, careerNote, giftRow, mainEducation, rosterRecord } from '@/lib/higher-ed/blackbaud/map'
import { giftDedupeKey, parseRosterRecords } from '@/lib/higher-ed/crm-csv'
import { pushBlockedReason, readSettings } from '@/lib/higher-ed/blackbaud/settings'

const person = { id: '280', lookup_id: '100234', type: 'Individual', first: 'Jordan', last: 'Smith', email: { address: 'jsmith@example.com', do_not_email: false } }

describe('Raiser’s Edge constituent codes', () => {
  it('reads the usual wordings', () => {
    expect(affiliationFromCode('Alumnus/Alumna')).toBe('ALUM')
    expect(affiliationFromCode('Alumni')).toBe('ALUM')
    expect(affiliationFromCode('Graduate')).toBe('ALUM')
    expect(affiliationFromCode('Current Student')).toBe('STUDENT')
    expect(affiliationFromCode('Parent')).toBe('PARENT')
    expect(affiliationFromCode('Staff Alumna')).toBe('STAFF_ALUM')
    expect(affiliationFromCode('Friend')).toBeNull()
    expect(affiliationFromCode('Board Member')).toBeNull()
  })
  it('an alum who is also a parent is an alum; inactive codes do not count', () => {
    expect(affiliationFor([{ constituent_id: '1', description: 'Parent' }, { constituent_id: '1', description: 'Alumni' }])).toBe('ALUM')
    expect(affiliationFor([{ constituent_id: '1', description: 'Alumni', inactive: true }, { constituent_id: '1', description: 'Parent' }])).toBe('PARENT')
  })
})

describe('rosterRecord', () => {
  it('maps an alum to the roster columns, keyed on the lookup id, with the primary education', () => {
    const r = rosterRecord(person, [{ constituent_id: '280', description: 'Alumni' }], [
      { constituent_id: '280', class_of: '2009', degree: 'BA', majors: ['Economics'], primary: true },
      { constituent_id: '280', class_of: '2012', degree: 'MBA' },
    ])
    expect(r).toEqual({ record: { external_id: '100234', email: 'jsmith@example.com', first_name: 'Jordan', last_name: 'Smith', affiliation: 'ALUM', class_year: '2009', degree: 'BA', major: 'Economics', do_not_contact: 'false' } })
    const parsed = parseRosterRecords(['record' in r ? r.record : {}])
    expect(parsed.errors).toEqual([])
    // No employer or title columns: the import keeps what the roster holds.
    expect(parsed.rows[0].employer).toBeUndefined()
    expect(parsed.rows[0].title).toBeUndefined()
  })
  it('a class year alone makes someone an alum', () => {
    expect(rosterRecord(person, [], [{ constituent_id: '280', class_of: '1998' }])).toMatchObject({ record: { affiliation: 'ALUM', class_year: '1998' } })
  })
  it('leaves out friends, organizations, the deceased and people with no email', () => {
    expect(rosterRecord(person, [{ constituent_id: '280', description: 'Friend' }])).toEqual({ skip: 'not_on_roster' })
    expect(rosterRecord({ ...person, type: 'Organization' }, [])).toEqual({ skip: 'not_a_person' })
    expect(rosterRecord({ ...person, deceased: true }, [{ constituent_id: '280', description: 'Alumni' }])).toEqual({ skip: 'deceased' })
    expect(rosterRecord({ ...person, email: null }, [{ constituent_id: '280', description: 'Alumni' }])).toEqual({ skip: 'no_email' })
  })
  it('carries do not email through as do not contact', () => {
    expect(rosterRecord({ ...person, email: { address: 'a@b.edu', do_not_email: true } }, [{ constituent_id: '280', description: 'Alumni' }])).toMatchObject({ record: { do_not_contact: 'true' } })
  })
  it('falls back to the latest class year when no education is primary', () => {
    expect(mainEducation([{ constituent_id: '1', class_of: '2001' }, { constituent_id: '1', class_of: '2010' }])?.class_of).toBe('2010')
  })
})

describe('giftRow', () => {
  const ext = new Map([['280', '100234']])
  const funds = new Map([['5', 'Annual Fund']])
  const appeals = new Map([['9', 'Giving Day 2026']])
  it('makes the same dedupe key as the gifts CSV', () => {
    const g = giftRow({ id: 'g1', constituent_id: '280', amount: { value: 100 }, date: '2026-11-03T00:00:00', type: 'Donation', gift_splits: [{ fund_id: '5', appeal_id: '9' }] }, ext, funds, appeals)
    expect(g).toMatchObject({ externalId: '100234', amountCents: 10000, fund: 'Annual Fund', appeal: 'Giving Day 2026' })
    expect(g!.dedupeKey).toBe(giftDedupeKey({ externalId: '100234', giftDate: new Date('2026-11-03T00:00:00Z'), amountCents: 10000, fund: 'Annual Fund', appeal: 'Giving Day 2026' }))
  })
  it('skips pledges, recurring schedules, people not on the roster and zero amounts', () => {
    const base = { id: 'g', constituent_id: '280', amount: { value: 50 }, date: '2026-01-02' }
    expect(giftRow({ ...base, type: 'Pledge' }, ext, funds, appeals)).toBeNull()
    expect(giftRow({ ...base, type: 'RecurringGift' }, ext, funds, appeals)).toBeNull()
    expect(giftRow({ ...base, type: 'PledgePayment' }, ext, funds, appeals)).not.toBeNull()
    expect(giftRow({ ...base, constituent_id: '999' }, ext, funds, appeals)).toBeNull()
    expect(giftRow({ ...base, amount: { value: 0 } }, ext, funds, appeals)).toBeNull()
  })
})

describe('writing back', () => {
  it('a note is due only when the shared employer, title or start date change', () => {
    const a = careerHash({ employer: 'New Example Inc', title: 'VP Operations', start_date: new Date('2027-01-15') })
    expect(a).toBe(careerHash({ employer: 'new example inc', title: 'VP Operations', start_date: '2027-01-15' }))
    expect(a).not.toBe(careerHash({ employer: 'New Example Inc', title: 'COO', start_date: '2027-01-15' }))
    expect(careerHash({ employer: null, title: null, start_date: null })).toBeNull()
  })
  it('the note says what changed and that the alum chose to share it', () => {
    const n = careerNote({ employer: 'New Example Inc', title: 'VP Operations', start_date: '2027-01-15' }, new Date('2027-01-20T12:00:00Z'))
    expect(n.summary).toBe('Career update: VP Operations at New Example Inc')
    expect(n.text).toContain('since 2027-01-15')
    expect(n.text).toContain('chose to share')
    expect(n.date).toEqual({ y: 2027, m: 1, d: 20 })
  })
  it('settings default to reading only, and writing back needs a note type', () => {
    expect(readSettings(null)).toEqual({ importRoster: true, importGifts: true, pushOn: false, noteType: null, solicitCode: null })
    expect(pushBlockedReason(readSettings({ pushOn: true }))).toMatch(/note type/)
    expect(pushBlockedReason(readSettings({ pushOn: true, noteType: 'Career' }))).toBeNull()
  })
})
