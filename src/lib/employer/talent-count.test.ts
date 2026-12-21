import { describe, expect, it } from 'vitest'
import { matchingIds, talentCountLine } from './talent-count'
import { planAllows } from './hiring-plans'

describe('talentCountLine', () => {
  it('shows the count and the movers', () => {
    expect(talentCountLine({ matching: 24, moving: 11, hasJobs: true }, 'Louisville')).toBe('24 people match your open jobs, 11 of them moving to Louisville.')
  })
  it('withholds counts under 10', () => {
    expect(talentCountLine({ matching: 24, moving: 3, hasJobs: true }, 'Louisville')).toBe('24 people match your open jobs, fewer than 10 of them moving to Louisville.')
    expect(talentCountLine({ matching: 4, moving: 2, hasJobs: true }, 'Louisville')).toBe('Fewer than 10 people match your open jobs.')
    expect(talentCountLine({ matching: 0, moving: 0, hasJobs: false }, 'Louisville')).toBe('0 people chose to share their profile with hiring companies.')
    expect(talentCountLine({ matching: 12, moving: 0, hasJobs: true }, 'Louisville')).toBe('12 people match your open jobs, 0 of them moving to Louisville.')
  })
  it('says everyone who shares when there are no open jobs', () => {
    expect(talentCountLine({ matching: 30, moving: 12, hasJobs: false }, 'Louisville')).toBe('30 people chose to share their profile with hiring companies, 12 of them moving to Louisville.')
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
    expect(planAllows('HIRING_PRO', 'shared_people')).toBe(true)
  })
})
