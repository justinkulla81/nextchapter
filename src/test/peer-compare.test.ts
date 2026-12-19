import { describe, expect, it } from 'vitest'
import type { MetroStat } from '@/lib/rankings/metro-places'
import { liveIncentives, livePlaces, mostlyInside, MEASURES, actionsFor, benefitTopic, compareRows, isBenefitRelated, newAtPeers, pickPeers, validPeers, type PeerArea, type PlaceProgram } from '@/lib/workforce/peer-compare'

const stat = (cbsa: string, over: Partial<MetroStat> = {}): MetroStat => ({
  cbsa, name: `City${cbsa}`, states: 'KY', st: 'KY', fullName: `City${cbsa}, KY`, counties: [cbsa], population: 1_000_000, wcWorkers: 300_000, openings: 3000,
  openingsPer1k: 10, wcGrowth: 0.01, payMed: 80_000, payAdj: 75_000, homeToPay: 3, rentToPay: 0.2, permitsPer1k: 5, wcUnemp: 3, layoffsPer1k: 2,
  aiSectorShare: 0.3, aiOpeningExposure: 0.3, ajcPer100k: 1, communityCollegesPer100k: 0.5, supportOrgsPer100k: 3, statePrograms: 5, aiPayPremium: null,
  enrollPer1k: 50, colleges: 10, childCareCost: 0.25, testScore: 3, childCareCenters: 5, diversity: 0.9, broadband: 0.9, schoolFunding: 0, libraries: 1,
  parks: 0.8, longCommute: 0.3, wcShare: 0.35, flexShare: 0.2, ...over,
})
const area = (s: MetroStat, over: Partial<PeerArea> = {}): PeerArea => ({ stat: s, programs: [], initiatives: [], dataCenters: [], wioa: null, ...over })

describe('peer compare', () => {
  it('picks the most similar metros and never the organization itself', () => {
    const own = stat('1')
    const all = [own, stat('2', { population: 1_100_000 }), stat('3', { population: 9_000_000 }), stat('4', { payMed: 81_000 }), stat('5', { population: 50_000 })]
    const peers = pickPeers(own, all, 2).map((m) => m.cbsa)
    expect(peers).not.toContain('1')
    expect(peers).toEqual(expect.arrayContaining(['2', '4']))
  })

  it('keeps only known, distinct metros that are not the organization', () => {
    expect(validPeers(['31140', '31140', '10000', 'x', '99999', 3], new Set(['10000', '31140', '3']), '10000')).toEqual(['31140'])
    expect(validPeers('2', new Set(['2']), null)).toEqual([])
  })

  it('ranks figures with the right direction and names the best peer', () => {
    const own = area(stat('1', { layoffsPer1k: 5, ajcPer100k: 1 }))
    const peers = [area(stat('2', { layoffsPer1k: 1, ajcPer100k: 3 })), area(stat('3', { layoffsPer1k: 9, ajcPer100k: 0.5 }))]
    const rows = compareRows(own, peers)
    const lay = rows.find((r) => r.measure.key === 'layoffs')!
    expect(lay.rank).toBe(2)
    expect(lay.bestPeer).toBe(0)
    const ajc = rows.find((r) => r.measure.key === 'ajc')!
    expect(ajc.rank).toBe(2)
    expect(ajc.peers).toEqual([3, 0.5])
  })

  it('marks a figure unknown when the organization lacks it', () => {
    const rows = compareRows(area(stat('1', { wcGrowth: null })), [area(stat('2'))])
    expect(rows.find((r) => r.measure.key === 'growth')!.standing).toBe('unknown')
  })

  it('suggests copying a peer program the organization lacks', () => {
    const own = area(stat('1'))
    const peer = area(stat('2', { name: 'Tulsa' }), { programs: [{ name: 'Tulsa Remote', place: 'Tulsa', cash: 10_000, pays: '$10,000', status: 'open', url: 'https://tulsaremote.com/' }] })
    const rows = compareRows(own, [peer])
    const acts = actionsFor(own, [peer], rows)
    const rel = acts.find((a) => a.key === 'relocate')
    expect(rel?.text).toContain('Tulsa Remote')
    expect(rel?.example?.url).toBe('https://tulsaremote.com/')
  })

  it('gives no action on market figures', () => {
    const own = area(stat('1', { payMed: 50_000 }))
    const peer = area(stat('2', { payMed: 90_000 }))
    expect(actionsFor(own, [peer], compareRows(own, [peer])).map((a) => a.key)).not.toContain('pay')
    expect(MEASURES.filter((m) => m.control === 'market').length).toBeGreaterThan(0)
  })

  it('lists what is new at peers since a date, biggest first, without repeats', () => {
    const init = (id: string, dollars: number | null, foundAt: string) => ({ id, name: `I${id}`, kind: 'MAYOR', level: 'LOCAL', state: 'KY', dollars, people: null, sourceUrl: `https://x/${id}`, summary: null, foundAt })
    const p = area(stat('2'), { initiatives: [init('a', 5, '2026-12-09T00:00:00Z'), init('b', 50, '2026-12-08T00:00:00Z'), init('c', 99, '2026-11-01T00:00:00Z')], dataCenters: [{ title: 'DC', url: 'https://dc', eventDate: null, foundAt: '2026-12-09T00:00:00Z' }] })
    const out = newAtPeers([p, p], new Date('2026-12-03T00:00:00Z'))
    expect(out.map((o) => ('name' in o.item ? o.item.name : o.item.title))).toEqual(['Ib', 'Ia', 'DC'])
  })

  it('ties grants to benefits', () => {
    expect(isBenefitRelated('Workforce Pathways for Dislocated Workers')).toBe(true)
    expect(isBenefitRelated('Bridge Inspection Equipment')).toBe(false)
    expect(benefitTopic('Rural Broadband Deployment')).toBe('business')
    expect(benefitTopic('Registered Apprenticeship Expansion')).toBe('retraining')
  })

  it('places a board or initiative in a metro only when most of its counties are there', () => {
    const metro = new Set(['a', 'b', 'c'])
    expect(mostlyInside(['a', 'b', 'x'], metro)).toBe(true)
    expect(mostlyInside(['a', 'x', 'y', 'z'], metro)).toBe(false)
    expect(mostlyInside([], metro)).toBe(false)
  })

  it('suggests a kind of local incentive a peer offers and the organization lacks, and skips ended ones', () => {
    const inc = (cbsa: string, kind: 'CASH_GRANT' | 'TAX_ABATEMENT', status: 'ACTIVE' | 'ENDED' = 'ACTIVE') => ({ scope: 'metro' as const, state: 'OK', cbsa, name: `${kind} program`, sponsor: null, level: 'CITY' as const, kind, gives: 'Cash per new job.', maxValue: null, eligibility: null, status, url: 'https://x/p', checked: '2026-12-19', verified: true, notes: null })
    const own = area(stat('10000'), { incentives: { state: [], local: [inc('10000', 'TAX_ABATEMENT')], localResearched: true } })
    const peer = area(stat('20000', { name: 'Tulsa' }), { incentives: { state: [], local: [inc('20000', 'TAX_ABATEMENT'), inc('20000', 'CASH_GRANT')], localResearched: true } })
    const acts = actionsFor(own, [peer], compareRows(own, [peer]))
    expect(acts.map((a) => a.key)).toContain('incentive-CASH_GRANT')
    expect(acts.map((a) => a.key)).not.toContain('incentive-TAX_ABATEMENT')
    expect(liveIncentives([inc('1', 'CASH_GRANT', 'ENDED')])).toEqual([])
    const unresearched = area(stat('30000'))
    expect(compareRows(unresearched, [peer]).find((r) => r.measure.key === 'localIncentives')!.own).toBeNull()
  })

  it('compares AI and small business programs from the place research and suggests what a peer has', () => {
    const pp = (cbsa: string | null, category: PlaceProgram['category'], over: Partial<PlaceProgram> = {}): PlaceProgram => ({
      scope: cbsa ? 'metro' : 'state', state: 'KY', cbsa, category, name: `${category} ${cbsa}`, sponsor: 'City', sponsorType: 'CITY', gives: 'Pays for it.', dollars: null,
      whiteCollar: true, status: 'ACTIVE', url: `https://example.gov/${category}/${cbsa}`, checked: '2026-12-19', verified: true, notes: null, ...over,
    })
    const own = area(stat('1'), { places: { state: [pp(null, 'DATA_CENTER', { name: 'No state data center incentive' })], local: [pp('1', 'AI_RETRAINING', { sponsorType: 'COLLEGE' })], localResearched: true } })
    const peer = area(stat('2', { name: 'Tulsa' }), { places: { state: [pp(null, 'AI_FUNDING')], local: [pp('2', 'SMALL_BUSINESS', { name: 'Storefront grant' }), pp('2', 'AI_RETRAINING', { name: 'Tulsa AI for professionals', sponsorType: 'FOUNDATION' }), pp('2', 'AI_RETRAINING', { name: 'Welding AI', sponsorType: 'EMPLOYER', whiteCollar: false })], localResearched: true } })
    const rows = compareRows(own, [peer])
    expect(rows.find((r) => r.measure.key === 'aiColleges')!.own).toBe(1)
    expect(rows.find((r) => r.measure.key === 'aiSponsored')!.peers).toEqual([1])
    expect(rows.find((r) => r.measure.key === 'dcState')!.own).toBe(0)
    const acts = actionsFor(own, [peer], rows).map((a) => a.key)
    expect(acts).toEqual(expect.arrayContaining(['place-smallBiz', 'place-aiSponsored']))
    expect(acts).not.toContain('place-aiColleges')
    expect(livePlaces([pp('2', 'SMALL_BUSINESS', { status: 'ENDED' })], ['SMALL_BUSINESS'])).toEqual([])
    expect(compareRows(area(stat('3')), [peer]).find((r) => r.measure.key === 'smallBiz')!.own).toBeNull()
  })
})
