import { describe, expect, it } from 'vitest'
import { metroTown, programsByMetro, rankPlaces, MIN_OPEN, type PlannerPlace } from '@/lib/relocate/planner'
import { RELOCATE_PROGRAMS, type RelocateProgram } from '@/lib/relocate/programs'
import { METROS } from '@/lib/jobs/metro-region'

const place = (o: Partial<PlannerPlace>): PlannerPlace => ({
  cbsa: o.cbsa ?? 'x', name: 'Somewhere, NC', st: 'NC', states: ['NC'], you: 20, them: null, buys: 0, rentPct: 0, homePct: 0,
  program: null, near: false, searchValue: 'Somewhere, NC|NC', added: false, ...o,
})

describe('metroTown', () => {
  it('takes the main town and first state of a metro name', () => {
    expect(metroTown('Charlotte-Concord-Gastonia, NC-SC')).toEqual({ city: 'Charlotte', st: 'NC', states: ['NC', 'SC'] })
    expect(metroTown('Louisville/Jefferson County, KY-IN').city).toBe('Louisville')
    expect(metroTown('Boston-Cambridge-Newton, MA-NH Metro Area').city).toBe('Boston')
  })
  it('keeps a hyphenated town whole', () => {
    expect(metroTown('Winston-Salem, NC').city).toBe('Winston-Salem')
  })
  it('names a real town for every covered metro', () => {
    for (const m of METROS) expect(metroTown(m.name).st, m.name).toMatch(/^[A-Z]{2}$/)
  })
})

describe('programsByMetro', () => {
  const cbsaOf = new Map(METROS.flatMap((m) => m.counties.map((f) => [f, m.cbsa] as const)))
  const byMetro = programsByMetro(RELOCATE_PROGRAMS, (f) => cbsaOf.get(f))
  it('keeps programs a job seeker can use: open or recruiting, for a local job or anyone', () => {
    const louisville = METROS.find((m) => m.name.startsWith('Louisville'))!
    expect(byMetro.get(louisville.cbsa)?.program).toBe('Live in Lou')
  })
  it('leaves out remote-only, moving-back-only and closed programs', () => {
    const slugs = new Set([...byMetro.values()].map((p) => p.slug))
    for (const p of RELOCATE_PROGRAMS) {
      if (!slugs.has(p.slug)) continue
      expect(p.status === 'open' || p.status === 'active', p.slug).toBe(true)
      expect(p.tracks.some((t) => t === 'local_job' || t === 'everyone'), p.slug).toBe(true)
    }
  })
  it('prefers a cash program over a no-cash one in the same metro', () => {
    const base = RELOCATE_PROGRAMS.find((p) => p.slug === 'louisville-ky')!
    const cash: RelocateProgram = { ...base, slug: 'cash-lou', program: 'Cash Lou', cash: 2_000, value: 2_000, tracks: ['local_job'], status: 'open' }
    const m = programsByMetro([base, cash], (f) => cbsaOf.get(f))
    expect([...m.values()][0].program).toBe('Cash Lou')
  })
})

describe('rankPlaces', () => {
  it('leaves out places with too few openings for the member', () => {
    expect(rankPlaces([place({ you: MIN_OPEN - 1 })], 'both', false)).toEqual([])
  })
  it('ranks by openings on Most jobs, by what pay buys on Costs less', () => {
    const a = place({ cbsa: 'a', you: 100, buys: 2 })
    const b = place({ cbsa: 'b', you: 30, buys: 25 })
    expect(rankPlaces([a, b], 'jobs', false).map((p) => p.cbsa)).toEqual(['a', 'b'])
    expect(rankPlaces([a, b], 'cost', false).map((p) => p.cbsa)).toEqual(['b', 'a'])
  })
  it('lists only places with a program on Pays you to move, cash first', () => {
    const prog = { slug: 's', program: 'P', offer: 'o', who: 'w', cash: null }
    const none = place({ cbsa: 'none', you: 200 })
    const perks = place({ cbsa: 'perks', you: 50, program: prog })
    const cash = place({ cbsa: 'cash', you: 10, program: { ...prog, cash: 1000 } })
    expect(rankPlaces([none, perks, cash], 'pays', false).map((p) => p.cbsa)).toEqual(['cash', 'perks'])
  })
  it('lifts places that fit the partner too when ranking for both', () => {
    const a = place({ cbsa: 'a', you: 40, them: 2 })
    const b = place({ cbsa: 'b', you: 35, them: 400 })
    expect(rankPlaces([a, b], 'both', false)[0].cbsa).toBe('a')
    expect(rankPlaces([a, b], 'both', true)[0].cbsa).toBe('b')
  })
  it('applies the switches', () => {
    const near = place({ cbsa: 'near', near: true, rentPct: 10 })
    const cheap = place({ cbsa: 'cheap', rentPct: -20 })
    expect(rankPlaces([near, cheap], 'both', false, { near: true }).map((p) => p.cbsa)).toEqual(['near'])
    expect(rankPlaces([near, cheap], 'both', false, { rentLower: true }).map((p) => p.cbsa)).toEqual(['cheap'])
  })
})
