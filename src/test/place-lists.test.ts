import { describe, expect, it } from 'vitest'
import type { MetroStat } from '@/lib/rankings/metro-places'
import type { PlaceProgram } from '@/lib/workforce/peer-compare'
import { PLACE_LISTS, placeListBySlug, rankMetric, rankProgramPlaces } from '@/lib/rankings/place-lists'

const pp = (over: Partial<PlaceProgram>): PlaceProgram => ({
  scope: 'metro', state: 'KY', cbsa: '31140', category: 'AI_FUNDING', name: 'Fund', sponsor: 'City', sponsorType: 'CITY', gives: null, dollars: null,
  whiteCollar: null, status: 'ACTIVE', url: 'https://example.gov', checked: '2026-12-19', verified: true, notes: null, ...over,
})

describe('place rankings', () => {
  it('has distinct slugs', () => {
    expect(new Set(PLACE_LISTS.map((l) => l.slug)).size).toBe(PLACE_LISTS.length)
  })

  it('ranks funding by money named and skips ended programs and other categories', () => {
    const l = placeListBySlug('places-funding-ai-innovation')!
    if (l.kind !== 'programs') throw new Error('kind')
    const { metros, states } = rankProgramPlaces(l, [
      pp({ cbsa: 'A', name: 'a1', dollars: 1e6 }), pp({ cbsa: 'A', name: 'a2', dollars: 1e6 }),
      pp({ cbsa: 'B', name: 'b1', dollars: 5e7 }), pp({ cbsa: 'C', name: 'c1', status: 'ENDED', dollars: 9e9 }),
      pp({ cbsa: 'D', name: 'd1', category: 'SMALL_BUSINESS', dollars: 9e9 }), pp({ scope: 'state', cbsa: null, state: 'TN', name: 't1' }),
    ], (c) => `Metro ${c}`)
    expect(metros.map((r) => r.key)).toEqual(['B', 'A'])
    expect(states.map((r) => r.place)).toEqual(['Tennessee'])
  })

  it('lists only sponsored white-collar AI training, never college or trades programs', () => {
    const l = placeListBySlug('places-sponsoring-white-collar-ai-retraining')!
    if (l.kind !== 'programs') throw new Error('kind')
    const { metros } = rankProgramPlaces(l, [
      pp({ category: 'AI_RETRAINING', name: 'college', sponsorType: 'COLLEGE', whiteCollar: true }),
      pp({ category: 'AI_RETRAINING', name: 'trades', sponsorType: 'EMPLOYER', whiteCollar: false }),
      pp({ category: 'AI_RETRAINING', name: 'office', sponsorType: 'FOUNDATION', whiteCollar: true }),
    ], () => null)
    expect(metros[0].programs.map((p) => p.name)).toEqual(['office'])
  })

  it('lists only declining metros, steepest first', () => {
    const l = placeListBySlug('cities-losing-white-collar-jobs')!
    if (l.kind !== 'metric') throw new Error('kind')
    const m = (cbsa: string, wcGrowth: number | null) => ({ cbsa, name: cbsa, states: 'KY', population: 500_000, openings: 500, wcGrowth, wcWorkers: 1 }) as unknown as MetroStat
    expect(rankMetric(l, [m('a', -0.01), m('b', 0.02), m('c', -0.05), m('d', null)]).map((r) => r.cbsa)).toEqual(['c', 'a'])
  })
})
