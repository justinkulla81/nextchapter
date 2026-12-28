import { describe, expect, it } from 'vitest'
import { HIRING_PLANS, featuresOf, outplacementDiscountPct, planAllows, planFor, priceFor, readPlan, seatPrice, upgradesFrom, yearlySaving, cleanDiscount } from './hiring-plans'

describe('employer plans', () => {
  it('has the owner-confirmed plans (2026-12-21): one hiring plan, Outplacement, Learning and development, Enterprise', () => {
    expect(HIRING_PLANS.map((p) => p.key)).toEqual(['FREE', 'HIRING', 'OUTPLACEMENT', 'LEARNING', 'ENTERPRISE'])
    expect(HIRING_PLANS.find((p) => p.key === 'HIRING')!.price).toEqual({ MONTH: 150, YEAR: 1500 })
    // No invented prices: Outplacement is per person, the other two are agreed with NextChapter.
    expect(HIRING_PLANS.filter((p) => p.price).map((p) => p.key)).toEqual(['HIRING'])
    expect(HIRING_PLANS.find((p) => p.key === 'OUTPLACEMENT')!.pricing).toBe('per_seat')
    expect(HIRING_PLANS.filter((p) => p.pricing === 'ask').map((p) => p.key)).toEqual(['LEARNING', 'ENTERPRISE'])
  })
  it('reads the old Hiring Pro value as Hiring', () => {
    expect(readPlan('HIRING_PRO')).toBe('HIRING')
    expect(readPlan('ENTERPRISE')).toBe('ENTERPRISE')
    expect(readPlan('nonsense')).toBeNull()
  })
  it('folds every Hiring Pro feature into Hiring', () => {
    for (const f of ['shared_people', 'featured_jobs', 'applicant_tracker', 'talent_search', 'hiring_report', 'multi_location', 'pay_data', 'branded_careers', 'relocation_incentives'] as const) {
      expect(planFor(f)).toBe('HIRING')
      expect(planAllows('HIRING', f)).toBe(true)
      expect(planAllows('ENTERPRISE', f)).toBe(true)
      expect(planAllows('OUTPLACEMENT', f)).toBe(false)
      expect(planAllows('LEARNING', f)).toBe(false)
    }
  })
  it('gates outplacement on Outplacement or Enterprise, and learning on Learning and development or Enterprise', () => {
    expect(planAllows('OUTPLACEMENT', 'compliance_pack')).toBe(true)
    expect(planAllows('ENTERPRISE', 'outplacement_seats')).toBe(true)
    expect(planAllows('HIRING', 'outplacement_seats')).toBe(false)
    expect(planAllows('LEARNING', 'ai_skills_training')).toBe(true)
    expect(planAllows('ENTERPRISE', 'skills_gap')).toBe(true)
    expect(planAllows('OUTPLACEMENT', 'ai_skills_training')).toBe(false)
    expect(planAllows('FREE', 'applicant_tracker')).toBe(false)
  })
  it('gives every plan Free, and Enterprise the union of the three paid plans', () => {
    for (const p of HIRING_PLANS) {
      expect(planAllows(p.key, 'post_jobs')).toBe(true)
      expect(planAllows(p.key, 'career_site_jobs')).toBe(true)
    }
    const union = new Set([...featuresOf('HIRING'), ...featuresOf('OUTPLACEMENT'), ...featuresOf('LEARNING')])
    expect(new Set(featuresOf('ENTERPRISE'))).toEqual(union)
    expect(HIRING_PLANS.map((p) => p.blurb).join(' ')).not.toMatch(/job system/i)
  })
  it('offers upgrades that keep what a company has', () => {
    expect(upgradesFrom('FREE').map((p) => p.key)).toEqual(['HIRING', 'OUTPLACEMENT', 'LEARNING', 'ENTERPRISE'])
    expect(upgradesFrom('HIRING').map((p) => p.key)).toEqual(['ENTERPRISE'])
    expect(upgradesFrom('LEARNING').map((p) => p.key)).toEqual(['ENTERPRISE'])
    expect(upgradesFrom('ENTERPRISE')).toEqual([])
  })
  it('applies the member rate to Hiring only, for members, capped at 50%', () => {
    expect(priceFor('FREE', 'MONTH', { member: true, memberDiscountPct: 20 })).toBeNull()
    expect(priceFor('ENTERPRISE', 'MONTH', { member: true, memberDiscountPct: 20 })).toBeNull()
    expect(priceFor('HIRING', 'MONTH', { member: true, memberDiscountPct: 20 })).toEqual({ list: 150, pays: 120, discountPct: 20 })
    expect(priceFor('HIRING', 'MONTH', { member: false, memberDiscountPct: 20 })).toEqual({ list: 150, pays: 150, discountPct: 0 })
    expect(priceFor('HIRING', 'YEAR', { member: true, memberDiscountPct: 90 })?.discountPct).toBe(50)
    expect(cleanDiscount('abc')).toBe(0)
    expect(yearlySaving('HIRING')).toBe(300)
  })
  it('prices outplacement per person with volume discounts of 10% at 25 seats, 18% at 100, 25% at 250', () => {
    expect(outplacementDiscountPct(24)).toBe(0)
    expect(outplacementDiscountPct(25)).toBe(10)
    expect(outplacementDiscountPct(100)).toBe(18)
    expect(outplacementDiscountPct(250)).toBe(25)
    expect(seatPrice(895)).toBe(895)
    expect(seatPrice(895, 25)).toBe(806)
    expect(seatPrice(7450, 250)).toBe(5588)
  })
})
