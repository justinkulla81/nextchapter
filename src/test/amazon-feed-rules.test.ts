import { describe, expect, it } from 'vitest'
import { amazonIdOf, isUsAmazonLocation } from '@/lib/jobs/amazon-feed-rules'

describe('amazon feed rules', () => {
  it('reads the job id from stored links', () => {
    expect(amazonIdOf('https://www.amazon.jobs/en/jobs/10585081/area-manager')).toBe('10585081')
    expect(amazonIdOf('https://www.amazon.jobs/en-gb/jobs/123/x')).toBe('123')
    expect(amazonIdOf('https://www.amazon.jobs/en/search?x=1')).toBeNull()
  })
  it('keeps US locations only', () => {
    expect(isUsAmazonLocation('Austin, Texas, USA')).toBe(true)
    expect(isUsAmazonLocation('Toronto, Ontario, CAN')).toBe(false)
    expect(isUsAmazonLocation(undefined)).toBe(false)
  })
})
