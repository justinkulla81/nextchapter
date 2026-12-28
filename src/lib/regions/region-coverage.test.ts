import { describe, expect, it } from 'vitest'
import { coverageHowWeCount, coverageLine, regionCoverage } from './region-coverage'

const jobs = (company: string, n: number, intern = false) => Array.from({ length: n }, () => ({ company, intern }))

describe('region coverage as jobs and named employers', () => {
  it('names the employers with the most open jobs and counts the rest', () => {
    const c = regionCoverage([...jobs('Humana', 5), ...jobs('Norton Healthcare', 7), ...jobs('Humana Inc.', 2), ...jobs('JCPS', 3), ...jobs('Acme', 1), ...jobs('Zed', 1), ...jobs('Intern Co', 4, true)])
    expect(c).toEqual({ jobs: 19, employers: 5, named: ['Humana', 'Norton Healthcare', 'JCPS'], more: 2 })
    expect(coverageLine(c)).toBe('19 open jobs today across every occupation, from Humana, Norton Healthcare, JCPS and 2 more employers.')
  })
  it('lists every employer when there are three or fewer, and says nothing with no jobs', () => {
    expect(coverageLine(regionCoverage([...jobs('Humana', 2), ...jobs('JCPS', 1)]))).toBe('3 open jobs today across every occupation, from Humana and JCPS.')
    expect(coverageLine(regionCoverage([]))).toBeNull()
  })
  it('never gives a percentage', () => {
    expect(coverageLine(regionCoverage(jobs('Humana', 40)))).not.toMatch(/%|percent/)
    expect(coverageHowWeCount('Greater Louisville')).not.toMatch(/\d+ ?%/)
  })
})
