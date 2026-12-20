import { describe, expect, it } from 'vitest'
import {
  interfolioDate, interfolioEmploymentType, interfolioIdOf, interfolioPlace, interfolioPositionId, interfolioState, interfolioUrl,
} from '@/lib/jobs/interfolio-rules'
import { judge } from '@/lib/jobs/gov-feed-core'

describe('Interfolio feed rules', () => {
  it('uses the public (legacy) position id for the link', () => {
    expect(interfolioPositionId({ id: '181828', legacy_position_id: '193330' })).toBe('193330')
    expect(interfolioPositionId({ id: 181828 })).toBe('181828')
    expect(interfolioPositionId({ id: 'abc' })).toBeNull()
    expect(interfolioUrl('193330')).toBe('https://apply.interfolio.com/193330')
  })
  it('reads the position id back from a link', () => {
    expect(interfolioIdOf('https://apply.interfolio.com/193330')).toBe('193330')
    expect(interfolioIdOf('https://apply.interfolio.com/193330?utm=x')).toBe('193330')
    expect(interfolioIdOf('https://apply.interfolio.com/193330/apply')).toBe('193330')
    expect(interfolioIdOf('https://example.com/193330')).toBeNull()
  })
  it('keeps US places only', () => {
    expect(interfolioState('New Haven, CT')).toBe('CT')
    expect(interfolioState('London, UK')).toBeNull()
    expect(interfolioState('Remote')).toBeNull()
    expect(interfolioState('Dallas, Texas')).toBe('TX')
    expect(interfolioPlace('Abu Dhabi', 'New York, NY')).toBeNull()
    expect(interfolioPlace('01', 'New York, NY')).toEqual({ location: 'New York, NY', state: 'NY' })
    expect(interfolioPlace('New York, NY (Hybrid)', 'New York, NY')).toEqual({ location: 'New York, NY', state: 'NY' })
    expect(interfolioPlace('University of Pennsylvania Carey Law School', 'Philadelphia, PA')?.state).toBe('PA')
    expect(interfolioPlace('Dallas, Texas', 'Dallas, TX')).toEqual({ location: 'Dallas, Texas', state: 'TX' })
  })
  it('reads part-time and full-time from the posting', () => {
    expect(interfolioEmploymentType('Lecturer (Part-Time)', '')).toBe('part_time')
    expect(interfolioEmploymentType('Assistant Professor', 'a full-time tenure-track Assistant Professor')).toBe('full_time')
    expect(interfolioEmploymentType('Assistant Professor', '')).toBeNull()
    expect(interfolioDate('2026-09-23')?.toISOString()).toBe('2026-09-23T00:00:00.000Z')
    expect(interfolioDate('Sep 23, 2026')).toBeNull()
  })
  it('the feed screen keeps faculty and leaves out adjunct and part-time roles', () => {
    const post = (title: string, employmentType: string | null = 'full_time') => ({
      title, employer: 'Yale University', location: 'New Haven, CT', state: 'CT', description: 'The Department seeks a faculty member.',
      postedAt: new Date('2026-12-01'), employmentType, salaryMin: null, salaryMax: null,
    })
    const now = new Date('2026-12-19')
    expect(judge(post('Assistant Professor, African Art'), now).keep).toBe(true)
    expect(judge(post('Adjunct Instructor, Biology'), now).keep).toBe(false)
    expect(judge(post('Lecturer in Chemistry', 'part_time'), now).keep).toBe(false)
  })
})
