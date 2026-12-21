import { describe, expect, it } from 'vitest'
import type { RelocateProgram } from '@/lib/relocate/programs'
import { remoteProgramsFor } from '@/lib/relocate/near'

const p = (slug: string, st: string, cash: number | null, fips?: string) => ({ slug, place: slug, st, city: slug, fips, program: `P ${slug}`, sponsor: null, cash, value: null, pays: '', tracks: ['remote'], eligibility: '', status: 'open', url: '', checked: '2026-12-10' }) as RelocateProgram

describe('remote-worker programs for a city page', () => {
  const programs = [p('avon', 'IN', 6000), p('muncie', 'IN', 5000), p('terre-haute', 'IN', 7500), p('tulsa', 'OK', 10000), p('elkins', 'WV', 12000, '54083')]
  const areas = [{ slug: 'avon', counties: ['18097', '18063'] }, { slug: 'muncie', counties: ['18035'] }, { slug: 'terre-haute', counties: ['18167'] }]
  it('puts programs whose area holds the county first, and the rest of the state after, by cash', () => {
    const r = remoteProgramsFor({ state: 'IN', fips: '18097' }, programs, areas)
    expect(r.here.map((x) => x.slug)).toEqual(['avon'])
    expect(r.inState.map((x) => x.slug)).toEqual(['terre-haute', 'muncie'])
  })
  it('takes every county of a metro, for a job page', () => {
    expect(remoteProgramsFor({ state: 'IN', fips: ['18063', '18057'] }, programs, areas).here.map((x) => x.slug)).toEqual(['avon'])
    expect(remoteProgramsFor({ state: 'IN', fips: [] }, programs, areas).here).toEqual([])
  })
  it('falls back to a program county code before the snapshot carries counties, and has nothing in other states', () => {
    expect(remoteProgramsFor({ state: 'WV', fips: '54083' }, programs, []).here.map((x) => x.slug)).toEqual(['elkins'])
    expect(remoteProgramsFor({ state: 'TX', fips: '48453' }, programs, areas)).toEqual({ here: [], inState: [] })
  })
})
