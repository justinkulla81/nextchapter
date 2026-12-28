import { describe, expect, it } from 'vitest'
import { directoryIndustries, directoryOrder, onMemberList, parseSponsorUntil, readEmployerPlanSettings, sponsorActive } from './chamber-rules'

describe('chamber membership rules', () => {
  const list = [
    { employerProfileId: 'e1', name: 'Riverbend Health', member: true },
    { employerProfileId: null, name: 'Ohio Valley Logistics, Inc.', member: true },
    { employerProfileId: 'e3', name: 'Lapsed Co', member: false },
  ]
  it('finds a member by hiring account or by name', () => {
    expect(onMemberList(list, { employerProfileId: 'e1' })).toBe(true)
    expect(onMemberList(list, { name: 'ohio valley logistics' })).toBe(true)
    expect(onMemberList(list, { employerProfileId: 'e3' })).toBe(false)
    expect(onMemberList(list, { name: 'Somebody Else' })).toBe(false)
  })
  it('reads settings with safe defaults', () => {
    expect(readEmployerPlanSettings(null)).toEqual({ memberDiscountPct: 0, directory: false })
    expect(readEmployerPlanSettings({ employerPlans: { memberDiscountPct: 80, directory: true } })).toEqual({ memberDiscountPct: 50, directory: true })
  })
  it('parses a sponsorship end date', () => {
    const now = new Date('2026-12-21T12:00:00Z')
    expect(parseSponsorUntil('', now)).toBeNull()
    expect(parseSponsorUntil('2027-03-31', now)).toEqual(new Date('2027-03-31T23:59:59Z'))
    expect(parseSponsorUntil('2026-12-01', now)).toHaveProperty('error')
    expect(parseSponsorUntil('2030-01-01', now)).toHaveProperty('error')
    expect(sponsorActive(new Date('2027-01-01'), now)).toBe(true)
    expect(sponsorActive(null, now)).toBe(false)
  })
  it('lists sponsors first, then A to Z', () => {
    const e = (name: string, sponsored: boolean, industry: string | null = null) => ({ id: name, name, industry, city: null, state: null, sponsored, about: null, logoUrl: null, employerPath: null })
    expect(directoryOrder([e('B', false), e('C', true), e('A', false)]).map((x) => x.name)).toEqual(['C', 'A', 'B'])
    expect(directoryIndustries([e('A', false, 'Tech'), e('B', false, 'Health'), e('C', false, 'Tech'), e('D', false)])).toEqual(['Health', 'Tech'])
  })
})
