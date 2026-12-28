import { describe, expect, it } from 'vitest'
import { areaWageHistory, normCounty } from './county-wage-history'
import board from './data/board-wage-history.json'

// KentuckianaWorks' seven Kentucky counties, built county by county, must equal the board file's own figure for the same
// counties (KY-247): the two builds sum the same way.
const KENTUCKIANA = [{ state: 'KY', counties: ['jefferson', 'bullitt', 'henry', 'oldham', 'shelby', 'spencer', 'trimble'] }]

describe('areaWageHistory', () => {
  it('matches the workforce board file for the same counties', async () => {
    const h = await areaWageHistory(KENTUCKIANA)
    const b = (board as unknown as { boards: Record<string, { s: Record<string, { e: (number | null)[]; p: (number | null)[] }> }> }).boards['KY-247']
    expect(h).not.toBeNull()
    expect(h!.counties).toBe(7)
    expect(h!.missing).toEqual([])
    expect(h!.series['10'].e).toEqual(b.s['10'].e)
    expect(h!.series['10'].p).toEqual(b.s['10'].p)
  })

  it('takes One Louisville’s 12 counties by FIPS across two states', async () => {
    const fips = ['21111', '21029', '21093', '21103', '21163', '21179', '21185', '21211', '21215', '18019', '18043', '18061']
    const h = await areaWageHistory({ fips })
    expect(h!.counties).toBe(12)
    expect(h!.series['10'].n.at(-1)).toBe(12)
  })

  it('names counties it does not hold instead of counting them as zero', async () => {
    const h = await areaWageHistory([{ state: 'KY', counties: ['Jefferson County', 'Fayette'] }])
    expect(h!.counties).toBe(1)
    expect(h!.missing).toEqual(['Fayette, KY'])
    expect(await areaWageHistory([{ state: 'OH', counties: ['hamilton'] }])).toBeNull()
  })

  it('normalizes county names the way the board build does', () => {
    expect(normCounty('St. Louis County')).toBe('stlouis')
    expect(normCounty('jefferson')).toBe('jefferson')
  })
})
