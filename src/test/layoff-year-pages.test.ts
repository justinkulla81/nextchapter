import { describe, expect, it } from 'vitest'
import { currentLayoffYear, forYear, headlineLayoffYear, layoffYearPath, layoffYears, parseLayoffYear, yearIsOver, yearRange } from '@/lib/layoffs/year'

const at = (iso: string) => new Date(iso)

describe('layoff years', () => {
  it('opens the new year on January 1 and quotes totals for last year until February', () => {
    expect(currentLayoffYear(at('2026-12-31T23:59:59Z'))).toBe(2026)
    expect(currentLayoffYear(at('2027-01-01T00:00:00Z'))).toBe(2027)
    expect(headlineLayoffYear(at('2027-01-31T23:59:59Z'))).toBe(2026)
    expect(headlineLayoffYear(at('2027-02-01T00:00:00Z'))).toBe(2027)
    expect(headlineLayoffYear(at('2026-01-15T00:00:00Z'))).toBe(2026)
  })
  it('lists every year with a page and refuses the rest', () => {
    expect(layoffYears(at('2028-03-01T00:00:00Z'))).toEqual([2028, 2027, 2026])
    const now = at('2027-01-01T00:00:00Z')
    expect(parseLayoffYear('2027', now)).toBe(2027)
    for (const bad of ['2025', '2028', 'texas', '20271', '']) expect(parseLayoffYear(bad, now)).toBeNull()
  })
  it('builds addresses, ranges and wording for a year', () => {
    expect(layoffYearPath(2027)).toBe('/layoffs/2027')
    expect(layoffYearPath(2027, 'january')).toBe('/layoffs/2027/january')
    expect(yearRange(2026).end.toISOString()).toBe('2027-01-01T00:00:00.000Z')
    expect(yearIsOver(2026, at('2027-01-01T00:00:00Z'))).toBe(true)
    expect(forYear('Layoffs 2026: in 2026', 2027)).toBe('Layoffs 2027: in 2027')
  })
})
