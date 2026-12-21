// Preview of the "Come home" alumni campaign (src/lib/alumni/come-home.ts) with sample data and no database:
//   http://localhost:3000/dev-preview/come-home            the public page (/i/<org>/come-home?c=<key>), ?from=16980 for Chicago
//   http://localhost:3000/dev-preview/come-home?view=new   the college's partner space before the campaign starts
//   http://localhost:3000/dev-preview/come-home?view=live  the college's partner space with the campaign live
//   http://localhost:3000/dev-preview/come-home?view=welcome  the welcome step's two extra questions

import { ComeHomeView } from '@/components/alumni/ComeHomeView'
import { ComeHomeSignUpBox } from '@/components/alumni/ComeHomeClient'
import { ComeHomePanel } from '@/components/alumni/ComeHomePanel'
import { WelcomeForm } from '@/components/higher-ed/WelcomeForm'
import { comeHomeLines, newsletterBlock, parseAlumniList } from '@/lib/alumni/come-home'
import { metroOptions } from '@/lib/market/area-costs'
import type { NewcomerItem } from '@/lib/newcomers/core'

const item = (id: string, o: Partial<NewcomerItem>): NewcomerItem => ({ id, kind: 'incentive', level: 'city', title: id, whoQualifies: null, amount: null, url: 'https://example.org/', verifiedOn: null, active: true, position: 0, source: null, suggested: false, acceptsApplications: false, workTrack: null, housing: null, fields: [], ...o })
// Sample rows only.
const HELP = [
  item('dpa', { title: 'Down Payment Assistance Program', amount: "Partially forgivable 0% loan, up to 20% of the purchase price (see the city's page for the current limit)", whoQualifies: 'Household income at or below 80% AMI' }),
  item('jcps', { level: 'employer', title: 'Sample teacher relocation grant', amount: '$2,000–$4,000', whoQualifies: 'Teachers placed in the district' }),
  item('state', { level: 'state', title: 'Sample remote-worker program', amount: 'Sample amount', whoQualifies: 'Sample eligibility' }),
]
const JOBS = [
  { id: 'j1', title: 'Senior Financial Analyst', company: 'Sample Health Partners', pay: '$85k–$105k a year' },
  { id: 'j2', title: 'Accounting Manager', company: 'Riverbend Logistics Co.', pay: '$95k–$120k a year' },
  { id: 'j3', title: 'FP&A Manager', company: 'Keystone Mutual Insurance', pay: null },
  { id: 'j4', title: 'Staff Accountant', company: 'Ironvale Manufacturing', pay: '$60k–$72k a year' },
  { id: 'j5', title: 'Treasury Analyst', company: 'Sample Bank of Kentucky', pay: '$70k–$88k a year' },
]
const HERE = { name: 'Louisville', rpp: 93.1, rent: 1116, home: 248700, payMed: 78000, payAdj: 61000 }
const CHICAGO = { name: 'Chicago', rpp: 103.6, rent: 1452, home: 328000, payMed: 84000, payAdj: 55000 }
const URL = 'https://launchyournextchapter.com/i/demo-one-louisville-e8d04/c/comehome-university-of-louisville'

async function done() {
  'use server'
  return { ok: true, message: 'Sent 212 invitations in your college’s name; 38 skipped. Each alum gets one, and at most one reminder.' }
}
async function signUp() {
  'use server'
  return { ok: true as const, emailed: true }
}
async function preview(text: string) {
  'use server'
  const rows = parseAlumniList(text)
  return { rows: rows.map((r, i) => (r.status === 'ok' && i % 3 === 1 ? { ...r, status: 'in_region' as const } : r)) }
}
async function list() {
  'use server'
  return { ready: 1840, skipped: 610, total: 2450 }
}
async function welcome() {
  'use server'
  return null
}
const ACTIONS = { start: done, preview, invite: done, previewCollegeList: list, inviteCollegeList: done, remind: done }

export default async function Preview({ searchParams }: { searchParams: Promise<{ view?: string; from?: string }> }) {
  const sp = await searchParams
  if (sp.view === 'new' || sp.view === 'live') {
    const live = sp.view === 'live'
    return (
      <main className="mx-auto max-w-3xl space-y-8 p-8">
        <div>
          <h2 className="text-lg font-semibold">University of Louisville</h2>
          <p className="text-sm text-muted-foreground">College · Confirmed by One Louisville on Dec 1, 2026</p>
        </div>
        <ComeHomePanel
          slug="demo-one-louisville-e8d04"
          partnerId="demo"
          college="University of Louisville"
          org="One Louisville"
          region="Greater Louisville"
          url={live ? URL : null}
          newsletter={live ? newsletterBlock({ college: 'University of Louisville', region: 'Greater Louisville', org: 'One Louisville', url: URL }) : null}
          invited={live ? 212 : 0}
          lines={comeHomeLines(live ? { invited: 212, signedUp: 34, moved: 4, hired: 0 } : { invited: 0, signedUp: 0, moved: 0, hired: 0 })}
          remindable={live ? 151 : 0}
          collegeList={live}
          readOnly={false}
          actions={ACTIONS}
        />
      </main>
    )
  }
  if (sp.view === 'welcome') {
    return (
      <main className="mx-auto max-w-xl space-y-6 px-4 py-10">
        <h1 className="text-2xl font-semibold tracking-tight">Welcome, Jordan</h1>
        <p className="text-sm text-muted-foreground">A few choices about what One Louisville sees. You can change them any time.</p>
        <WelcomeForm action={welcome} collegeName="One Louisville" workforce comeHome={{ college: 'University of Louisville', region: 'Greater Louisville' }} />
      </main>
    )
  }
  const chicago = sp.from === '16980'
  return (
    <ComeHomeView
      org={{ id: 'demo', slug: 'demo-one-louisville-e8d04', name: 'One Louisville', logoUrl: null, accentColor: '#1f5f8b' }}
      college="University of Louisville"
      partnerId="demo"
      campaignLink="comehome-university-of-louisville"
      region="Greater Louisville"
      city="Louisville"
      field={{ soc: '13', label: 'Business and finance' }}
      fieldMatched
      jobs={JOBS}
      jobsHref="/jobs/region/louisville-ky"
      here={HERE}
      from={chicago ? CHICAGO : null}
      fromCbsa={chicago ? '16980' : null}
      options={metroOptions().filter((m) => m.code !== '31140')}
      sources="Sample sources"
      incentives={HELP}
      ask={
        <ComeHomeSignUpBox
          headline="University of Louisville alumni: start your move home"
          sentence="A free NextChapter account from One Louisville: jobs in Louisville that fit you, a weekly email with new ones, and the help on offer when you move."
          action={signUp}
          orgId="demo"
          campaignLink="comehome-university-of-louisville"
          partnerId="demo"
        />
      }
    />
  )
}
