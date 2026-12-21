'use client'

// Preview of the region board's owner tools (Talent Hub › Board curation, Board results, Newsletter and posts) with sample data and
// no database: fictional employers and jobs. Open http://localhost:3000/dev-preview/board-owner (?tab=results or ?tab=news).

import { useSearchParams } from 'next/navigation'
import { Suspense } from 'react'
import { BoardCurationView, BoardNewsView, BoardResultsView } from '@/components/higher-ed/BoardOwnerViews'
import { EMPTY_CURATION, boardMonths, lastMonths, newsletterBlock } from '@/lib/regions/board-owner'
import type { BoardResult } from '@/app/i/[slug]/(portal)/board-owner-actions'

const NOW = new Date('2026-12-21T15:00:00Z')
const wait = async (): Promise<BoardResult> => {
  await new Promise((r) => setTimeout(r, 500))
  return { ok: true, message: 'Saved. The board and the embed show it within the hour.' }
}
const EMPLOYERS = ['Riverbend Health', 'Ohio Valley Logistics', 'Falls City Bank', 'Bluegrass Bourbon Co', 'Derby Manufacturing', 'Cardinal Software', 'Main Street Insurance', 'Kentucky Kitchens', 'Southern Indiana Schools', 'Portland Builders']
const TITLES = ['Registered Nurse', 'Warehouse Supervisor', 'Financial Analyst', 'Maintenance Technician', 'Software Engineer', 'Claims Specialist', 'Line Cook', 'Teacher', 'Project Manager', 'Accountant']
const JOBS = TITLES.map((t, i) => ({ id: `j${i}`, title: t, company: EMPLOYERS[i], city: i % 3 ? 'Louisville' : 'Jeffersonville', pinned: i === 4 }))
const CURATION = { ...EMPTY_CURATION, hide: ['portland builders'], pinned: ['j4'] }
const months = lastMonths(12, NOW)
const MONTHS = boardMonths(
  Array.from({ length: 46 }, (_, i) => new Date(+NOW - i * 7.5 * 86_400_000)),
  Array.from({ length: 140 }, (_, i) => ({ postedAt: new Date(+NOW - i * 2.5 * 86_400_000), views: 40 + (i % 7) * 11, applications: 3 + (i % 5), filled: i % 3 === 0 ? 'yes' : i % 3 === 1 ? 'no' : null, viaBoard: i % 6 === 0 ? 'yes' : i % 3 === 0 ? 'unsure' : null })),
  months,
)
const RESULT_JOBS = JOBS.slice(0, 6).map((j, i) => ({ id: j.id, title: j.title, company: j.company, posted: `Dec ${18 - i * 3}, 2026`, open: i > 1, views: 120 - i * 14, applications: 14 - i, filled: (i === 0 ? 'yes' : i === 1 ? 'no' : null) as 'yes' | 'no' | null, viaBoard: (i === 0 ? 'yes' : null) as 'yes' | null, asked: i < 3 }))
const BLOCK = newsletterBlock({
  regionName: 'Greater Louisville', orgName: 'One Louisville', boardUrl: 'https://launchyournextchapter.com/jobs/region/louisville-ky', alertsUrl: 'https://launchyournextchapter.com/jobs/region/louisville-ky/alerts', monthLabel: 'December 2026',
  jobs: JOBS.slice(0, 5).map((j) => ({ title: j.title, company: j.company, city: j.city, url: `https://launchyournextchapter.com/jobs/${j.id}` })),
  employers: [{ name: 'Riverbend Health', jobs: 212 }, { name: 'Ohio Valley Logistics', jobs: 148 }, { name: 'Falls City Bank', jobs: 96 }],
  newJobs: 3184, priorJobs: 2950,
})

function Preview() {
  const tab = useSearchParams().get('tab') ?? 'curation'
  return (
    <main className="mx-auto max-w-6xl p-6">
      <p className="mb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">Talent Hub › Jobs</p>
      <h1 className="mb-6 text-2xl font-bold text-navy">{tab === 'results' ? 'Board results' : tab === 'news' ? 'Newsletter and posts' : 'Board curation'}</h1>
      {tab === 'results' ? (
        <BoardResultsView months={MONTHS} jobs={RESULT_JOBS} staff tracking csvHref="#" />
      ) : tab === 'news' ? (
        <BoardNewsView block={BLOCK} monthLabel="December 2026" alertCount={86} alertsUrl="https://launchyournextchapter.com/jobs/region/louisville-ky/alerts" staff />
      ) : (
        <BoardCurationView
          regionName="Greater Louisville"
          boardUrl="https://launchyournextchapter.com/jobs/region/louisville-ky"
          embedUrl="https://launchyournextchapter.com/embed/region-jobs/louisville-ky"
          curation={CURATION}
          employers={EMPLOYERS.map((n, i) => ({ key: n.toLowerCase(), name: n, jobs: 220 - i * 19 }))}
          jobs={JOBS}
          pinnedJobs={JOBS.filter((j) => j.pinned)}
          shown={7412}
          total={7530}
          readOnly={false}
          actions={{ mode: wait, employer: wait, pin: wait, filledAsk: wait }}
        />
      )}
    </main>
  )
}

export default function BoardOwnerPreview() {
  return (
    <Suspense>
      <Preview />
    </Suspense>
  )
}
