import type { PartnerBox, PartnerEntry } from '@/lib/regions/partner-benefits'
import { buildPartnerReport, type PartnerReport } from '@/lib/regions/partner-report'
import type { RegionJob } from '@/lib/regions/region-board'
import type { CityFacts } from '@/lib/places/compare-cities'

// SAMPLE figures for the partner benefits dev preview (made up, for layout only). No database.

const BUILT = '2026-12-21T09:00:00.000Z'

export const SAMPLE_ENTRY: PartnerEntry = {
  orgId: 'preview', orgName: 'One Louisville', regionSlug: 'louisville-ky', regionName: 'Greater Louisville', homeCbsa: '31140', total: 9842,
  top: [
    { soc: '29-1141', title: 'Registered nurses', open: 612 },
    { soc: '13-2011', title: 'Accountants and auditors', open: 188 },
    { soc: '15-1252', title: 'Software developers', open: 141 },
  ],
  bySector: {}, markets: ['19100', '34980', '16980'],
}

export const SAMPLE_BOX: PartnerBox = {
  orgId: 'preview', orgName: 'One Louisville', regionSlug: 'louisville-ky', regionName: 'Greater Louisville', market: '19100', marketName: 'Dallas',
  roles: [
    { soc: '13-2011', title: 'Accountants and auditors', open: 188 },
    { soc: '43-4051', title: 'Customer service representatives', open: 164 },
    { soc: '13-1031', title: 'Claims adjusters', open: 37 },
  ],
  matched: true, sectorLabel: 'Finance & insurance', total: 9842, href: '/jobs/region/louisville-ky?from=19100', builtAt: BUILT,
}

const SOCS = ['29-1141', '13-2011', '15-1252', '11-1021', '13-1111', '17-2112', '25-2021', '23-1011', '43-4051', '53-7062', '41-2031', '13-1071', '15-1211', '27-1024']
const EMPLOYERS = ['Sample Health System', 'Example Logistics Co.', 'Demo Appliance Works', 'Placeholder Bank', 'Fictional Insurance Group', 'Model Distillers', 'Test County Schools', 'Sample University']
const LEVELS = ['entry', 'mid', 'senior', 'exec', null] as const

function sampleJobs(): RegionJob[] {
  let seed = 11
  const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280)
  const out: RegionJob[] = []
  for (let i = 0; i < 2400; i++) {
    const soc = rnd() < 0.12 ? undefined : SOCS[Math.floor(rnd() ** 1.4 * SOCS.length)]
    const pay = rnd() < 0.45 ? 45_000 + Math.round(rnd() * 95_000) : null
    out.push({
      id: `s${i}`, title: 'Sample role', company: EMPLOYERS[Math.floor(rnd() ** 1.7 * EMPLOYERS.length)], city: 'Louisville', state: 'KY', county: '21111',
      industry: null, intern: rnd() < 0.03, ai: false, at: BUILT, pay: null, payLow: pay ? pay - 8000 : null, payTop: pay ? pay + 8000 : null,
      level: LEVELS[Math.floor(rnd() * LEVELS.length)] ?? null, ...(soc ? { soc } : {}),
    })
  }
  return out
}

const facts = (cbsa: string, city: string, state: string, metroName: string, rpp: number, home: number, rent: number, payMed: number, payAfter: number, open: number, lay: number, commute: number, un: number): CityFacts => ({
  cbsa, city, state, metroName, rpp, home, rent, payMed, payAfter, openingsPer1k: open, layoffsPer1k: lay, longCommute: commute, unemployment: { rate: un, period: 'October 2026' },
})

export function sampleReport(): PartnerReport {
  return buildPartnerReport({
    orgName: 'One Louisville', logoUrl: null, regionName: 'Greater Louisville', regionSlug: 'louisville-ky',
    counties: ['Jefferson County, KY', 'Bullitt County, KY', 'Hardin County, KY', 'Oldham County, KY', 'Shelby County, KY', 'Clark County, IN', 'Floyd County, IN'],
    month: '2026-11', builtAt: new Date('2026-12-01T09:00:00Z'), jobs: sampleJobs(), prevWhiteCollar: 1730,
    notices: [
      { employer: 'Example Logistics Co.', workers: 220, date: '2026-11-12', place: 'Louisville, KY' },
      { employer: 'Demo Appliance Works', workers: 140, date: '2026-09-03', place: 'Jefferson County, KY' },
      { employer: 'Placeholder Bank', workers: 65, date: '2026-05-20', place: 'Jeffersonville, IN' },
    ],
    region: facts('31140', 'Louisville', 'KY', 'Louisville/Jefferson County, KY-IN', 91.2, 245000, 1050, 82000, 61500, 14.1, 2.2, 0.21, 4.4),
    markets: [
      facts('19100', 'Dallas', 'TX', 'Dallas-Fort Worth-Arlington, TX', 103.5, 365000, 1520, 98000, 60200, 15.3, 3.1, 0.38, 4.1),
      facts('34980', 'Nashville', 'TN', 'Nashville-Davidson--Murfreesboro--Franklin, TN', 99.1, 420000, 1490, 91000, 55400, 13.9, 2.5, 0.35, 3.2),
      facts('16980', 'Chicago', 'IL', 'Chicago-Naperville-Elgin, IL-IN', 104.6, 315000, 1330, 96000, 62800, 12.2, 3.4, 0.33, 5.0),
    ],
    statsBuiltAt: '2026-12-01T00:00:00Z',
    title: (soc) => ({ '29-1141': 'registered nurses', '13-2011': 'accountants and auditors', '15-1252': 'software developers', '11-1021': 'general and operations managers', '13-1111': 'management analysts', '17-2112': 'industrial engineers', '25-2021': 'elementary school teachers', '23-1011': 'lawyers', '13-1071': 'human resources specialists', '15-1211': 'computer systems analysts', '27-1024': 'graphic designers' } as Record<string, string>)[soc] ?? soc,
  })
}
