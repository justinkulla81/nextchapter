// Preview of Talent Hub › Market › Industry layoffs with sample data and no database (fictional employers).
// Open http://localhost:3000/dev-preview/industry-layoffs (add ?empty=1 for the first visit, before any industry is picked).

import { IndustryTrackerView, type IndustryTrackerData } from '@/components/higher-ed/screens-hub-industries'
import { suggestIndustries, type IndustryEvent, type RegionIndustries, type SectorLayoffs } from '@/lib/workforce/industries'
import { previewCreateLink, previewMarkDone, previewSave } from './actions'
import { nextStepFor, affectedFromPattern } from '@/lib/workforce/ai-retraining'
import { industryOccupations } from '@/lib/workforce/industries'

const NOW = new Date('2026-12-21T15:00:00Z')
const ago = (d: number) => new Date(NOW.getTime() - d * 86_400_000).toISOString().slice(0, 10)

// The real figures for the 12 Louisville counties (bundled QCEW 2025 annual), so the suggestions read as they will.
const REGION: RegionIndustries = {
  builtAt: NOW.toISOString(), cbsa: '31140', name: 'Louisville/Jefferson County, KY-IN', period: '2025 annual', counties: 12,
  source: 'U.S. Bureau of Labor Statistics, Quarterly Census of Employment and Wages (private sector)',
  sectors: [
    { code: '62', label: 'Health care', jobs: 101049, share: 0.17, usShare: 0.172, lq: 0.99 },
    { code: '31-33', label: 'Manufacturing', jobs: 81212, share: 0.137, usShare: 0.095, lq: 1.44 },
    { code: '44-45', label: 'Retail', jobs: 65523, share: 0.11, usShare: 0.121, lq: 0.91 },
    { code: '48-49', label: 'Transportation & warehousing', jobs: 60385, share: 0.102, usShare: 0.049, lq: 2.07 },
    { code: '72', label: 'Hotels & food service', jobs: 57531, share: 0.097, usShare: 0.108, lq: 0.9 },
    { code: '56', label: 'Admin & staffing', jobs: 39504, share: 0.067, usShare: 0.07, lq: 0.95 },
    { code: '52', label: 'Finance & insurance', jobs: 33886, share: 0.057, usShare: 0.049, lq: 1.16 },
    { code: '54', label: 'Professional & technical services', jobs: 32513, share: 0.055, usShare: 0.082, lq: 0.67 },
    { code: '23', label: 'Construction', jobs: 30943, share: 0.052, usShare: 0.058, lq: 0.9 },
    { code: '42', label: 'Wholesale trade', jobs: 27802, share: 0.047, usShare: 0.044, lq: 1.07 },
  ],
}

const ev = (id: string, employer: string, workers: number, days: number, city: string, state: string, cbsa: string | null, sector: IndustryEvent['sector']): IndustryEvent =>
  ({ id, employer, public: true, workers, date: ago(days), state, city, cbsa, sector, boardId: id === 'ev1' ? 'board1' : null })

const E1 = ev('ev1', 'Acme Mutual Insurance', 400, 3, 'Columbus', 'OH', '18140', '52')
const E2 = ev('ev2', 'Northwind Freight', 260, 6, 'Memphis', 'TN', '32820', '48-49')
const E3 = ev('ev3', 'Contoso Bank', 180, 20, 'Charlotte', 'NC', '16740', '52')
const E4 = ev('ev4', 'Fabrikam Parcel Hub', 140, 11, 'Indianapolis', 'IN', '26900', '48-49')

const sector = (code: SectorLayoffs['code'], w30: number, w90: number, prev: number, weeks: number[], largest: IndustryEvent[], cities: [string, string, string, number][]): SectorLayoffs => ({
  code, workers30: w30, notices30: Math.round(w30 / 90), workers90: w90, notices90: Math.round(w90 / 85), workersPrev90: prev, weeks,
  byState: [{ state: 'OH', city: null, cbsa: null, workers: Math.round(w90 * 0.2), notices: 4 }, { state: 'CA', city: null, cbsa: null, workers: Math.round(w90 * 0.18), notices: 6 }, { state: 'TX', city: null, cbsa: null, workers: Math.round(w90 * 0.12), notices: 3 }],
  byCity: cities.map(([city, state, cbsa, workers]) => ({ city, state, cbsa, workers, notices: 2 })),
  largest, recent: largest.filter((e) => Date.parse(e.date) > NOW.getTime() - 30 * 86_400_000),
})

const OPEN: Record<string, number> = { '13-1031': 22, '41-3021': 14, '15-1252': 31, '43-4051': 18, '11-3031': 9, '13-2053': 6, '11-1021': 26, '43-1011': 12, '11-3071': 11, '43-9061': 8 }

export default async function Page({ searchParams }: { searchParams: Promise<{ empty?: string }> }) {
  const empty = !!(await searchParams).empty
  const data: IndustryTrackerData = {
    slug: 'demo-one-louisville-e8d04',
    orgName: 'One Louisville',
    region: { short: 'Louisville', name: REGION.name },
    readOnly: false,
    regionFig: REGION,
    suggestions: suggestIndustries(REGION),
    tracked: empty ? [] : ['52', '48-49'],
    layoffMin: 100,
    layoffs: {
      builtAt: NOW.toISOString(), mapped90: 1450, unmapped90: 1210,
      sectors: {
        '52': sector('52', 1240, 3120, 2410, [120, 80, 310, 95, 140, 260, 180, 75, 220, 190, 410, 150, 400], [E1, E3], [['Columbus', 'OH', '18140', 520], ['Charlotte', 'NC', '16740', 410], ['Hartford', 'CT', '25540', 300]]),
        '48-49': sector('48-49', 980, 2650, 2900, [200, 150, 90, 300, 240, 170, 210, 160, 130, 190, 220, 180, 260], [E2, E4], [['Memphis', 'TN', '32820', 610], ['Indianapolis', 'IN', '26900', 340]]),
      },
    },
    openBySoc: OPEN,
    todos: empty ? [] : [E1, E2, E4],
    focus: 'ev1',
    links: {},
    nextSteps: Object.fromEntries((['52', '48-49'] as const).map((c) => [c, nextStepFor({
      affected: affectedFromPattern(industryOccupations(c, 15)), openBySoc: OPEN, exposure: new Map([['13-1031', { title: 'Claims adjusters', score: 0.08 }], ['43-4051', { title: 'Customer service representatives', score: 0.7 }], ['13-2053', { title: 'Insurance underwriters', score: 0.06 }]]),
      similar: { '43-4051': [{ soc: '13-1031', score: 0.66, shared: ['Customer and personal service'] }], '13-1031': [{ soc: '13-2053', score: 0.73, shared: ['Mathematics'] }] },
      catalog: [{ id: 'c1', title: 'AI tools for your job', provider: 'Built by NextChapter for this region (sample)', hours: 6, skills: ['AI tools', 'Prompt writing'], functions: [], url: null }], basis: 'industry',
    })])),
    home: { city: 'Louisville', state: 'KY' },
    boardHref: '/jobs/region/louisville-ky',
    boards: { board1: { name: 'Central Ohio Workforce Board', website: 'https://example.com', pageUrl: 'https://launchyournextchapter.com/workforce-boards/ohio/central-ohio-workforce-board' } },
    now: NOW,
  }
  return (
    <main className="mx-auto max-w-5xl p-8">
      <IndustryTrackerView data={data} actions={{ save: previewSave, createLink: previewCreateLink, markDone: previewMarkDone }} />
    </main>
  )
}
