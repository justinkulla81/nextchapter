// Preview of the AI and retraining layer with no database: "AI and your workforce" (Talent Hub › Market and the Market tracker
// report), a layoff's "Next step" card for staff and for the public landing page, and a member's "Your next step" Home note.
// The OEWS employment and exposure rows are the real Louisville metro figures (BLS OEWS May 2025, Anthropic Economic Index, read
// 2026-12-21); open-job counts, AI-skill counts, pay and the catalog are samples. Open http://localhost:3000/dev-preview/ai-workforce

import { AiWorkforceSection } from '@/components/workforce/AiWorkforceSection'
import { NextStepCard } from '@/components/workforce/NextStepCard'
import { HomeNote } from '@/components/candidate/HomeNote'
import { buildAiWorkforce, memberNextStep, nextStepFor, affectedFromPattern, nextStepLine, type CatalogItem, type SimilarBySoc } from '@/lib/workforce/ai-retraining'
import { industryOccupations } from '@/lib/workforce/industries'
import type { ExposureMap } from '@/lib/skills/ai-exposure'

// [soc6, employment, median wage, exposure score or null, title]
const OEWS: [string, number, number | null, number | null, string][] = [
  ['11-1021', 16830, 89140, 0.1378, 'General and Operations Managers'], ['41-4012', 5860, 70800, 0.6279, 'Sales Representatives, Wholesale and Manufacturing'],
  ['13-2011', 4590, 76320, 0.3478, 'Accountants and Auditors'], ['13-1071', 3680, 71880, 0.4034, 'Human Resources Specialists'],
  ['13-1082', 3630, 82660, null, 'Project Management Specialists'], ['11-9111', 3010, 112070, 0.0659, 'Medical and Health Services Managers'],
  ['15-1252', 2770, 110270, 0.288, 'Software Developers'], ['11-2022', 2710, 137880, 0.0433, 'Sales Managers'], ['11-3031', 2670, 136970, 0.3907, 'Financial Managers'],
  ['15-1211', 2340, 97970, 0.2763, 'Computer Systems Analysts'], ['13-1161', 2290, 63280, 0.6483, 'Market Research Analysts and Marketing Specialists'],
  ['13-1151', 2110, 63270, 0.2793, 'Training and Development Specialists'], ['17-2112', 2000, 95370, 0.0367, 'Industrial Engineers'], ['23-1011', 2000, 124530, 0.1673, 'Lawyers'],
  ['11-3051', 1930, 111440, 0.0132, 'Industrial Production Managers'], ['13-1111', 1910, 91560, 0.2435, 'Management Analysts'],
  ['13-1031', 1910, 72510, 0.0818, 'Claims Adjusters, Examiners, and Investigators'], ['13-1199', 1910, 65680, 0.1846, 'Business Operations Specialists, All Other'],
  ['13-1041', 1550, 71120, 0.1211, 'Compliance Officers'], ['11-9032', 1380, 115400, 0.0525, 'Education Administrators, K-12'], ['17-2141', 1320, 99290, 0.0813, 'Mechanical Engineers'],
  ['11-3021', 1280, 150710, 0.1559, 'Computer and Information Systems Managers'], ['13-2051', 1200, 77700, 0.5716, 'Financial and Investment Analysts'],
  ['13-2072', 1120, 64460, 0.1857, 'Loan Officers'], ['11-3071', 1050, 98040, 0.0956, 'Transportation, Storage, and Distribution Managers'],
  ['11-9141', 1040, 58980, 0.1653, 'Property, Real Estate, and Community Association Managers'], ['11-9021', 970, 101780, 0.1186, 'Construction Managers'],
  ['17-2051', 940, 102650, 0.0081, 'Civil Engineers'], ['11-2021', 920, 136350, 0.3195, 'Marketing Managers'], ['13-1081', 900, 63880, 0.1571, 'Logisticians'],
  ['27-1024', 820, 57340, 0.3672, 'Graphic Designers'], ['27-3031', 820, 61640, 0.453, 'Public Relations Specialists'], ['13-1051', 810, 77000, 0, 'Cost Estimators'],
  ['11-3121', 730, 122360, 0, 'Human Resources Managers'], ['13-2052', 670, 72760, 0.3504, 'Personal Financial Advisors'], ['15-1212', 650, 106760, 0.4859, 'Information Security Analysts'],
  ['15-2051', 650, 99980, 0.4605, 'Data Scientists'], ['13-2053', 430, 76450, 0.0625, 'Insurance Underwriters'], ['13-2041', 160, 63020, 0.1685, 'Credit Analysts'],
  ['13-2031', 100, 87770, 0.0672, 'Budget Analysts'], ['15-2041', 80, 112540, 0.2107, 'Statisticians'], ['43-4051', 0, null, 0.7, 'Customer Service Representatives'],
]
const EXPOSURE: ExposureMap = new Map(OEWS.filter((r) => r[3] !== null).map((r) => [r[0], { title: r[4], score: r[3] as number }]))

// Sample counts (fictional): the region's open jobs by occupation, and how many of those read in full ask for an AI skill.
const OPEN: Record<string, number> = {
  '11-1021': 210, '13-2011': 96, '13-1071': 44, '13-1082': 71, '11-9111': 63, '15-1252': 88, '11-3031': 37, '15-1211': 29, '13-1161': 33, '13-1111': 41,
  '13-1031': 22, '13-1041': 25, '13-2051': 19, '13-2072': 12, '11-3071': 28, '13-1081': 31, '13-2053': 7, '13-2041': 9, '43-4051': 140, '41-3021': 14, '43-1011': 55,
}
const AI_BY_SOC = Object.fromEntries(Object.entries(OPEN).map(([s, n]) => [s, { full: Math.round(n * 0.6), ai: Math.round(n * 0.6 * (EXPOSURE.get(s)?.score ?? 0.1) * 0.5) }]))

const SIMILAR: SimilarBySoc = {
  '13-1031': [{ soc: '13-2053', score: 0.73, shared: ['Customer and personal service', 'Mathematics'] }, { soc: '13-2072', score: 0.71, shared: ['Customer and personal service', 'Mathematics'] }, { soc: '13-1041', score: 0.68, shared: ['Administrative', 'Law and government'] }],
  '13-2011': [{ soc: '13-2051', score: 0.84, shared: ['Economics and accounting', 'Mathematics'] }, { soc: '13-2031', score: 0.82, shared: ['Economics and accounting'] }, { soc: '13-2041', score: 0.78, shared: ['Economics and accounting', 'Mathematics'] }],
  '43-4051': [{ soc: '13-1031', score: 0.66, shared: ['Customer and personal service'] }, { soc: '13-2072', score: 0.62, shared: ['Customer and personal service'] }],
  '13-2051': [{ soc: '13-2011', score: 0.84, shared: ['Economics and accounting', 'Mathematics'] }, { soc: '11-3031', score: 0.8, shared: ['Economics and accounting'] }],
}

const CATALOG: CatalogItem[] = [
  { id: 'c1', title: 'AI tools for your job', provider: 'Built by NextChapter for this region (sample)', hours: 6, skills: ['AI tools', 'Prompt writing', 'Research'], functions: [], url: null },
  { id: 'c2', title: 'Data analytics with spreadsheets and SQL', provider: 'Online course provider (sample)', hours: 60, skills: ['SQL', 'Excel', 'Data visualization'], functions: ['Finance', 'Operations', 'Data & Analytics', 'Marketing'], url: null },
  { id: 'c3', title: 'Job search bootcamp', provider: 'Louisville job center (sample)', hours: 16, skills: ['Interviewing', 'Résumé writing', 'Networking'], functions: [], url: null },
]

const HOME = { city: 'Louisville', state: 'KY' }

export default function Page() {
  const ai = buildAiWorkforce({
    regionName: 'Louisville',
    oews: { year: 2025, rows: OEWS.map(([soc6, employment, median]) => ({ soc6, employment, median })) },
    exposure: EXPOSURE,
    openBySoc: OPEN,
    aiBySoc: AI_BY_SOC,
    aiPay: { nAi: 184, medAi: 112000, nBase: 1460, medBase: 86500 },
    jobsAt: '2026-12-21T06:00:00Z',
  })
  const step = nextStepFor({ affected: affectedFromPattern(industryOccupations('52', 15)), openBySoc: OPEN, similar: SIMILAR, exposure: EXPOSURE, catalog: CATALOG, basis: 'industry' })
  const own = nextStepFor({ affected: [{ soc: '13-2051', share: 1 }], openBySoc: OPEN, similar: SIMILAR, exposure: EXPOSURE, catalog: CATALOG, basis: 'role', limit: 1 })
  const note = memberNextStep(own, { region: 'Louisville', orgName: 'One Louisville', home: HOME, startHref: () => '#' })
  return (
    <main className="mx-auto max-w-5xl space-y-12 p-8">
      <section className="space-y-3">
        <p className="text-xs font-semibold tracking-widest text-muted-foreground uppercase">Talent Hub › Market › AI and your workforce</p>
        <AiWorkforceSection data={ai} />
      </section>

      <section className="space-y-3">
        <p className="text-xs font-semibold tracking-widest text-muted-foreground uppercase">Industry layoff kit and layoff to-do (staff)</p>
        <div className="space-y-2 rounded-lg border border-border bg-card p-4">
          <p className="text-sm"><span className="font-medium">Acme Mutual Insurance</span> · 400 workers · Columbus, OH · Dec 18</p>
          <p className="text-sm">{nextStepLine(step, 'Louisville')}</p>
          <NextStepCard step={step} region="Louisville" home={HOME} boardHref="/jobs/region/louisville-ky" audience="staff" />
        </div>
      </section>

      <section className="space-y-3">
        <p className="text-xs font-semibold tracking-widest text-muted-foreground uppercase">Public landing page (no price, no employer)</p>
        <div className="rounded-xl border border-border bg-white p-4">
          <h2 className="font-display text-2xl font-semibold">A next step from finance and insurance</h2>
          <div className="mt-4"><NextStepCard step={step} region="Louisville" home={HOME} boardHref="/jobs/region/louisville-ky" audience="public" /></div>
        </div>
      </section>

      <section className="space-y-3">
        <p className="text-xs font-semibold tracking-widest text-muted-foreground uppercase">Member Home: the one note (a financial analyst who came in through rapid response)</p>
        {note && <HomeNote kind="next_step" variant="paper" title={note.title} why={note.why} startLabel={note.startLabel} startHref={note.startHref} whyDetail={note.whyDetail} />}
      </section>
    </main>
  )
}
