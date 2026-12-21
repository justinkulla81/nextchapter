import { describe, expect, it } from 'vitest'
import { inWindow, schoolSpringIdOf, schoolSpringUrl, yearlyPay } from '@/lib/jobs/schoolspring-feed-rules'

describe('schoolspring feed rules', () => {
  it('builds and reads job links in the form the crawler already stores', () => {
    expect(schoolSpringUrl(6028292)).toBe('https://www.schoolspring.com/jobdetail?jobId=6028292')
    expect(schoolSpringIdOf('https://www.schoolspring.com/jobdetail?jobId=6028292')).toBe('6028292')
    expect(schoolSpringIdOf('https://www.schoolspring.com/jobdetail?jobId=5&x=1')).toBe('5')
    expect(schoolSpringIdOf('https://royal.schoolspring.com/jobdetail?jobId=5')).toBeNull()
  })
  it('keeps listings shown in the last 120 days only', () => {
    const now = new Date('2026-12-19T12:00:00Z')
    expect(inWindow('2026-12-18T07:00:00', now)).toBe(true)
    expect(inWindow('2026-07-22T07:00:00', now)).toBe(false)
    expect(inWindow(null, now)).toBe(false)
  })
  it('reads only annual pay', () => {
    expect(yearlyPay(18.93, 24.54)).toBeNull()
    expect(yearlyPay(52000, 78000)).toEqual({ min: 52000, max: 78000 })
    expect(yearlyPay(52000, null)).toEqual({ min: 52000, max: 52000 })
    expect(yearlyPay(0, 0)).toBeNull()
  })
})
