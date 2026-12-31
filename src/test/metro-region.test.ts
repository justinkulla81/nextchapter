import { describe, expect, it } from 'vitest'
import { METROS, metroByCbsa, metroFeedRegion, metroPlace, splitByMetro } from '@/lib/jobs/metro-region'
import { metroBoards, metroStates, principalCity } from '@/lib/jobs/metro-boards'

describe('metro regions', () => {
  it('covers the top 100 metros and the ranked places, Louisville included', () => {
    expect(METROS.length).toBeGreaterThanOrEqual(150)
    expect(METROS.filter((m) => m.why.includes('top100')).length).toBe(100)
    expect(metroByCbsa('31140')?.counties).toContain('21111')
    for (const m of METROS) expect(m.degreeOpenings).toBeGreaterThan(0)
  })

  it('places a job location in its metro by county', () => {
    expect(metroPlace('Columbus, OH')?.cbsa).toBe('18140')
    expect(metroPlace('Raleigh, NC, United States')?.cbsa).toBe('39580')
    expect(metroPlace('Remote')).toBeNull()
    const r = metroFeedRegion('18140')
    expect(r.inRegion('Columbus, OH')).toBe(true)
    expect(r.inRegion('Raleigh, NC')).toBe(false)
    expect(r.place('Columbus, OH')).toEqual({ city: 'Columbus', state: 'OH' })
  })

  it('splits a national list by metro once', () => {
    const split = splitByMetro([{ l: 'Columbus, OH' }, { l: 'Raleigh, NC' }, { l: 'Nowhere' }], (x) => x.l)
    expect(split.get('18140')?.length).toBe(1)
    expect(split.get('39580')?.length).toBe(1)
    expect([...split.values()].flat().length).toBe(2)
  })

  it('builds a board list from the metro name', () => {
    expect(principalCity({ name: 'Kansas City, MO-KS' })).toEqual({ city: 'Kansas City', state: 'MO' })
    expect(metroStates({ name: 'Kansas City, MO-KS' })).toEqual(['Missouri', 'Kansas'])
    const b = metroBoards('18140')
    expect(b.amazon?.[0]?.cities).toEqual(['Columbus'])
    // NEOGOV is read by the GitHub relay (neogov-relay.ts), not by the feed on the app's servers.
    expect(b.neogov).toEqual([])
    expect(b.phenom ?? []).toEqual([])
  })
})
