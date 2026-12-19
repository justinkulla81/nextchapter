import { describe, expect, it } from 'vitest'
import { isUsOracleLocation, oracleBoardsForRun, oracleIdOf, usLocationFacet } from '@/lib/jobs/oracle-national-rules'

describe('national Oracle feed rules', () => {
  it('finds the US location facet', () => {
    expect(usLocationFacet([{ Id: 1, Name: 'United Kingdom', TotalCount: 9 }, { Id: 300000000289738, Name: 'United States', TotalCount: 4640 }])).toEqual({ id: '300000000289738', count: 4640 })
    expect(usLocationFacet([{ Id: 1, Name: 'Canada' }])).toBeNull()
  })
  it('reads the requisition id whatever the site code', () => {
    expect(oracleIdOf('https://jpmc.fa.oraclecloud.com/hcmUI/CandidateExperience/en/sites/CX_1001/job/210612345')).toBe('210612345')
    expect(oracleIdOf('https://x.fa.us2.oraclecloud.com/hcmUI/CandidateExperience/en/sites/CX/job/77')).toBe('77')
    expect(oracleIdOf('https://x.com/job/77')).toBeNull()
  })
  it('keeps US places only', () => {
    expect(isUsOracleLocation('Nashville, TN, United States')).toBe(true)
    expect(isUsOracleLocation('LONDON, LONDON, United Kingdom')).toBe(false)
  })
  it('reads each site once every 6 hours', () => {
    const b = Array.from({ length: 12 }, (_, i) => i)
    expect(oracleBoardsForRun(b, new Date('2026-12-19T01:00:00Z'))).toEqual([1, 7])
  })
})
