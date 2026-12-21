// Preview of the mover-facing welcome page (/i/<slug>/newcomers) and the staff list (Talent Hub › Newcomer welcome), with sample
// data and no database. http://localhost:3000/dev-preview/newcomer-welcome (?view=staff for the staff screen, ?from=none for no city).

import { NewcomerWelcomeView } from '@/components/newcomers/NewcomerWelcomeView'
import { NewcomerListEditor, IntroRequestRow, type NewcomerActions } from '@/components/higher-ed/NewcomerForms'
import { publishedView, type NewcomerItem } from '@/lib/newcomers/core'
import { metroOptions } from '@/lib/market/area-costs'

const item = (id: string, o: Partial<NewcomerItem>): NewcomerItem => ({ id, kind: 'incentive', level: 'city', title: id, whoQualifies: null, amount: null, url: 'https://example.org/', verifiedOn: null, active: true, position: 0, source: null, suggested: false, acceptsApplications: false, workTrack: null, housing: null, fields: [], ...o })

// Sample rows only; the real list is what an organization's staff publish.
const ITEMS: NewcomerItem[] = [
  item('dpa', { level: 'city', title: 'Down Payment Assistance Program', amount: "Partially forgivable 0% loan, up to 20% of the purchase price (see the city's page for the current limit)", whoQualifies: 'Household income at or below 80% AMI, not currently owning a home', verifiedOn: '2026-12-18', position: 0, housing: 'buy' }),
  item('jcps', { level: 'employer', title: 'Teach Kentucky - JCPS Relocation Grant', amount: 'JCPS relocation $2,000-$4,000 plus a transition grant', whoQualifies: 'Teachers entering the Teach Kentucky cohort placed in JCPS', position: 1, workTrack: 'local_job', fields: ['education'], acceptsApplications: true }),
  item('state', { level: 'state', title: 'Sample remote-worker program', amount: 'Sample amount', whoQualifies: 'Sample eligibility', position: 2, workTrack: 'remote', acceptsApplications: true }),
  item('lou', { kind: 'link', level: 'other', title: 'Live in Lou', whoQualifies: 'Newcomer guides, City Champs and an events calendar', url: 'https://www.liveinlou.com/', position: 3 }),
  item('kw', { kind: 'link', level: 'other', title: 'KentuckianaWorks', whoQualifies: 'Free job search help, training and career services from the local workforce board', url: 'https://www.kentuckianaworks.org/', position: 4 }),
  item('norton', { level: 'employer', title: 'Norton Healthcare Scholars Tuition Assistance Program', whoQualifies: 'Students in health degrees in workforce-need areas', active: false, suggested: true, source: 'catalog:x', position: 5 }),
]
const HERE = { name: 'Louisville', rpp: 93.1, rent: 1116, home: 248700, payMed: 78000, payAdj: 61000 }
const CHICAGO = { name: 'Chicago', rpp: 103.6, rent: 1452, home: 328000, payMed: 84000, payAdj: 55000 }

async function ok() {
  'use server'
  return { ok: true, message: 'Saved.' }
}
const ACTIONS: NewcomerActions = { add: ok, update: ok, setActive: ok, move: ok, remove: ok, importCsv: ok, suggest: ok, answer: ok }

export default async function Preview({ searchParams }: { searchParams: Promise<{ view?: string; from?: string }> }) {
  const sp = await searchParams
  if (sp.view === 'staff') {
    return (
      <main className="mx-auto max-w-4xl space-y-6 p-8">
        <section className="space-y-2 rounded-lg border border-amber-200 bg-amber-50/60 p-4">
          <h3 className="font-semibold">Requests to answer (2, 1 overdue)</h3>
          <ul className="divide-y divide-border rounded-lg border border-border bg-card">
            <IntroRequestRow r={{ id: 'r1', name: 'Sam Rivera', email: 'nctest1@example.com', fromName: 'Chicago, IL', note: 'Product manager, moving in the spring with two kids.', createdAt: 'Dec 18', kind: 'application', resourceTitle: 'Sample remote-worker program', answers: 'Keeping my remote job · Buying · Technology · Household of 4', remote: true, due: { overdue: true, text: 'Overdue by 2 days' } }} orgName="One Louisville" actions={ACTIONS} canEdit orgId="demo" />
            <IntroRequestRow r={{ id: 'r2', name: 'Priya Shah', email: 'nctest2@example.com', fromName: 'Nashville, TN', note: null, createdAt: 'Dec 21', kind: 'intro', answers: null, remote: false, due: { overdue: false, text: 'Reply by Tue, Dec 22' } }} orgName="One Louisville" actions={ACTIONS} canEdit orgId="demo" />
          </ul>
        </section>
        <NewcomerListEditor items={ITEMS} suggestions={3} canEdit orgId="demo" actions={ACTIONS} />
      </main>
    )
  }
  const none = sp.from === 'none'
  return (
    <NewcomerWelcomeView
      org={{ id: 'demo', name: 'One Louisville', logoUrl: null, accentColor: '#1f5f8b' }}
      regionName="the Louisville region"
      view={publishedView(ITEMS)}
      items={ITEMS}
      here={HERE}
      from={none ? null : CHICAGO}
      fromCbsa={none ? null : '16980'}
      options={metroOptions()}
      sources="Census Bureau American Community Survey 2020-2024 (rent, home value) and Bureau of Economic Analysis regional price parities 2024; BLS Occupational Employment and Wage Statistics (white-collar pay)"
      intro={async () => {
        'use server'
        return { ok: true, message: 'Thanks, Sam. One Louisville has your request and will write back to nctest1@example.com.' }
      }}
      apply={async () => {
        'use server'
        return { ok: true, message: 'Sent, Sam. One Louisville has your application and aims to write back to nctest1@example.com within one business day. The program decides who qualifies.' }
      }}
      ask={<div className="rounded-3xl bg-navy p-5 text-white">[NextStepBox: the one registration ask]</div>}
    />
  )
}
