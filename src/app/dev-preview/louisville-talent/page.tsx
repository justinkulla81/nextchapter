import { LouisvilleTalentDemo } from '@/components/demo/louisville/LouisvilleTalentDemo'
import { sectorMix, type DemoSnapshot, type MetroFacts, type MetroTracking } from '@/lib/demo/louisville-talent'
import context from '@/lib/workforce/data/county-context.json'
import metros from '@/lib/workforce/data/metro-compare.json'
import type { CountyContextData } from '@/lib/workforce/county-context'

// Sample data for the layout only (the live page reads the stored snapshot). Cost and pay figures are the real 2026-12 values.
const mix = (cbsa: string) => sectorMix(context as unknown as CountyContextData, metros.metros.find((m) => m.c === cbsa)!.f)
const f = (key: MetroFacts['key'], cbsa: string, rpp: number, housingRpp: number, home: number, rent: number, payMed: number, u: number, o: number, l: number, c: number, e: number): MetroFacts => ({
  key, cbsa, name: key, rpp, housingRpp, home, rent, payMed, unemployment: { rate: u, period: '2026-09' }, openingsPer1k: o, layoffsPer1k: l, longCommute: c, enrollPer1k: e, ...mix(cbsa),
})
const L = (s: string) => s.split('|').map((x) => { const [label, n] = x.split(':'); return { label, n: Number(n) } })
// Degree openings, new in 30 days, titles and employers are the live figures of 2026-12-20; skills, layoffs and jobs are made up.
const REAL: Record<string, [number, number, number, string, string]> = {
  louisville: [2802, 1079, 984, 'General Manager:21|Operations Manager:16|Assistant General Manager:14|Business Development Manager:12|Sales Manager:11|Branch Manager:8', 'Humana:55|Deloitte:37|Haier US Appliance Solutions:15|Ford:15|PPL:14'],
  dallas: [7049, 3934, 1635, 'Inside Sales Representative:19|Staff Accountant:19|Project Manager:17|Business Development Representative:16|Operations Manager:16|Project Engineer:14', 'Texas Instruments:138|Lockheed Martin:118|Amazon:86|Sikorsky:74|Celestica:73|JPMorgan Chase:65'],
  nashville: [1656, 959, 416, 'General Manager:6|Project Manager:6|Staff Accountant:6|Human Resources Business Partner:5|Commercial Relationship Manager:5', 'Oracle:147|Amazon:74|Vanderbilt University:35|Opower:29|L3Harris:21|Lifepoint Health:11'],
  chicago: [7311, 4064, 1969, 'Staff Accountant:39|Inside Sales Representative:28|Business Development Representative:27|Business Analyst:22|Senior Accountant:22|Territory Manager:15', 'Publicis Groupe:80|CGS (Contact Government Services):51|Mars:47|Amazon:45|Braze:40|Reyes Holdings:40'],
}
const t = (key: MetroTracking['key']): MetroTracking => ({
  key, live: REAL[key][0], degree: REAL[key][1], degreeNew30d: REAL[key][2],
  topTitles: L(REAL[key][3]),
  topEmployers: L(REAL[key][4]),
  topSkills: [{ label: 'SQL', n: 70 }, { label: 'Project management', n: 60 }],
  topOccupations: [{ soc: '29-1141', title: 'Registered nurses', n: 300 }, { soc: '15-1252', title: 'Software developers', n: 90 }, { soc: '13-2051', title: 'Financial and investment analysts', n: 40 }],
  layoffs: { notices: 12, workers: 1800, states: ['TX'], employers: [
    { employer: 'Sample Software Co.', workers: 240, date: '2026-11-20', sector: '51', occupations: [{ soc: '15-1252', title: 'Software developers', n: 30 }] },
    { employer: 'Sample Insurance Group', workers: 120, date: '2026-10-02', sector: '52', occupations: [] },
  ] },
})
const snapshot: DemoSnapshot = {
  builtAt: '2026-12-20T04:35:00Z',
  facts: [
    f('louisville', '31140', 93.1, 78.6, 248700, 1116, 89140, 4.4, 6.7, 1.4, 0.31, 47),
    f('dallas', '19100', 103.1, 117.9, 359500, 1614, 111010, 4.1, 3.2, 5.4, 0.45, 38),
    f('nashville', '34980', 96.3, 104.6, 409600, 1528, 101470, 2.8, 2.7, 7.1, 0.44, 55),
    f('chicago', '16980', 103.6, 112.0, 323000, 1430, 109390, 4.4, 3.1, 8.5, 0.48, 54),
  ],
  tracking: [t('louisville'), t('dallas'), t('nashville'), t('chicago')],
  louisvilleJobs: [
    { id: 'a', title: 'Senior Software Engineer', company: 'Sample Health', city: 'Louisville', soc: '15-1252', pay: '$110k–$140k a year' },
    { id: 'b', title: 'Registered Nurse, ICU', company: 'Sample Hospital', city: 'Louisville', soc: '29-1141', pay: null },
    { id: 'c', title: 'Financial Analyst', company: 'Sample Bank', city: 'Jeffersonville', soc: '13-2051', pay: '$70k–$85k a year' },
  ],
}

export default function Page() {
  return (
    <main className="mx-auto max-w-6xl px-4 py-12">
      <LouisvilleTalentDemo snapshot={snapshot} initialMarket="dallas" arrivedFrom={null} />
    </main>
  )
}
