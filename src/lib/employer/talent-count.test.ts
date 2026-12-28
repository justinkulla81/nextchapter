import { describe, expect, it } from 'vitest'
import { demandLine, matchingIds, regionDemand, showsDemand, talentCountLine } from './talent-count'
import { planAllows } from './hiring-plans'

describe('talentCountLine', () => {
  it('shows the count and the movers', () => {
    expect(talentCountLine({ matching: 24, moving: 11, hasJobs: true }, 'Louisville')).toBe('24 people match your open jobs, 11 of them moving to Louisville.')
  })
  it('withholds counts under 10', () => {
    expect(talentCountLine({ matching: 24, moving: 3, hasJobs: true }, 'Louisville')).toBe('24 people match your open jobs, fewer than 10 of them moving to Louisville.')
    expect(talentCountLine({ matching: 4, moving: 2, hasJobs: true }, 'Louisville')).toBe('Fewer than 10 people match your open jobs.')
    expect(talentCountLine({ matching: 0, moving: 0, hasJobs: false }, 'Louisville')).toBe('0 people chose to share their Dossier (their candidate profile) with hiring companies.')
    expect(talentCountLine({ matching: 12, moving: 0, hasJobs: true }, 'Louisville')).toBe('12 people match your open jobs, 0 of them moving to Louisville.')
  })
  it('says everyone who shares when there are no open jobs', () => {
    expect(talentCountLine({ matching: 30, moving: 12, hasJobs: false }, 'Louisville')).toBe('30 people chose to share their Dossier (their candidate profile) with hiring companies, 12 of them moving to Louisville.')
  })
})

describe('region demand in place of a small match count', () => {
  const group = [
    ...Array.from({ length: 48 }, () => ({ field: 'Finance' })),
    ...Array.from({ length: 6 }, () => ({ field: 'Legal' })),
    ...Array.from({ length: 7 }, () => ({ field: 'Operations' })),
    ...Array.from({ length: 4 }, () => ({ field: 'Design' })),
    ...Array.from({ length: 30 }, () => ({ field: 'Finance', landed: true })),
    { field: null },
  ]
  it('names the field with the most people searching, leaving out people who landed', () => {
    const d = regionDemand(group, ['Legal', 'Finance'])
    expect(d).toEqual({ field: 'Finance', fieldCount: 48, group: 'business and operations', groupCount: 61, total: 66 })
    expect(talentCountLine({ matching: 4, moving: 2, hasJobs: true, demand: d }, 'Greater Louisville')).toBe('48 people are searching for finance and accounting roles in Greater Louisville.')
  })
  it('widens to the occupation group, then to words without a number, never a count under 10', () => {
    expect(demandLine(regionDemand(group, ['Legal']), 'Greater Louisville', true)).toBe('61 people are searching for business and operations roles in Greater Louisville.')
    expect(demandLine(regionDemand(group, ['Design']), 'Greater Louisville', true)).toBe('People across Greater Louisville are searching for roles like yours.')
    expect(demandLine(regionDemand([{ field: 'Sales' }], []), 'Greater Louisville', false)).toBe('People across Greater Louisville are searching for work.')
    expect(demandLine(regionDemand(group, []), 'Greater Louisville', false)).toBe('66 people are searching for work in Greater Louisville.')
  })
  it('keeps the count line when the match count can be shown or demand was not loaded', () => {
    const d = regionDemand(group, ['Finance'])
    expect(showsDemand({ matching: 12, moving: 0, hasJobs: true, demand: d })).toBe(false)
    expect(showsDemand({ matching: 3, moving: 0, hasJobs: true, demand: null })).toBe(false)
    expect(talentCountLine({ matching: 3, moving: 0, hasJobs: true, demand: null }, 'Louisville')).toBe('Fewer than 10 people match your open jobs.')
  })
})

describe('matchingIds', () => {
  const p = [
    { memberId: 'a', field: 'Finance' },
    { memberId: 'b', field: 'Sales' },
    { memberId: 'c', field: null },
  ]
  it('matches by the fields of the open jobs, or everyone with none', () => {
    expect(matchingIds(p, ['Finance'])).toEqual(['a'])
    expect(matchingIds(p, [])).toEqual(['a', 'b', 'c'])
  })
})

describe('who sees names', () => {
  it('names unlock on Hiring, counts on Free', () => {
    expect(planAllows('FREE', 'shared_people')).toBe(false)
    expect(planAllows('FREE', 'shared_movers')).toBe(true)
    expect(planAllows('HIRING', 'shared_people')).toBe(true)
    expect(planAllows('ENTERPRISE', 'shared_people')).toBe(true)
  })
})
