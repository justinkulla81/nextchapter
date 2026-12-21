import { PeerCompareView } from '@/components/higher-ed/screens-hub-compare'
import { incentivesFor, placesFor, type PeerCompareData } from '@/lib/workforce/peer-compare-data'
import type { MetroStat } from '@/lib/rankings/metro-places'
import type { PeerArea, PeerInitiative } from '@/lib/workforce/peer-compare'
import wioa from '@/lib/workforce/data/wioa-state.json'

// Talent Hub › Compare with peers, with sample metro figures and real initiatives from the research (dev only).
const base: Omit<MetroStat, 'cbsa' | 'name' | 'states' | 'st' | 'fullName'> = {
  counties: [], population: 1_000_000, wcWorkers: 300_000, openings: 3000, openingsPer1k: 10, wcGrowth: 0.01, payMed: 80_000, payAdj: 75_000, homeToPay: 3,
  rentToPay: 0.2, permitsPer1k: 5, wcUnemp: 3, layoffsPer1k: 2, aiSectorShare: 0.3, aiOpeningExposure: 0.3, ajcPer100k: 1, communityCollegesPer100k: 0.5,
  supportOrgsPer100k: 3, statePrograms: 5, aiPayPremium: null, enrollPer1k: 50, colleges: 10, childCareCost: 0.25, testScore: 3, childCareCenters: 5,
  diversity: 0.9, broadband: 0.9, schoolFunding: 0, libraries: 1, parks: 0.8, longCommute: 0.3, wcShare: 0.35, flexShare: 0.2,
}
const m = (cbsa: string, name: string, st: string, over: Partial<MetroStat>): MetroStat => ({ ...base, cbsa, name, states: st, st, fullName: `${name}, ${st}`, ...over })
const W = (wioa as unknown as { states: Record<string, PeerArea['wioa']> }).states
const init = (id: string, name: string, kind: string, state: string, dollars: number | null, sourceUrl: string, foundAt = '2026-12-04T00:00:00Z'): PeerInitiative => ({ id, name, kind, level: 'LOCAL', state, dollars, people: null, sourceUrl, summary: null, foundAt })

const own: PeerArea = {
  stat: m('31140', 'Louisville/Jefferson County', 'KY', { population: 1_365_000, openingsPer1k: 8.1, wcGrowth: 0.012, wcUnemp: 3.4, layoffsPer1k: 3.1, payMed: 78_500, payAdj: 76_900, homeToPay: 3.2, childCareCost: 0.24, flexShare: 0.17, supportOrgsPer100k: 2.6, broadband: 0.88, ajcPer100k: 0.9, communityCollegesPer100k: 0.37, statePrograms: 6 }),
  programs: [{ name: 'Live in Lou', place: 'Louisville', cash: null, pays: 'Newcomer welcome, connections and a relocation concierge', status: 'active', url: 'https://www.liveinlou.com/' }],
  initiatives: [init('k1', 'Live in Lou', 'TALENT_ATTRACTION', 'KY', null, 'https://www.liveinlou.com/resources/new-in-lou-resources/')],
  dataCenters: [], wioa: W.KY,
}
const peers: PeerArea[] = [
  { stat: m('32820', 'Memphis', 'TN', { population: 1_335_000, openingsPer1k: 7.4, wcGrowth: 0.004, wcUnemp: 4.1, layoffsPer1k: 2.2, payMed: 76_200, payAdj: 77_800, homeToPay: 2.9, childCareCost: 0.27, flexShare: 0.15, supportOrgsPer100k: 2.9, broadband: 0.84, ajcPer100k: 1.4, communityCollegesPer100k: 0.3, statePrograms: 9 }),
    programs: [], initiatives: [init('m1', 'Upskill Mid-South', 'OTHER', 'TN', 21_524_841, 'https://www.memphis.edu/upskill/', '2026-12-03T16:42:17Z'), init('m2', 'Greater Memphis WIOA Dislocated Worker and On-the-Job Training Services', 'EMPLOYER_RETRAINING', 'TN', null, 'https://www.tn.gov/workforce')],
    dataCenters: [{ title: 'xAI Colossus 2 data center expansion in southwest Memphis', url: 'https://example.com/colossus', eventDate: null, foundAt: '2026-12-05T00:00:00Z' }], wioa: W.TN },
  { stat: m('34980', 'Nashville-Davidson--Murfreesboro--Franklin', 'TN', { population: 2_100_000, openingsPer1k: 11.2, wcGrowth: 0.024, wcUnemp: 2.9, layoffsPer1k: 1.8, payMed: 84_000, payAdj: 76_100, homeToPay: 4.6, childCareCost: 0.26, flexShare: 0.21, supportOrgsPer100k: 3.4, broadband: 0.91, ajcPer100k: 0.8, communityCollegesPer100k: 0.33, statePrograms: 9 }),
    programs: [], initiatives: [init('n1', 'Nashville State Workforce Center at East Davidson', 'WHITE_COLLAR_RETRAINING', 'TN', null, 'https://tntribune.com/'), init('n2', 'Sumner County workforce development appropriation', 'MAYOR', 'TN', 100_000, 'https://citizenportal.ai/')],
    dataCenters: [], wioa: W.TN },
  { stat: m('13820', 'Birmingham', 'AL', { population: 1_180_000, openingsPer1k: 7.9, wcGrowth: 0.009, wcUnemp: 2.8, layoffsPer1k: 1.5, payMed: 77_000, payAdj: 80_100, homeToPay: 3.0, childCareCost: 0.23, flexShare: 0.14, supportOrgsPer100k: 2.4, broadband: 0.85, ajcPer100k: 1.1, communityCollegesPer100k: 0.42, statePrograms: 4 }),
    programs: [], initiatives: [init('b1', 'Reinvest Birmingham', 'MAYOR', 'AL', 20_000_000, 'https://bhamnow.com/2026/04/23/birmingham-launches-new-job-training-initiative/'), init('b2', 'Birmingham Black Male Workforce Accelerator', 'MAYOR', 'AL', 20_000, 'https://www.theqgentleman.com/', '2026-12-09T00:00:00Z')],
    dataCenters: [], wioa: W.AL },
  { stat: m('36420', 'Oklahoma City', 'OK', { population: 1_480_000, openingsPer1k: 8.8, wcGrowth: 0.018, wcUnemp: 2.6, layoffsPer1k: 1.2, payMed: 74_000, payAdj: 79_300, homeToPay: 2.8, childCareCost: 0.22, flexShare: 0.13, supportOrgsPer100k: 2.2, broadband: 0.87, ajcPer100k: 0.7, communityCollegesPer100k: 0.28, statePrograms: 3 }),
    programs: [], initiatives: [init('o1', 'OKC FAME (Federation for Advanced Manufacturing Education)', 'OTHER', 'OK', null, 'https://www.velocityokc.com/')],
    dataCenters: [{ title: 'Google expands Pryor data center campus', url: 'https://example.com/pryor', eventDate: null, foundAt: '2026-12-05T00:00:00Z' }], wioa: W.OK },
  { stat: m('40060', 'Richmond', 'VA', { population: 1_340_000, openingsPer1k: 9.6, wcGrowth: 0.015, wcUnemp: 2.7, layoffsPer1k: 2.0, payMed: 82_500, payAdj: 77_200, homeToPay: 3.7, childCareCost: 0.28, flexShare: 0.24, supportOrgsPer100k: 3.1, broadband: 0.9, ajcPer100k: 1.0, communityCollegesPer100k: 0.35, statePrograms: 7 }),
    programs: [{ name: 'RVA Talent Attraction Program', place: 'Richmond', cash: 5_000, pays: '$5,000 toward moving costs for new hires at partner employers', status: 'open', url: 'https://example.com/rva' }],
    initiatives: [init('r1', 'Workforce NOW', 'TALENT_ATTRACTION', 'VA', 230_000, 'https://www.fredericksburgchamber.org/')],
    dataCenters: [{ title: 'Henrico White Oak Technology Park data center campus', url: 'https://example.com/whiteoak', eventDate: null, foundAt: '2026-12-06T00:00:00Z' }], wioa: W.VA },
]
for (const a of [own, ...peers]) { a.incentives = incentivesFor(a.stat); a.places = placesFor(a.stat) }
const data: PeerCompareData = {
  builtAt: '2026-12-10T21:00:00Z', readAt: new Date('2026-12-10T21:00:00Z'), own, peers, chosen: false, suggested: peers.map((p) => p.stat.cbsa),
  options: [{ cbsa: '26900', name: 'Indianapolis-Carmel-Greenwood, IN' }, { cbsa: '17140', name: 'Cincinnati, OH-KY-IN' }],
  stateInitiatives: [{ id: 's1', name: 'Tennessee Reconnect', state: 'TN', dollars: 25_000_000, sourceUrl: 'https://tnreconnect.gov/', kind: 'GOVERNOR' }],
  rfps: [
    { id: 'g1', title: 'Pathway Home 5: Reentry Employment Grants', agency: 'Department of Labor', url: 'https://www.grants.gov/', postedAt: null, closesAt: new Date('2027-01-20'), awardCeiling: 4_000_000, topic: 'retraining', scope: 'national' },
    { id: 'g2', title: 'Kentucky Broadband Deployment Fund, round 4', agency: 'Kentucky Office of Broadband Development', url: 'https://broadband.ky.gov/', postedAt: null, closesAt: new Date('2027-02-15'), awardCeiling: null, topic: 'business', scope: 'state' },
  ],
  bids: [{ id: 'bb1', title: 'RFP: Career pathways and work-based learning services', url: 'https://example.com/rfp', deadline: new Date('2027-01-08'), metro: 'Memphis', own: false }],
}

export function WorkforcePeerCompare() {
  return <div className="mx-auto max-w-6xl p-6"><PeerCompareView data={data} slug="demo-kentuckianaworks-d7645" orgType="WORKFORCE_BOARD" institutionId="demo" readOnly={false} /></div>
}
