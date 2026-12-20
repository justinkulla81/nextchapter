import { describe, expect, it } from 'vitest'
import { DEGREE_SOCS, compareRows, jobHref, landingHref, landingJobs, recruitMatches, type DemoSnapshot, type MetroFacts, type MetroTracking } from '@/lib/demo/louisville-talent'

const facts = (key: MetroFacts['key'], over: Partial<MetroFacts>): MetroFacts => ({
  key, cbsa: '0', name: key, rpp: 100, housingRpp: 100, home: 300000, rent: 1400, payMed: 100000, unemployment: { rate: 4, period: '2026-10' },
  openingsPer1k: 3, layoffsPer1k: 5, longCommute: 0.4, enrollPer1k: 40, sectors: [], professionalShare: 0.2, ...over,
})
const track = (key: MetroTracking['key'], over: Partial<MetroTracking> = {}): MetroTracking => ({
  key, live: 0, degree: 0, degreeNew30d: 0, topTitles: [], topEmployers: [], topSkills: [], topOccupations: [],
  layoffs: { notices: 0, workers: 0, employers: [], states: [] }, ...over,
})

describe('louisville talent demo', () => {
  it('counts degree occupations by BLS entry education', () => {
    expect(DEGREE_SOCS).toContain('15-1252') // software developers: bachelor's
    expect(DEGREE_SOCS).not.toContain('41-2031') // retail salespersons: none
  })

  it('says which place each measure favors', () => {
    const rows = compareRows(facts('louisville', { rpp: 93, home: 250000, payMed: 89000 }), facts('dallas', { rpp: 103, home: 360000, payMed: 111000 }))
    const by = Object.fromEntries(rows.map((r) => [r.key, r.verdict]))
    expect(by.cost).toBe('louisville')
    expect(by.home).toBe('louisville')
    expect(by.pay).toBe('market')
    expect(rows.every((r) => r.source && r.why)).toBe(true)
  })

  it('matches laid-off employers to Louisville openings by occupation, then by industry', () => {
    const lou = track('louisville', { topOccupations: [{ soc: '15-1252', title: 'Software developers', n: 90 }, { soc: '13-2051', title: 'Financial analysts', n: 40 }] })
    const mkt = track('dallas', { layoffs: { notices: 3, workers: 500, states: ['TX'], employers: [
      { employer: 'A', workers: 300, date: '2026-12-01', sector: '51', occupations: [{ soc: '15-1252', title: 'Software developers', n: 10 }] },
      { employer: 'B', workers: 150, date: '2026-11-01', sector: '52', occupations: [] },
      { employer: 'C', workers: 50, date: '2026-11-01', sector: '62', occupations: [] },
    ] } })
    const m = recruitMatches(mkt, lou)
    expect(m.map((x) => [x.employer, x.how])).toEqual([['A', 'postings'], ['B', 'sector']])
    expect(m[0].matches[0]).toMatchObject({ soc: '15-1252', louisvilleOpen: 90 })
  })

  it('puts matching jobs first on the landing page and tags every link with the market', () => {
    const snap: DemoSnapshot = {
      builtAt: '', facts: [],
      tracking: [track('louisville', { topOccupations: [{ soc: '15-1252', title: 'x', n: 5 }] }), track('chicago', { topOccupations: [{ soc: '15-1252', title: 'x', n: 5 }] })],
      louisvilleJobs: [
        { id: '1', title: 'Nurse', company: 'H', city: null, soc: '29-1141', pay: null },
        { id: '2', title: 'Engineer', company: 'S', city: null, soc: '15-1252', pay: null },
      ],
    }
    expect(landingJobs(snap, 'chicago').map((j) => j.id)).toEqual(['2', '1'])
    expect(jobHref('2', 'chicago')).toContain('utm_source=chicago')
    expect(landingHref('dallas')).toMatch(/^\/demo\/louisville-talent\?.*utm_source=dallas.*#landing$/)
  })
})
