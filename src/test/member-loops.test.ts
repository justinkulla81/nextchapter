import { describe, expect, it } from 'vitest'
import {
  anonymousLabel,
  cardSkills,
  coachingTotals,
  exchangeCell,
  exchangeListFor,
  hiringFields,
  householdCount,
  householdInviteUrl,
  householdMailto,
  isCoachingPackage,
  isHouseholdToken,
  plansToMove,
  yearsBand,
  type ExchangePerson,
} from '@/lib/workforce/member-loops'

const person = (o: Partial<ExchangePerson> & { memberId: string }): ExchangePerson => ({
  fromCompanyId: null,
  roleFamily: null,
  years: null,
  skills: [],
  joinedAt: null,
  ...o,
})

describe('talent exchange', () => {
  it('labels by position only: A..Z, then AA', () => {
    expect(anonymousLabel(0)).toBe('Candidate A')
    expect(anonymousLabel(2)).toBe('Candidate C')
    expect(anonymousLabel(25)).toBe('Candidate Z')
    expect(anonymousLabel(26)).toBe('Candidate AA')
    expect(anonymousLabel(27)).toBe('Candidate AB')
  })

  it('never shows a company the people it laid off, and puts its fields first', () => {
    const t = (d: number) => new Date(Date.UTC(2026, 11, d))
    const list = exchangeListFor(
      [
        person({ memberId: 'own', fromCompanyId: 'acme', roleFamily: 'Finance', joinedAt: t(20) }),
        person({ memberId: 'ops-new', fromCompanyId: 'beta', roleFamily: 'Operations', joinedAt: t(19) }),
        person({ memberId: 'fin-old', fromCompanyId: 'beta', roleFamily: 'Finance', joinedAt: t(1) }),
        person({ memberId: 'fin-new', fromCompanyId: 'gamma', roleFamily: 'Finance', joinedAt: t(10) }),
      ],
      { companyId: 'acme', fields: ['Finance'] },
    )
    expect(list.map((p) => p.memberId)).toEqual(['fin-new', 'fin-old', 'ops-new'])
    expect(list.map((p) => p.label)).toEqual(['Candidate A', 'Candidate B', 'Candidate C'])
    expect(list.map((p) => p.fieldMatch)).toEqual([true, true, false])
  })

  it('card skills: confirmed first, else résumé; deduplicated; five at most', () => {
    expect(cardSkills(['SQL', 'sql', 'Excel'], ['Python'])).toEqual(['SQL', 'Excel'])
    expect(cardSkills([], ['a', 'b', 'c', 'd', 'e', 'f'])).toEqual(['a', 'b', 'c', 'd', 'e'])
  })

  it('years show as a band, not an exact number', () => {
    expect(yearsBand(null)).toBeNull()
    expect(yearsBand(2)).toBe('Under 3 years')
    expect(yearsBand(7)).toBe('6 to 10 years')
    expect(yearsBand(22)).toBe('Over 15 years')
  })

  it('hiring fields from posted titles, ignoring General and Other', () => {
    const f = (t: string) => (t.includes('Account') ? 'Finance' : t.includes('?') ? 'General' : null)
    expect(hiringFields(['Senior Accountant', 'Staff Accountant', 'Whatever?', 'Forklift'], f)).toEqual(['Finance'])
  })

  it('organization totals show only from 10 up', () => {
    expect(exchangeCell(9)).toEqual({ shown: false, text: 'Fewer than 10' })
    expect(exchangeCell(10)).toEqual({ shown: true, text: '10' })
  })
})

describe('coaching for movers', () => {
  it('offers exactly 1 or 3 sessions', () => {
    expect(isCoachingPackage(1)).toBe(true)
    expect(isCoachingPackage(3)).toBe(true)
    expect(isCoachingPackage(2)).toBe(false)
    expect(isCoachingPackage('3')).toBe(false)
  })

  it('a mover only when they shared why they joined', () => {
    const base = { sharedNeeds: true, journey: null, moveDriver: null, relocationScope: null, openToRelocation: false }
    expect(plansToMove({ ...base, moveDriver: 'relocating' })).toBe(true)
    expect(plansToMove({ ...base, relocationScope: 'STATES' })).toBe(true)
    expect(plansToMove({ ...base, relocationScope: 'LOCAL' })).toBe(false)
    expect(plansToMove({ ...base, sharedNeeds: false, moveDriver: 'relocating' })).toBe(false)
  })

  it('counts people, sessions given and used (used never above given)', () => {
    expect(
      coachingTotals([
        { candidateId: 'a', sessionsTotal: 3, sessionsUsed: 1 },
        { candidateId: 'a', sessionsTotal: 1, sessionsUsed: 4 },
        { candidateId: 'b', sessionsTotal: 1, sessionsUsed: 0 },
      ]),
    ).toEqual({ people: 2, given: 5, used: 2 })
  })
})

describe('households', () => {
  it('a joined partner is not a second household', () => {
    expect(householdCount(12, 3)).toBe(9)
    expect(householdCount(0, 2)).toBe(0)
  })

  it('the link and the mailto the person sends themselves', () => {
    const url = householdInviteUrl('https://launchyournextchapter.com/', 'one-louisville', 'abcDEF123_-abcdefgh')
    expect(url).toBe('https://launchyournextchapter.com/i/one-louisville/join/household?t=abcDEF123_-abcdefgh')
    const m = householdMailto({ orgName: 'One Louisville', fromFirstName: 'Sam', url })
    expect(m.startsWith('mailto:?subject=')).toBe(true)
    expect(decodeURIComponent(m)).toContain(url)
    expect(decodeURIComponent(m)).toContain('Sam')
  })

  it('accepts only well-formed tokens', () => {
    expect(isHouseholdToken('abcDEF123_-abcdefgh')).toBe(true)
    expect(isHouseholdToken('short')).toBe(false)
    expect(isHouseholdToken("x' or 1=1 --aaaaaaaa")).toBe(false)
  })
})
