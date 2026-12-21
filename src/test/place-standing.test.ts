import { describe, expect, it } from 'vitest'
import type { MetroStat } from '@/lib/rankings/metro-places'
import type { PlaceProgram } from '@/lib/workforce/peer-compare'
import { metroForCity, metroForCounties, placeStandings } from '@/lib/rankings/place-standing'

const m = (cbsa: string, counties: string[], over: Partial<MetroStat> = {}) => ({ cbsa, name: `M${cbsa}`, states: 'KY', st: 'KY', counties, population: 500_000, openings: 500, wcGrowth: 0.01, layoffsPer1k: 1, aiOpeningExposure: 0.2, aiSectorShare: 0.3, wcWorkers: 1, ...over }) as unknown as MetroStat
const pp = (over: Partial<PlaceProgram>): PlaceProgram => ({
  scope: 'metro', state: 'KY', cbsa: '1', category: 'SMALL_BUSINESS', name: 'Grant', sponsor: null, sponsorType: 'CITY', gives: null, dollars: null,
  whiteCollar: null, status: 'ACTIVE', url: 'https://example.gov', checked: '2026-12-19', verified: true, notes: null, ...over,
})

describe('place standings for a board page', () => {
  it('finds the metro holding most of the board\'s counties, and none for a rural board', () => {
    const metros = [m('1', ['a', 'b', 'c']), m('2', ['d'])]
    expect(metroForCounties(['a', 'b', 'x'], metros)?.cbsa).toBe('1')
    expect(metroForCounties(['x', 'y', 'd'], metros)).toBeNull()
  })

  it('ranks the metro on program and metric lists, and a board outside a metro by its state', () => {
    const metros = [m('1', ['a'], { layoffsPer1k: 5 }), m('2', ['b'], { layoffsPer1k: 9 })]
    const programs = [pp({ cbsa: '1' }), pp({ cbsa: '2', name: 'A' }), pp({ cbsa: '2', name: 'B' }), pp({ scope: 'state', cbsa: null, state: 'TN', name: 'TN grant' })]
    const own = placeStandings({ metro: metros[0], state: 'KY' }, programs, metros, () => null)
    expect(own.find((s) => s.slug === 'places-with-small-business-incentives')).toMatchObject({ rank: 2, of: 2, unit: 'metros' })
    expect(own.find((s) => s.slug === 'cities-hit-hardest-by-white-collar-layoffs')).toMatchObject({ rank: 2, of: 2 })
    expect(own.find((s) => s.slug === 'cities-where-jobs-are-most-at-risk-from-ai')?.detail).toContain('AI exposure')
    const rural = placeStandings({ metro: null, state: 'TN' }, programs, metros, () => null)
    expect(rural.map((s) => [s.slug, s.unit])).toEqual([['places-with-small-business-incentives', 'states']])
  })
})

describe('the metro a job city names', () => {
  const metros = [m('31140', [], { name: 'Louisville/Jefferson County', states: 'KY-IN' }), m('35620', [], { name: 'New York-Newark-Jersey City', states: 'NY-NJ' }), m('41180', [], { name: 'St. Louis', states: 'MO-IL' })]
  it('matches a principal city in one of the metro states', () => {
    expect(metroForCity('Louisville', 'KY', metros)?.cbsa).toBe('31140')
    expect(metroForCity('Newark', 'NJ', metros)?.cbsa).toBe('35620')
    expect(metroForCity('Saint Louis', 'MO', metros)?.cbsa).toBe('41180')
  })
  it('gives no metro for a city in the wrong state or one the title does not name', () => {
    expect(metroForCity('Louisville', 'CO', metros)).toBeNull()
    expect(metroForCity('Hoboken', 'NJ', metros)).toBeNull()
    expect(metroForCity(null, 'KY', metros)).toBeNull()
  })
})

describe('remote-worker programs in the standings', () => {
  it('gives a state its rank on the remote-worker list when the area has no metro program', () => {
    const out = placeStandings({ metro: null, state: 'WV' }, [], [], () => null, [], () => null)
    const r = out.find((x) => x.slug === 'places-recruiting-remote-workers-to-move-there')
    expect(r?.unit).toBe('states')
    expect(r?.detail).toMatch(/Ascend WV/)
  })
})
