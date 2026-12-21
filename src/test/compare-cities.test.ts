import { describe, expect, it } from 'vitest'
import { COMPARE_MARKETS, compareCities, comparePath, judge, metroCity, metroSlug, parsePair, tally, verdictLine, type CityFacts } from '@/lib/places/compare-cities'
import metroFile from '@/lib/workforce/data/metro-compare.json'

const louisville: CityFacts = {
  cbsa: '31140', city: 'Louisville', state: 'KY', metroName: 'Louisville/Jefferson County, KY-IN',
  rpp: 93.1, home: 248_700, rent: 1116, payMed: 89_140, payAfter: 73_245, openingsPer1k: 6.7, layoffsPer1k: 1.4, longCommute: 0.31,
  unemployment: { rate: 4.8, period: '2026-10' },
}
const dallas: CityFacts = {
  cbsa: '19100', city: 'Dallas', state: 'TX', metroName: 'Dallas-Fort Worth-Arlington, TX',
  rpp: 103.1, home: 359_500, rent: 1614, payMed: 111_010, payAfter: 83_716, openingsPer1k: 3.2, layoffsPer1k: 5.4, longCommute: 0.45,
  unemployment: { rate: 4.1, period: '2026-10' },
}

describe('compareCities', () => {
  const rows = compareCities(louisville, dallas)
  const w = (k: string) => rows.find((r) => r.key === k)?.winner
  it('calls each row honestly, losses included', () => {
    expect(w('cost')).toBe('a')
    expect(w('home')).toBe('a')
    expect(w('rent')).toBe('a')
    expect(w('openings')).toBe('a')
    expect(w('layoffs')).toBe('a')
    expect(w('commute')).toBe('a')
    expect(w('pay')).toBe('b')
    expect(w('pay-after')).toBe('b')
    expect(w('unemployment')).toBe('b')
  })
  it('names a source for every row', () => {
    expect(rows.every((r) => r.source.length > 10)).toBe(true)
  })
  it('a missing figure decides nothing', () => {
    const r = compareCities({ ...louisville, layoffsPer1k: null }, dallas).find((x) => x.key === 'layoffs')
    expect(r).toMatchObject({ a: null, winner: null })
  })
  it('says who is ahead and what the other city wins on', () => {
    expect(tally(rows)).toEqual({ a: 6, b: 3, even: 0, judged: 9 })
    expect(verdictLine(louisville, dallas, rows)).toBe('Louisville wins on cost of living, home value, rent, open jobs per 1,000 workers, layoffs per 1,000 workers and commute. Dallas wins on white-collar pay, pay left after housing and unemployment. Louisville comes out ahead on 6 of 9 measures.')
    // Louisville's wins come first even when the other city wins more.
    const flip = compareCities({ ...louisville, rpp: 110, home: 400_000, rent: 1800 }, dallas)
    expect(verdictLine(louisville, dallas, flip)).toMatch(/^Louisville wins on open jobs per 1,000 workers, layoffs per 1,000 workers and commute\. Dallas wins on cost of living, home value, rent, /)
  })
  it('a small gap is even', () => {
    expect(judge(100, 102, { higherIsBetter: true, tol: 0.03, relative: true })).toBe('even')
    expect(judge(4.1, 4.3, { higherIsBetter: false, tol: 0.3, relative: false })).toBe('even')
    expect(judge(null, 1, { higherIsBetter: true, tol: 0, relative: false })).toBeNull()
  })
})

describe('addresses', () => {
  it('slugs metros by their first city and state', () => {
    expect(metroSlug('Louisville/Jefferson County, KY-IN')).toBe('louisville-ky')
    expect(metroSlug('Washington-Arlington-Alexandria, DC-VA-MD-WV Metro Area')).toBe('washington-dc')
    expect(metroSlug('Nashville-Davidson--Murfreesboro--Franklin, TN')).toBe('nashville-tn')
    expect(metroCity('Cincinnati, OH-KY-IN')).toEqual({ city: 'Cincinnati', state: 'OH' })
  })
  it('parses pairs and refuses anything else', () => {
    expect(parsePair('louisville-ky-vs-dallas-tx')).toEqual(['louisville-ky', 'dallas-tx'])
    expect(parsePair('louisville-ky-vs-louisville-ky')).toBeNull()
    expect(parsePair('louisville')).toBeNull()
    expect(comparePath('louisville-ky', 'denver-co')).toBe('/rankings/places/compare/louisville-ky-vs-denver-co')
  })
  it('every published market is a metro with a unique slug', () => {
    const metros = (metroFile as { metros: { c: string; n: string }[] }).metros
    const slugs = new Map<string, number>()
    for (const m of metros) slugs.set(metroSlug(m.n), (slugs.get(metroSlug(m.n)) ?? 0) + 1)
    for (const c of ['31140', ...COMPARE_MARKETS]) {
      const m = metros.find((x) => x.c === c)
      expect(m, c).toBeTruthy()
      expect(slugs.get(metroSlug(m!.n)), m!.n).toBe(1)
    }
  })
})
