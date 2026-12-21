import { LouisvilleTalentDemo } from '@/components/demo/louisville/LouisvilleTalentDemo'
import { coverageHowWeCount, coverageLine } from '@/lib/regions/region-coverage'
import { SNAPSHOT_VERSION, sectorMix, type DemoSnapshot, type MarketTrack, type MetroFacts, type MetroOption, type MetroTracking } from '@/lib/demo/louisville-talent'
import context from '@/lib/workforce/data/county-context.json'
import metros from '@/lib/workforce/data/metro-compare.json'
import type { CountyContextData } from '@/lib/workforce/county-context'

// Sample data for the layout only (the live page reads stored rows). Cost and pay figures are the real 2026-12 values.
const nameOf = (cbsa: string) => metros.metros.find((m) => m.c === cbsa)!.n
const mix = (cbsa: string) => sectorMix(context as unknown as CountyContextData, metros.metros.find((m) => m.c === cbsa)!.f)
const f = (cbsa: string, rpp: number, housingRpp: number, home: number, rent: number, payMed: number, u: number, o: number, l: number, c: number, e: number): MetroFacts => ({
  cbsa, name: nameOf(cbsa), rpp, housingRpp, home, rent, payMed, unemployment: { rate: u, period: '2026-09' }, openingsPer1k: o, layoffsPer1k: l, longCommute: c, enrollPer1k: e, ...mix(cbsa),
})
const L = (s: string) => s.split('|').map((x) => { const [label, n] = x.split(':'); return { label, n: Number(n) } })
// Degree openings, new in 30 days, titles and employers are the live figures of 2026-12-20; skills, layoffs and jobs are made up.
const REAL: Record<string, [number, number, number, string, string]> = {
  '31140': [2802, 1079, 984, 'General Manager:21|Operations Manager:16|Assistant General Manager:14|Business Development Manager:12|Sales Manager:11|Branch Manager:8', 'Humana:55|Deloitte:37|Haier US Appliance Solutions:15|Ford:15|PPL:14'],
  '19100': [7049, 3934, 1635, 'Inside Sales Representative:19|Staff Accountant:19|Project Manager:17|Business Development Representative:16|Operations Manager:16|Project Engineer:14', 'Texas Instruments:138|Lockheed Martin:118|Amazon:86|Sikorsky:74|Celestica:73|JPMorgan Chase:65'],
  '34980': [1656, 959, 416, 'General Manager:6|Project Manager:6|Staff Accountant:6|Human Resources Business Partner:5|Commercial Relationship Manager:5', 'Oracle:147|Amazon:74|Vanderbilt University:35|Opower:29|L3Harris:21|Lifepoint Health:11'],
  '16980': [7311, 4064, 1969, 'Staff Accountant:39|Inside Sales Representative:28|Business Development Representative:27|Business Analyst:22|Senior Accountant:22|Territory Manager:15', 'Publicis Groupe:80|CGS (Contact Government Services):51|Mars:47|Amazon:45|Braze:40|Reyes Holdings:40'],
}
const t = (cbsa: string): MetroTracking => ({
  cbsa, live: REAL[cbsa][0], degree: REAL[cbsa][1], degreeNew30d: REAL[cbsa][2],
  topTitles: L(REAL[cbsa][3]),
  topEmployers: L(REAL[cbsa][4]),
  topSkills: [{ label: 'SQL', n: 70 }, { label: 'Project management', n: 60 }],
  topOccupations: [{ soc: '29-1141', title: 'Registered nurses', n: 300 }, { soc: '15-1252', title: 'Software developers', n: 90 }, { soc: '13-2051', title: 'Financial and investment analysts', n: 40 }, { soc: '11-1021', title: 'General and operations managers', n: 60 }],
  layoffs: { notices: 12, workers: 1800, states: ['TX'], employers: [
    { employer: 'Sample Software Co.', workers: 240, date: '2026-11-20', sector: '51', occupations: [{ soc: '15-1252', title: 'Software developers', n: 30 }] },
    { employer: 'Sample Insurance Group', workers: 120, date: '2026-10-02', sector: '52', occupations: [] },
    { employer: 'Sample Logistics', workers: 90, date: '2026-10-12', sector: '48-49', occupations: [] },
  ] },
})
const track = (facts: MetroFacts, incentives = false): MarketTrack => ({
  builtAt: '2026-12-20T04:35:00Z', cbsa: facts.cbsa, name: facts.name, facts, tracking: t(facts.cbsa),
  more: {
    aiPostings: Math.round(REAL[facts.cbsa][0] * 0.06), aiShare: 0.06,
    topAiSkills: [{ label: 'Using AI tools (Copilot, ChatGPT)', n: 40 }, { label: 'LLM application engineering', n: 12 }],
    growing: [{ label: 'Health care', change: 8200, changePct: 9.1 }, { label: 'Professional & technical', change: 3100, changePct: 4.2 }],
    incentives: incentives ? [{ program: 'Sample Remote Program', place: 'Sample City', pays: '$5,000 cash', status: 'open', url: 'https://example.com' }] : [],
  },
})
const lou = track(f('31140', 93.1, 78.6, 248700, 1116, 89140, 4.4, 6.7, 1.4, 0.31, 47))
const snapshot: DemoSnapshot = {
  v: SNAPSHOT_VERSION,
  builtAt: '2026-12-20T04:35:00Z',
  louisville: lou,
  louisvilleJobs: [
    { id: 'a', title: 'Senior Software Engineer', company: 'Sample Health', city: 'Louisville', soc: '15-1252', pay: '$110k–$140k a year' },
    { id: 'b', title: 'Registered Nurse, ICU', company: 'Sample Hospital', city: 'Louisville', soc: '29-1141', pay: null },
    { id: 'c', title: 'Financial Analyst', company: 'Sample Bank', city: 'Jeffersonville', soc: '13-2051', pay: '$70k–$85k a year' },
  ],
  aiJobs: [
    { id: 'x1', title: 'Data Scientist', company: 'Sample Health', city: 'Louisville', skills: ['Machine learning', 'LLM application engineering'] },
    { id: 'x2', title: 'Marketing Manager', company: 'Sample Brands', city: 'Louisville', skills: ['Using AI tools (Copilot, ChatGPT)'] },
  ],
  internships: [],
}
const tracks = [track(f('19100', 103.1, 117.9, 359500, 1614, 111010, 4.1, 3.2, 5.4, 0.45, 38), true), track(f('34980', 96.3, 104.6, 409600, 1528, 101470, 2.8, 2.7, 7.1, 0.44, 55))]
const options: MetroOption[] = metros.metros.map((m) => ({ cbsa: m.c, name: m.n }))

export default function Page() {
  return (
    <main className="mx-auto max-w-6xl px-4 py-12">
      <LouisvilleTalentDemo snapshot={snapshot} metros={options} initialMarkets={['19100', '34980', '16980']} initialTracks={tracks} arrivedFrom={null} coverage={{ line: coverageLine({ jobs: 2812, employers: 1403, named: ['Norton Healthcare', 'Humana', 'Jefferson County Public Schools'], more: 1400 })!, how: coverageHowWeCount('Greater Louisville') }} />
    </main>
  )
}
