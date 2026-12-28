import { describe, expect, it } from 'vitest'
import { OUTCOMES_MIN_CELL, majorShown, outcomeFigures, sharedByMajor, type OutcomeRaw } from '@/lib/higher-ed/outcomes-figures'
import { REPORT_MIN_CELL, reportCountText } from '@/lib/privacy/reporting'

const raw = (o: Partial<OutcomeRaw> = {}): OutcomeRaw => ({ joined: 40, landed: 12, daysToLand: Array.from({ length: 11 }, (_, i) => 30 + i), answered: 20, helped: 15, promotions: 10, programsCompleted: 25, mentorCalls: 14, ...o })

describe('college outcomes figures (public Career Outcomes page, trustee dashboard)', () => {
  it('uses the shared report threshold of 10, not the staff-only 5', () => {
    expect(OUTCOMES_MIN_CELL).toBe(REPORT_MIN_CELL)
    expect(OUTCOMES_MIN_CELL).toBe(10)
  })
  it('shows counts of 10 or more and zero', () => {
    const f = outcomeFigures(raw({ promotions: 0 }))
    expect(f).toMatchObject({ joined: 40, landed: 12, promotions: 0, programsCompleted: 25, mentorCalls: 14 })
    expect(f.medianDaysToLand).toBe(35)
    expect(f.helpedShare).toBeCloseTo(0.75)
  })
  it('withholds every count from 1 to 9, including the 5 to 9 the old rule printed', () => {
    for (const n of [1, 5, 9]) {
      const f = outcomeFigures(raw({ joined: n, landed: n, promotions: n, programsCompleted: n, mentorCalls: n }))
      expect([f.joined, f.landed, f.promotions, f.programsCompleted, f.mentorCalls]).toEqual([null, null, null, null, null])
    }
  })
  it('withholds the median under 10 placements', () => {
    expect(outcomeFigures(raw({ daysToLand: [10, 20, 30, 40, 50, 60, 70, 80, 90] })).medianDaysToLand).toBeNull()
  })
  it('withholds the helped share when too few answered, or too few said yes', () => {
    expect(outcomeFigures(raw({ answered: 9, helped: 9 })).helpedShare).toBeNull()
    expect(outcomeFigures(raw({ answered: 30, helped: 6 })).helpedShare).toBeNull()
    expect(outcomeFigures(raw({ answered: 30, helped: 0 })).helpedShare).toBe(0)
  })
  it('shows a major only with 10 alumni', () => {
    expect(majorShown(9)).toBe(false)
    expect(majorShown(10)).toBe(true)
  })
  it('prints a withheld count as "Fewer than 10"', () => {
    expect(reportCountText(outcomeFigures(raw({ landed: 6 })).landed)).toBe('Fewer than 10')
  })
  it('names a by-major employer or title only when 10 alumni share it', () => {
    const values = [...Array(12).fill('Acme'), ...Array(9).fill('Globex'), ...Array(2).fill('Initech'), null]
    expect(sharedByMajor(values)).toEqual([['Acme', 12]])
    expect(sharedByMajor([...Array(10).fill('Globex'), ...Array(11).fill('Acme')])).toEqual([['Acme', 11], ['Globex', 10]])
  })
})
