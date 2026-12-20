import { describe, expect, it } from 'vitest'
import { homeLabel, metroTown, moveMonthLabel, newestByMetro, programsByMetro, rankPlaces, standOutOf, MIN_OPEN, type PlannerPlace } from '@/lib/relocate/planner'
import { fromAwayDrafts, moveMonthOptions, noteMailto } from '@/lib/relocate/from-away'
import { isAwayFrom } from '@/lib/relocate/from-away-server'
import { readSearchExpansion } from '@/lib/profile/search-expansion'
import { RELOCATE_PROGRAMS, type RelocateProgram } from '@/lib/relocate/programs'
import { METROS } from '@/lib/jobs/metro-region'

const place = (o: Partial<PlannerPlace>): PlannerPlace => ({
  cbsa: o.cbsa ?? 'x', name: 'Somewhere, NC', st: 'NC', states: ['NC'], you: 20, them: null, buys: 0, rentPct: 0, homePct: 0,
  program: null, near: false, searchValue: 'Somewhere, NC|NC', added: false, strong: 0, sampled: 0, employer: null, perOpening: null, ...o,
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
  it('ranks by what pay buys on Costs less', () => {
    const a = place({ cbsa: 'a', you: 100, buys: 2 })
    const b = place({ cbsa: 'b', you: 30, buys: 25 })
    expect(rankPlaces([a, b], 'cost', false).map((p) => p.cbsa)).toEqual(['b', 'a'])
  })
  it('ranks Where you would stand out by the share that fits strongly, then by fewer people per opening', () => {
    const big = place({ cbsa: 'big', you: 900, strong: 3, sampled: 25 })
    const fit = place({ cbsa: 'fit', you: 30, strong: 12, sampled: 25 })
    const crowded = place({ cbsa: 'crowded', you: 30, strong: 12, sampled: 25, perOpening: 5000 })
    const none = place({ cbsa: 'none', you: 30, strong: 0, sampled: 25 })
    const thin = place({ cbsa: 'thin', you: 30, strong: 3, sampled: 3 })
    expect(rankPlaces([big, fit, crowded, none, thin], 'standout', false).map((p) => p.cbsa)).toEqual(['fit', 'crowded', 'big'])
  })
  it('lifts places where more openings fit strongly on Best for you', () => {
    const a = place({ cbsa: 'a', you: 40, strong: 1, sampled: 25 })
    const b = place({ cbsa: 'b', you: 40, strong: 20, sampled: 25 })
    expect(rankPlaces([a, b], 'both', false)[0].cbsa).toBe('b')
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

describe('stand-out', () => {
  const row = (title: string, location: string, day: number, companyName = 'Acme') => ({ title, location, companyName, postedAt: new Date(Date.UTC(2026, 11, day)), createdAt: new Date(Date.UTC(2026, 0, 1)) })
  it('keeps the newest openings for the role in each metro', () => {
    const rows = [row('Ops Director', 'Louisville, KY', 1), row('Ops Director', 'Louisville, KY', 9), row('Nurse', 'Louisville, KY', 5), row('Ops Director', 'Nowhere', 3)]
    const by = newestByMetro(rows, (t) => /ops/i.test(t), (l) => (l?.startsWith('Louisville') ? '31140' : null), 1)
    expect([...by.keys()]).toEqual(['31140'])
    expect(by.get('31140')!.map((r) => r.postedAt!.getUTCDate())).toEqual([9])
  })
  it('counts strong fits and names the employer with the most of them, never a hidden one', () => {
    const sample = [row('a', 'x', 1, 'Humana'), row('b', 'x', 2, 'Confidential'), row('c', 'x', 3, 'Confidential'), row('d', 'x', 4, 'Ford'), row('e', 'x', 5, 'Humana')]
    expect(standOutOf(sample, (r) => r.title !== 'd')).toEqual({ strong: 4, sampled: 5, employer: 'Humana' })
    expect(standOutOf(sample, () => false)).toEqual({ strong: 0, sampled: 5, employer: null })
  })
})

describe('applying from out of town', () => {
  it('names the city and the move month, and never invents a date', () => {
    const d = fromAwayDrafts('Louisville', 'KY', '2027-03', { title: 'Director of Operations' })
    expect(d.address).toBe('Louisville, KY (relocating March 2027)')
    expect(d.relocate).toContain('in March 2027')
    expect(d.note).toContain('the Director of Operations role')
    const none = fromAwayDrafts('Louisville', 'KY', null, null)
    expect(none.address).toBe('Louisville, KY (relocating)')
    expect(none.within50).not.toMatch(/\d{4}/)
  })
  it('reads the move month only in YYYY-MM form', () => {
    expect(moveMonthLabel('2027-03')).toBe('March 2027')
    expect(moveMonthLabel('2027-13')).toBeNull()
    expect(readSearchExpansion({ moveBy: '2027-03' }).moveBy).toBe('2027-03')
    expect(readSearchExpansion({ moveBy: 'soon' }).moveBy).toBeUndefined()
  })
  it('offers the next twelve months', () => {
    const o = moveMonthOptions(new Date(Date.UTC(2026, 11, 20)))
    expect(o).toHaveLength(12)
    expect(o[0]).toEqual({ value: '2027-01', label: 'January 2027' })
  })
  it('builds a compose link the member sends themselves', () => {
    expect(noteMailto('a@example.com', { title: 'X' }, 'Hi there')).toBe('mailto:a%40example.com?subject=My%20application%20for%20X&body=Hi%20there')
  })
  it('is away in another metro, or another state when a metro is unknown', () => {
    expect(isAwayFrom({ cbsa: '14460', st: 'MA' }, { cbsa: '31140', st: 'KY' })).toBe(true)
    expect(isAwayFrom({ cbsa: '14460', st: 'MA' }, { cbsa: '14460', st: 'NH' })).toBe(false)
    expect(isAwayFrom({ cbsa: null, st: 'MA' }, { cbsa: null, st: 'MA' })).toBe(false)
    expect(isAwayFrom({ cbsa: null, st: null }, { cbsa: '31140', st: 'KY' })).toBe(false)
  })
})

describe('homeLabel', () => {
  it('names a metro by its main town and state, a state by its name', () => {
    expect(homeLabel('Boston-Cambridge-Newton, MA-NH', true)).toBe('Boston, MA')
    expect(homeLabel('Louisville/Jefferson County, KY-IN Metro Area', true)).toBe('Louisville, KY')
    expect(homeLabel('Vermont', false)).toBe('Vermont')
  })
})
