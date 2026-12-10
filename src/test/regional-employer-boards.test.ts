import { describe, expect, it } from 'vitest'
import { inRegion, regionPlace, REGIONAL_ORACLE_BOARDS, REGIONAL_UKG_BOARDS, REGIONAL_WORKDAY_BOARDS } from '@/lib/jobs/regional-employer-boards'

describe('regionPlace', () => {
  it('names the town and state stored on the row', () => {
    expect(regionPlace('USA-KY-Louisville')).toEqual({ city: 'Louisville', state: 'KY' })
    expect(regionPlace('LaGrange-KY')).toEqual({ city: 'La Grange', state: 'KY' })
    expect(regionPlace('Jeffersonville-IN')).toEqual({ city: 'Jeffersonville', state: 'IN' })
    expect(regionPlace('KY - Shepherdsville')).toEqual({ city: 'Shepherdsville', state: 'KY' })
    expect(regionPlace('Louisville')).toEqual({ city: 'Louisville', state: 'KY' })
    expect(regionPlace('Lexington, KY')).toBeNull()
  })
})

describe('inRegion (Louisville, 9 Kentucky and 3 Indiana counties)', () => {
  it('takes the ways job systems write a Louisville-area place', () => {
    for (const loc of ['Louisville, KY', 'USA-KY-Louisville', 'Kentucky-Louisville', 'US - Louisville, KY', 'Louisville, Kentucky, United States', 'Louisville',
      'Elizabethtown, KY', 'Shelbyville, Kentucky', 'Bardstown, KY 40004', 'Jeffersonville, IN', 'New Albany, Indiana', 'Corydon, IN', 'Fort Knox, KY']) {
      expect(inRegion(loc), loc).toBe(true)
    }
  })

  it('leaves out other states and towns outside the region', () => {
    for (const loc of ['Louisville, CO', 'Louisville, OH', 'Louisville, Tennessee', 'Lexington, KY', 'Georgetown, KY', 'Clarksville, TN', 'Indianapolis, IN',
      'Remote', 'United States', '3 Locations', '', null, undefined]) {
      expect(inRegion(loc), String(loc)).toBe(false)
    }
  })
})

describe('regional boards', () => {
  it('lists each board once', () => {
    const keys = [
      ...REGIONAL_WORKDAY_BOARDS.map((b) => `${b.host}/${b.site}`),
      ...REGIONAL_UKG_BOARDS.map((b) => `${b.host}/${b.tenant}`),
      ...REGIONAL_ORACLE_BOARDS.map((b) => `${b.host}/${b.site}`),
    ]
    expect(new Set(keys).size).toBe(keys.length)
  })

  it('reads a national Workday board only for its local jobs, and never falls back to a local place for one', () => {
    for (const b of REGIONAL_WORKDAY_BOARDS) {
      if (b.searchText) expect(b.place, b.employer).toBe('United States')
      else expect(inRegion(b.place), b.employer).toBe(true)
    }
  })
})
