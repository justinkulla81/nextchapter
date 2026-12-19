import { describe, it, expect } from 'vitest'
import { boardGap, inOurScope, inScopeCount, parentNameCandidates, squashedOrgName, titleFromJobUrl } from '@/lib/vision/competitor-boards-core'

describe('titleFromJobUrl', () => {
  it('reads the title from Getro, Cavuno and JBoard job addresses', () => {
    expect(titleFromJobUrl('https://jobs.example.org/companies/acme/jobs/73820512-sub-bus-driver-hourly')).toBe('sub bus driver hourly')
    expect(titleFromJobUrl('https://careers.example.com/companies/acme/jobs/call-center-representative---roadside-assistance')).toBe('call center representative roadside assistance')
    expect(titleFromJobUrl('https://careers.example.org/jobs/751709717-financial-analyst-ii')).toBe('financial analyst ii')
    expect(titleFromJobUrl('https://jobs.example.org/companies/acme/jobs/73820512')).toBe('')
  })
})

describe('our scope', () => {
  it('keeps professional and management roles and leaves hourly and frontline work out', () => {
    expect(inOurScope('senior civil engineer')).toBe(true)
    expect(inOurScope('financial analyst ii')).toBe(true)
    expect(inOurScope('sub bus driver hourly')).toBe(false)
    expect(inOurScope('call center representative roadside assistance')).toBe(false)
    expect(inOurScope('')).toBe(false)
  })
  it('counts the in-scope addresses', () => {
    expect(inScopeCount([
      'https://jobs.example.org/companies/acme/jobs/1-senior-civil-engineer',
      'https://jobs.example.org/companies/acme/jobs/2-sub-bus-driver-hourly',
      'https://jobs.example.org/companies/acme/jobs/3-financial-analyst-ii',
    ])).toBe(2)
  })
})

describe('employer name fallbacks', () => {
  it('squashes spaces so a run-together name meets ours', () => {
    expect(squashedOrgName('CVSHealth')).toBe(squashedOrgName('CVS Health'))
  })
  it('tries a parent name only when the board names a site or country', () => {
    expect(parentNameCandidates('OSF HealthCare Saint Anthony Medical Center')).toContain('osf healthcare')
    expect(parentNameCandidates('Kpmg Us')).toEqual(['kpmg'])
    expect(parentNameCandidates('The Metrohealth System (Cleveland, Oh)')).toEqual(['metrohealth system'])
    expect(parentNameCandidates('Health Alliance Plan')).toEqual([])
    expect(parentNameCandidates('Acme Widgets')).toEqual([])
  })
})

describe('boardGap in our scope', () => {
  it('adds up the in-scope jobs of the employers we carry none of', () => {
    const g = boardGap(['OH'], [
      { id: 'a', companyId: 'c1', jobCount: 40, inScopeJobCount: 10 },
      { id: 'b', companyId: null, jobCount: 30, inScopeJobCount: 6 },
      { id: 'c', companyId: 'c2', jobCount: 20, inScopeJobCount: 4 },
    ], [{ companyId: 'c1', state: 'OH', count: 5 }])
    expect(g.gapJobCount).toBe(50)
    expect(g.gapInScopeJobCount).toBe(10)
  })
  it('is null when no in-scope counts are known yet', () => {
    expect(boardGap([], [{ id: 'a', companyId: null, jobCount: 3 }], []).gapInScopeJobCount).toBeNull()
  })
})
