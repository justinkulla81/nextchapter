import { describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
vi.mock('@/lib/prisma', () => ({ prisma: {} }))

import { countyFromCensusName, noticeCounty, townKeys } from '@/lib/warn/notice-county'
import { fitsEconomicDevelopment } from '@/lib/funding-opportunities/eligibility'
import { pickCityJobs, type CityJob } from '@/lib/places/city-jobs'

describe('a layoff notice’s county from its place (Indiana gives a town only)', () => {
  const geo = [
    { nameKey: 'charlestown', name: 'Charlestown city', county: 'Clark County' },
    { nameKey: 'charlestown', name: 'Charlestown township', county: 'Clark County' },
    { nameKey: 'peru', name: 'Peru city', county: 'Miami County' },
    { nameKey: 'washington', name: 'Washington city', county: 'Daviess County' },
    { nameKey: 'washington', name: 'Washington township', county: 'Brown County' },
    { nameKey: 'south bend', name: 'South Bend city', county: 'St. Joseph County' },
    { nameKey: 'mishawaka', name: 'Mishawaka city', county: 'St. Joseph County' },
    { nameKey: 'indianapolis', name: 'Indianapolis city (balance)', county: 'Marion County' },
    { nameKey: 'avon', name: 'Avon town', county: 'Hendricks County' },
  ]
  it('places one town, or towns all in one county, as filings write a county', () => {
    expect(noticeCounty('IN', 'Charlestown', geo)).toBe('Clark')
    expect(noticeCounty('IN', 'Peru', geo)).toBe('Miami')
    expect(noticeCounty('IN', 'Washington', geo)).toBe('Daviess')
    expect(noticeCounty('IN', 'South Bend & Mishawaka', geo)).toBe('St. Joseph')
    // Not in the Census rows handed in: the bundled list of larger towns.
    expect(noticeCounty('IN', 'Jeffersonville', [])).toBe('Clark')
  })
  it('never guesses', () => {
    expect(noticeCounty('IN', 'Avon, Indianapolis', geo)).toBeNull()
    expect(noticeCounty('IN', 'Lake and Porter Counties', geo)).toBeNull()
    expect(noticeCounty('IN', 'Statewide', geo)).toBeNull()
    expect(noticeCounty('IN', 'Nationwide', geo)).toBeNull()
    expect(noticeCounty('IN', 'Nowhereville', geo)).toBeNull()
    expect(noticeCounty('IN', null, geo)).toBeNull()
    expect(noticeCounty(null, 'Charlestown', geo)).toBeNull()
  })
  it('writes the Census name as filings do', () => {
    expect(countyFromCensusName('St. Joseph County')).toBe('St. Joseph')
    expect(townKeys(['South Bend'])).toContain('south bend')
  })
})

describe('grant alerts for economic development organizations', () => {
  it('keeps economic and workforce development money', () => {
    expect(fitsEconomicDevelopment({ title: 'FY 2027 Build to Scale Notice of Funding Opportunity', agency: 'Economic Development Administration' })).toBe(true)
    expect(fitsEconomicDevelopment({ title: 'Updated National Dislocated Worker Grant Program Guidance and Application Information', agency: 'Employment and Training Administration' })).toBe(true)
    expect(fitsEconomicDevelopment({ title: 'CHIPS Incentives Program - Facilities for Semiconductor Materials and Manufacturing Equipment', agency: 'National Institute of Standards and Technology' })).toBe(true)
    expect(fitsEconomicDevelopment({ title: 'POWER Initiative', agency: 'Appalachian Regional Commission' })).toBe(true)
  })
  it('drops research, health research and K-12 or college access', () => {
    expect(fitsEconomicDevelopment({ title: 'Upward Bound Program (UB)', agency: 'Office of Postsecondary Education' })).toBe(false)
    expect(fitsEconomicDevelopment({ title: 'NLM Institutional Grants for Research Training in Biomedical Informatics, Data Science, and AI (T15 Independent Clinical Trial Not Allowed)', agency: 'National Institutes of Health' })).toBe(false)
    expect(fitsEconomicDevelopment({ title: 'Workforce research on AI', agency: 'Department of Labor' })).toBe(false)
    expect(fitsEconomicDevelopment({ title: 'Educational Opportunity Centers', agency: 'Department of Education' })).toBe(false)
  })
})

describe('the jobs a city list shows', () => {
  const j = (id: string, title: string, company: string): CityJob => ({ id, title, company, payMin: null, payMax: null, payPeriod: null })
  it('drops a listing filed under a different employer than its title names, repeats, and a third job from one employer', () => {
    const rows = [
      j('1', 'Event Manager & Hillel Program Manager at University of Louisville Hillel', 'Gratz College'),
      j('2', 'Program Manager at University of Louisville Hillel', 'Hillel International'),
      j('3', 'Director of Pharmacy', 'ScionHealth'),
      j('4', 'Director of Pharmacy', 'ScionHealth'),
      j('5', 'LTACH Market CEO', 'ScionHealth'),
      j('6', 'Revenue Cycle Manager', 'ScionHealth'),
      j('7', 'Audit Manager', 'BAE Systems'),
    ]
    expect(pickCityJobs(rows, 12).map((r) => r.id)).toEqual(['2', '3', '5', '7'])
    expect(pickCityJobs(rows, 2).map((r) => r.id)).toEqual(['2', '3'])
  })
})
