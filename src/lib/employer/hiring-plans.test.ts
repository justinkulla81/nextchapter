import { describe, expect, it } from 'vitest'
import { HIRING_PLANS, featuresOf, planAllows, planFor, priceFor, seatPrice, upgradesFrom, yearlySaving, cleanDiscount } from './hiring-plans'

describe('employer hiring plans', () => {
  it('has the three owner-confirmed plans and prices', () => {
    expect(HIRING_PLANS.map((p) => p.key)).toEqual(['FREE', 'HIRING', 'HIRING_PRO'])
    expect(HIRING_PLANS[1].price).toEqual({ MONTH: 150, YEAR: 1500 })
    expect(HIRING_PLANS[2].price).toEqual({ MONTH: 400, YEAR: 4000 })
  })
  it('gates each feature at its plan and includes everything below', () => {
    expect(planFor('applicant_tracker')).toBe('HIRING')
    expect(planAllows('FREE', 'applicant_tracker')).toBe(false)
    expect(planAllows('HIRING', 'applicant_tracker')).toBe(true)
    expect(planAllows('HIRING_PRO', 'post_jobs')).toBe(true)
    expect(planAllows('HIRING', 'pay_data')).toBe(false)
    // Reading an employer's own career site is free on every plan, never sold.
    for (const p of ['FREE', 'HIRING', 'HIRING_PRO'] as const) expect(planAllows(p, 'career_site_jobs')).toBe(true)
    expect(HIRING_PLANS.map((p) => p.blurb).join(' ')).not.toMatch(/job system/i)
    expect(featuresOf('HIRING_PRO')).toHaveLength(18)
    expect(upgradesFrom('HIRING').map((p) => p.key)).toEqual(['HIRING_PRO'])
  })
  it('applies the member rate only to members, capped at 50%', () => {
    expect(priceFor('FREE', 'MONTH', { member: true, memberDiscountPct: 20 })).toBeNull()
    expect(priceFor('HIRING', 'MONTH', { member: true, memberDiscountPct: 20 })).toEqual({ list: 150, pays: 120, discountPct: 20 })
    expect(priceFor('HIRING', 'MONTH', { member: false, memberDiscountPct: 20 })).toEqual({ list: 150, pays: 150, discountPct: 0 })
    expect(priceFor('HIRING_PRO', 'YEAR', { member: true, memberDiscountPct: 90 })?.discountPct).toBe(50)
    expect(cleanDiscount('abc')).toBe(0)
    expect(yearlySaving('HIRING')).toBe(300)
  })
  it('keeps outplacement per seat, 10% off on Hiring Pro only', () => {
    expect(seatPrice(895, 'HIRING')).toBe(895)
    expect(seatPrice(895, 'HIRING_PRO')).toBe(806)
    expect(seatPrice(7450, 'HIRING_PRO')).toBe(6705)
  })
})
