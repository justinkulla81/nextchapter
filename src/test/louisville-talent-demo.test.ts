import { describe, expect, it } from 'vitest'
import {
  DEFAULT_MARKETS, DEGREE_SOCS, MAX_MARKETS, compareRows, isStale, jobHref, landingHref, landingJobs, locationNamesCity, marketSlug, marketsHref, metroCity,
  parseMarkets, recruitMatches, resolveMarket, statesForCounties,
  type MarketTrack, type MetroFacts, type MetroTracking,
} from '@/lib/demo/louisville-talent'
import metros from '@/lib/workforce/data/metro-compare.json'

const facts = (cbsa: string, over: Partial<MetroFacts>): MetroFacts => ({
  cbsa, name: cbsa, rpp: 100, housingRpp: 100, home: 300000, rent: 1400, payMed: 100000, unemployment: { rate: 4, period: '2026-10' },
  openingsPer1k: 3, layoffsPer1k: 5, longCommute: 0.4, enrollPer1k: 40, sectors: [], professionalShare: 0.2, ...over,
})
const track = (cbsa: string, over: Partial<MetroTracking> = {}): MetroTracking => ({
  cbsa, live: 0, degree: 0, degreeNew30d: 0, topTitles: [], topEmployers: [], topSkills: [], topOccupations: [],
  layoffs: { notices: 0, workers: 0, employers: [], states: [] }, ...over,
})
const market = (t: MetroTracking): MarketTrack => ({
  builtAt: '', cbsa: t.cbsa, name: t.cbsa, facts: facts(t.cbsa, {}), tracking: t,
  more: { aiPostings: 0, aiShare: null, topAiSkills: [], growing: [], incentives: [] },
})
const codes = new Set(metros.metros.map((m) => m.c))
const isMetro = (c: string) => codes.has(c)

describe('louisville talent demo', () => {
  it('counts degree occupations by BLS entry education', () => {
    expect(DEGREE_SOCS).toContain('15-1252') // software developers: bachelor's
    expect(DEGREE_SOCS).not.toContain('41-2031') // retail salespersons: none
  })

  it('says which place each measure favors', () => {
    const rows = compareRows(facts('31140', { rpp: 93, home: 250000, payMed: 89000 }), facts('19100', { rpp: 103, home: 360000, payMed: 111000 }), 'Dallas')
    const by = Object.fromEntries(rows.map((r) => [r.key, r.verdict]))
    expect(by.cost).toBe('louisville')
    expect(by.home).toBe('louisville')
    expect(by.pay).toBe('market')
    expect(rows.every((r) => r.source && r.why)).toBe(true)
    expect(rows.find((r) => r.key === 'home')!.why).toContain('Dallas')
  })

  it('matches laid-off employers to Louisville openings by occupation, then by industry', () => {
    const lou = track('31140', { topOccupations: [{ soc: '15-1252', title: 'Software developers', n: 90 }, { soc: '13-2051', title: 'Financial analysts', n: 40 }] })
    const mkt = track('19100', { layoffs: { notices: 3, workers: 500, states: ['TX'], employers: [
      { employer: 'A', workers: 300, date: '2026-12-01', sector: '51', occupations: [{ soc: '15-1252', title: 'Software developers', n: 10 }] },
      { employer: 'B', workers: 150, date: '2026-11-01', sector: '52', occupations: [] },
      { employer: 'C', workers: 50, date: '2026-11-01', sector: '62', occupations: [] },
    ] } })
    const m = recruitMatches(mkt, lou)
    expect(m.map((x) => [x.employer, x.how])).toEqual([['A', 'postings'], ['B', 'sector']])
    expect(m[0].matches[0]).toMatchObject({ soc: '15-1252', louisvilleOpen: 90 })
  })

  it('puts matching jobs first on the landing page and tags every link with the market', () => {
    const snap = {
      louisville: market(track('31140', { topOccupations: [{ soc: '15-1252', title: 'x', n: 5 }] })),
      louisvilleJobs: [
        { id: '1', title: 'Nurse', company: 'H', city: null, soc: '29-1141', pay: null },
        { id: '2', title: 'Engineer', company: 'S', city: null, soc: '15-1252', pay: null },
      ],
    }
    expect(landingJobs(snap, track('16980', { topOccupations: [{ soc: '15-1252', title: 'x', n: 5 }] })).map((j) => j.id)).toEqual(['2', '1'])
    expect(landingJobs(snap, null).map((j) => j.id)).toEqual(['1', '2'])
    const chicago = { cbsa: '16980', name: 'Chicago-Naperville-Elgin, IL-IN' }
    expect(jobHref('2', chicago)).toContain('utm_source=chicago')
    expect(landingHref({ cbsa: '19100', name: 'Dallas-Fort Worth-Arlington, TX' })).toMatch(/^\/demo\/louisville-talent\?.*utm_source=dallas.*market=19100#landing$/)
  })

  it('names metros by their first principal city', () => {
    expect(metroCity('Dallas-Fort Worth-Arlington, TX')).toBe('Dallas')
    expect(metroCity('Nashville-Davidson--Murfreesboro--Franklin, TN')).toBe('Nashville')
    expect(metroCity('Scranton--Wilkes-Barre, PA')).toBe('Scranton')
    expect(metroCity('Winston-Salem, NC')).toBe('Winston-Salem')
    expect(metroCity('Louisville/Jefferson County, KY-IN')).toBe('Louisville')
    expect(marketSlug('St. Louis, MO-IL')).toBe('st-louis')
    // Every metro gets a non-empty name and slug.
    expect(metros.metros.every((m) => metroCity(m.n) && marketSlug(m.n))).toBe(true)
  })

  it('derives the states to scan from the counties', () => {
    expect(statesForCounties(metros.metros.find((m) => m.c === '16980')!.f)).toEqual(expect.arrayContaining(['IL', 'IN']))
    expect(statesForCounties(['21111', '18019'])).toEqual(['IN', 'KY'])
    expect(statesForCounties(['48113'])).toEqual(['TX'])
  })

  it('reads markets from the link, old links included, at most six', () => {
    expect(parseMarkets({}, isMetro)).toEqual(DEFAULT_MARKETS)
    expect(parseMarkets({ markets: '19100,12060' }, isMetro)).toEqual(['19100', '12060'])
    expect(parseMarkets({ market: 'nashville' }, isMetro)).toEqual(['34980', '19100', '12060', '19820'])
    expect(DEFAULT_MARKETS).toEqual(['19100', '12060', '19820']) // One Louisville's target markets: Dallas, Atlanta, Detroit
    expect(parseMarkets({ markets: '31140,99999,abc' }, isMetro)).toEqual(DEFAULT_MARKETS) // Louisville and unknown codes dropped
    expect(parseMarkets({ markets: '12060,19100,34980,16980,35620,31080,41860,19820' }, isMetro)).toHaveLength(MAX_MARKETS)
    expect(resolveMarket('dallas', isMetro)).toBe('19100')
    expect(resolveMarket('31140', isMetro)).toBeNull()
    expect(marketsHref(['19100', '12060'], '12060')).toBe('/demo/louisville-talent?markets=19100%2C12060&market=12060')
  })

  it('treats a market older than 12 hours as stale', () => {
    const now = Date.parse('2026-12-21T12:00:00Z')
    expect(isStale('2026-12-21T01:00:00Z', now)).toBe(false)
    expect(isStale('2026-12-20T23:00:00Z', now)).toBe(true)
    expect(isStale('', now)).toBe(true)
  })

  it('matches an internship location to a region city as whole words', () => {
    const cities = [{ st: 'KY', city: 'louisville' }, { st: 'IN', city: 'jeffersonville' }]
    expect(locationNamesCity('Louisville, KY', cities)).toBe(true)
    expect(locationNamesCity('CAI23: Carrier, 1 Main Street, Jeffersonville, IN, 47130 USA', cities)).toBe(true)
    expect(locationNamesCity('Louisville, CO', cities)).toBe(false)
    expect(locationNamesCity('Bowling Green, KY', cities)).toBe(false)
    expect(locationNamesCity(null, cities)).toBe(false)
  })
})
