import { describe, expect, it } from 'vitest'
import {
  DEMO_GROWTH_PATH, defaultGrowthThreshold, growthPathApplies, growthPathHeadline, growthTaskRef, growthThreshold, readGrowthPath,
} from '@/lib/regions/growth-path'

describe('growth path to Complete', () => {
  it('defaults to 5% of member companies, never fewer than 25', () => {
    expect(defaultGrowthThreshold(980)).toBe(49)
    expect(defaultGrowthThreshold(1000)).toBe(50)
    expect(defaultGrowthThreshold(981)).toBe(50)
    expect(defaultGrowthThreshold(100)).toBe(25)
    expect(defaultGrowthThreshold(0)).toBe(25)
  })

  it('an exact number set for a contract wins', () => {
    expect(growthThreshold(980, readGrowthPath({ growthPath: { threshold: 50 } }))).toBe(50)
    expect(growthThreshold(2000, readGrowthPath({ growthPath: { threshold: 40 } }))).toBe(40)
    expect(growthThreshold(2000, readGrowthPath({ growthPath: { threshold: 'x' } }))).toBe(100)
    expect(growthThreshold(2000, readGrowthPath(null))).toBe(100)
  })

  it('reads reachedAt leniently', () => {
    expect(readGrowthPath({ growthPath: { reachedAt: '2026-12-21T00:00:00Z' } }).reachedAt).toBe('2026-12-21T00:00:00Z')
    expect(readGrowthPath({}).reachedAt).toBeNull()
  })

  it('applies to chambers and economic development organizations only', () => {
    expect(growthPathApplies('CHAMBER')).toBe(true)
    expect(growthPathApplies('ECONOMIC_DEVELOPMENT')).toBe(true)
    expect(growthPathApplies('WORKFORCE_BOARD')).toBe(false)
    expect(growthPathApplies('COLLEGE')).toBe(false)
  })

  it('says where the org stands, and the demo shows 37 of 50', () => {
    expect(growthPathHeadline(DEMO_GROWTH_PATH)).toBe('37 of 50 member employers active · Complete unlocks at 50')
    expect(growthPathHeadline({ active: 61, threshold: 50 })).toBe('50 of 50 member employers active · Complete unlocks at 50')
    expect(growthTaskRef('org1')).toBe('growth-path:org1')
  })
})
