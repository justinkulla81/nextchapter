import { describe, expect, it } from 'vitest'
import { TOP_EMPLOYERS, annualPay, buildHiringRows, employerKey, median, readHistory, whiteCollarFamily, type HiringJob, type StoredHiringRow } from '@/lib/regions/hiring-history'

const job = (company: string, county: string, soc: string | null, pay: number | null = null): HiringJob => ({ company, county, soc, pay })
const names = (f: string) => ({ '21111': 'Jefferson County', '18019': 'Clark County' })[f] ?? f

describe('white-collar frame', () => {
  it('is SOC major groups 11 to 29 (Census groups 1 and 2)', () => {
    expect(whiteCollarFamily('13-2051.00')).toBe('13')
    expect(whiteCollarFamily('29-1141.00')).toBe('29')
    expect(whiteCollarFamily('41-3091.00')).toBeNull()
    expect(whiteCollarFamily('53-3032.00')).toBeNull()
    expect(whiteCollarFamily(null)).toBeNull()
  })
})

describe('pay', () => {
  it('annualizes the middle of the range and drops figures that are not pay', () => {
    expect(annualPay(80_000, 100_000, 'year')).toBe(90_000)
    expect(annualPay(20, 30, 'hour')).toBe(52_000)
    expect(annualPay(5_000, null, 'month')).toBe(60_000)
    expect(annualPay(12, null, null)).toBeNull()
    expect(annualPay(null, null, 'year')).toBeNull()
  })
  it('medians', () => {
    expect(median([3, 1, 2])).toBe(2)
    expect(median([1, 2, 3, 4])).toBe(3)
    expect(median([])).toBeNull()
  })
})

describe('buildHiringRows', () => {
  const open = [
    job('Humana Inc.', '21111', '13-2051.00', 90_000),
    job('HUMANA', '21111', '15-1252.00', 120_000),
    job('Norton Healthcare', '18019', '29-1141.00'),
    job('UPS', '21111', '53-7062.00'),
    job('Unknown Co', '21111', null),
  ]
  const fresh = [job('Humana', '21111', '13-1111.00'), job('UPS', '21111', '53-7062.00')]
  const rows = buildHiringRows(open, fresh, names)
  const get = (dim: string, key: string) => rows.find((r) => r.dim === dim && r.key === key)

  it('counts white-collar jobs only in the headline, and keeps the other frames apart and labeled', () => {
    expect(get('region', 'white-collar')).toMatchObject({ openJobs: 3, newJobs: 1, medianPay: 105_000, payJobs: 2 })
    expect(get('region', 'all-occupations')).toMatchObject({ openJobs: 5, newJobs: 2 })
    expect(get('region', 'all-occupations')?.label).toMatch(/secondary/)
    expect(get('region', 'not-placed')).toMatchObject({ openJobs: 1, newJobs: 0 })
  })
  it('splits by role family, county and employer (one employer however it is spelled)', () => {
    expect(get('family', '13')).toMatchObject({ openJobs: 1, newJobs: 1, label: 'Business and financial' })
    expect(get('county', '21111')).toMatchObject({ openJobs: 2, label: 'Jefferson County' })
    expect(get('employer', employerKey('Humana Inc.'))).toMatchObject({ openJobs: 2, newJobs: 1 })
    expect(rows.some((r) => r.dim === 'employer' && r.key === 'ups')).toBe(false)
  })
  it('keeps the top employers by name and folds the rest into other', () => {
    const many = Array.from({ length: TOP_EMPLOYERS + 5 }, (_, i) => job(`Employer ${i}`, '21111', '13-2011.00'))
    const r = buildHiringRows(many, [], names)
    expect(r.filter((x) => x.dim === 'employer' && x.key !== 'other')).toHaveLength(TOP_EMPLOYERS)
    expect(r.find((x) => x.key === 'other')?.openJobs).toBe(5)
  })
})

describe('readHistory', () => {
  const row = (month: string, dim: StoredHiringRow['dim'], key: string, openJobs: number): StoredHiringRow => ({ month, dim, key, label: key, openJobs, newJobs: 1, medianPay: null, payJobs: 0 })
  it('lines each series up on the months, with gaps where a series had no row', () => {
    const h = readHistory([row('2026-12-01', 'region', 'white-collar', 100), row('2027-01-01', 'region', 'white-collar', 120), row('2026-12-01', 'employer', 'a', 5), row('2027-01-01', 'employer', 'b', 9), row('2027-01-01', 'employer', 'other', 50)])
    expect(h.months).toEqual(['2026-12-01', '2027-01-01'])
    expect(h.region?.open).toEqual([100, 120])
    expect(h.employers.map((e) => e.key)).toEqual(['b', 'a'])
    expect(h.employers[1].open).toEqual([5, null])
  })
  it('is empty with no rows (no history is made up)', () => {
    expect(readHistory([])).toMatchObject({ months: [], region: null })
  })
})
