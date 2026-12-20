import { describe, expect, it } from 'vitest'
import type { MetroStat } from '@/lib/rankings/metro-places'
import type { PlaceProgram } from '@/lib/workforce/peer-compare'
import { PLACE_LISTS, placeListBySlug, rankEmployerPlaces, rankMetric, rankProgramPlaces, rankRemotePlaces, remoteWorkerPrograms } from '@/lib/rankings/place-lists'
import type { RelocateProgram } from '@/lib/relocate/programs'
import employersFile from '@/lib/rankings/data/new-grad-employers.json'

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

describe('where the employers hiring new graduates are based', () => {
  const e = (name: string, openings: number, hqState: string, cbsa: string | null) => ({ name, openings, noExperience: 0, hqCity: 'X', hqState, cbsa, metro: cbsa ? `M${cbsa}` : null, source: null, companyId: name, companyKey: name.toLowerCase() })
  it('ranks metros and states by employers there, then openings, and lists the employers biggest first', () => {
    const { metros, states } = rankEmployerPlaces([e('A', 100, 'VA', '47900'), e('B', 300, 'MD', '47900'), e('C', 900, 'WA', '42660'), e('D', 70, 'NY', null)])
    expect(metros.map((r) => [r.key, r.count, r.openings])).toEqual([['47900', 2, 400], ['42660', 1, 900]])
    expect(metros[0].employers.map((x) => x.name)).toEqual(['B', 'A'])
    expect(states.map((r) => r.key)).toEqual(['WA', 'MD', 'VA', 'NY'])
  })
  it('is one of the place lists, and the bundled snapshot places every employer in a state', () => {
    expect(placeListBySlug('cities-where-employers-hiring-new-graduates-are-based')?.kind).toBe('employers')
    const file = employersFile as { employers: { hqState: string; openings: number }[]; minOpenings: number }
    expect(file.employers.length).toBeGreaterThan(200)
    for (const x of file.employers) {
      expect(x.hqState).toMatch(/^[A-Z]{2}$/)
      expect(x.openings).toBeGreaterThanOrEqual(file.minOpenings)
    }
  })
})

describe('places recruiting remote workers', () => {
  const p = (slug: string, st: string, cash: number | null, over: Partial<RelocateProgram> = {}) => ({ slug, place: slug, st, city: slug, program: `P ${slug}`, sponsor: null, cash, value: null, pays: '', tracks: ['remote'], eligibility: '', status: 'open', url: '', checked: '2026-12-10', ...over }) as RelocateProgram
  it('keeps live remote-track programs only', () => {
    const xs = [p('a', 'WV', 12000), p('b', 'WV', 5000, { status: 'closed' }), p('c', 'KS', 15000, { tracks: ['local_job'] })]
    expect(remoteWorkerPrograms(xs).map((x) => x.slug)).toEqual(['a'])
    expect(remoteWorkerPrograms().length).toBeGreaterThan(30)
  })
  it('ranks states by programs then top cash, and metros only where the snapshot names one', () => {
    const xs = [p('tulsa', 'OK', 10000), p('morgantown', 'WV', 12000), p('elkins', 'WV', 12000), p('topeka', 'KS', 15000)]
    const { metros, states } = rankRemotePlaces(xs, (slug) => (slug === 'tulsa' ? { cbsa: '46140', name: 'Tulsa, OK' } : slug === 'morgantown' ? { cbsa: '34060', name: 'Morgantown, WV' } : null))
    expect(states.map((r) => [r.key, r.count])).toEqual([['WV', 2], ['KS', 1], ['OK', 1]])
    expect(metros.map((r) => r.key)).toEqual(['34060', '46140'])
  })
})
