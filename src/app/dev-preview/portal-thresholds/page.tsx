import { Activity, FirstCampaignLink, GapLineView } from '@/components/higher-ed/screens-reports'
import { EnoughDataNote, FirstCheckinsLine } from '@/components/workforce/EnoughData'
import { ThisWeekBlock } from '@/components/org-feed/ThisWeekBlock'
import { MemberDirectory } from '@/components/employer-plans/MemberDirectory'
import { MemberValueSection } from '@/emails/member-value-section'
import { PartnerBenefitsView } from '@/components/partners/PartnerBenefitsPanel'
import { buildActivityReport, monthPeriod, OTHER, REGION, type PersonRow } from '@/lib/workforce/edo-reports'
import { dossierLine, reportQuarter } from '@/lib/workforce/member-value-report'
import { sampleSection } from '@/lib/workforce/member-value-report-server'
import { SAMPLE_BOX, SAMPLE_ENTRY } from '../partner-benefits/sample'

// A new organization's first months (src/lib/regions/portal-thresholds.ts) with SAMPLE figures (made up, for layout only).
// ?v=activity (real, few sign-ups) | activity-demo | campaign | checkins | home | value | directory | partner
export default async function Page({ searchParams }: { searchParams: Promise<{ v?: string }> }) {
  const { v = 'activity' } = await searchParams
  const NOW = new Date('2026-12-21T12:00:00Z')
  const d = (s: string) => new Date(`${s}T12:00:00Z`)
  const p = (n: number, over: Partial<PersonRow>): PersonRow[] => Array.from({ length: n }, () => ({ listedAt: d('2026-12-01'), joinedAt: d('2026-12-03'), market: REGION, openToMove: false, firstResumeAt: null, applications: [], landedAt: null, ...over }))
  const few = [...p(4, { origin: 'mover', market: OTHER, movingHere: true, applications: [d('2026-12-08')] }), ...p(1, { origin: 'returner', market: OTHER }), ...p(9, { origin: 'local' })]
  const r = buildActivityReport({ people: few, period: monthPeriod(NOW), prior: monthPeriod(NOW, 1), links: [], counts: new Map(), suggested: null, boardViews: 16, boardVisits: [{ source: 'search', visits: 11 }, { source: 'direct', visits: 5 }], trackingFrom: '2026-12-21' })
  r.glance = { openJobs: 1842, employers: 311, jobViews: 16 }
  const Q = reportQuarter(new Date('2027-01-05T13:00:00Z'))
  const ORG = { id: 'demo', name: 'One Louisville', programBrandName: null, logoUrl: null, accentColor: '#c8102e', slug: 'demo-one-louisville-e8d04' }
  const smallMember = { ...sampleSection(ORG, 'the Louisville area', Q), companyName: 'Ohio Valley Logistics (sample)', jobs: 2, views: 1, applications: 0, relocatorPeople: 0, dossiers: dossierLine(null), relocators: { counted: false, text: '48 people are searching for logistics and operations roles in the Louisville area.' } }
  const noJobs = { ...smallMember, companyName: 'Bluegrass Print Co. (sample)', jobs: 0, cta: { ...smallMember.cta, kind: 'post' as const, line: 'You had no jobs on the board last quarter. Post one and it reaches everyone looking here, relocators included.', button: 'Post a job' } }
  const now = NOW.getTime()
  const feed = [
    { id: 'f1', kind: 'layoff', title: 'Layoff filed: Riverbend Logistics, 84 jobs in Jefferson County', body: 'Plan a response while people are still on the payroll.', href: '#', priority: 'action' as const, createdAt: new Date(now - 2 * 3600_000).toISOString(), unread: true, sample: true },
    { id: 'f2', kind: 'campaign_visit', title: 'Dallas LinkedIn ad passed 100 visits', body: '12 sign-ups so far.', href: '#', priority: 'normal' as const, createdAt: new Date(now - 26 * 3600_000).toISOString(), unread: false, sample: true },
    { id: 'f3', kind: 'funding', title: 'New grant: Kentucky Talent Recruitment, due Feb 12', body: 'Fits your relocation program.', href: '#', priority: 'normal' as const, createdAt: new Date(now - 3 * 86_400_000).toISOString(), unread: false, sample: true },
  ]
  return (
    <main className="mx-auto max-w-6xl space-y-6 bg-white p-6">
      <p className="rounded bg-amber-50 px-3 py-2 text-xs text-amber-900">Dev preview: sample figures, made up for layout.</p>
      {(v === 'activity' || v === 'activity-demo') && (
        <article className="space-y-6">
          <h2 className="text-xl font-semibold">Monthly activity · {v === 'activity' ? 'a real organization, month 1' : 'the demo, same figures'}</h2>
          {v === 'activity-demo' && <GapLineView g={{ saying: { value: null, text: 'Fewer than 10' }, confirmed: null }} mode="demo" orgId="preview" orgName="One Louisville" demoNote />}
          <Activity r={r} split={v === 'activity' ? 'hide' : 'demo'} />
        </article>
      )}
      {v === 'campaign' && (
        <article className="space-y-6">
          <h2 className="text-xl font-semibold">Campaign report · before a link has 10 visits</h2>
          <FirstCampaignLink costShown links={['Dallas LinkedIn ad']}>
            <p className="text-sm text-muted-foreground">(The add-link form sits here.)</p>
          </FirstCampaignLink>
        </article>
      )}
      {v === 'checkins' && (
        <article className="space-y-6">
          <h2 className="text-xl font-semibold">Movers, Kept in region and Outcomes · before 10 check-ins</h2>
          <FirstCheckinsLine />
          <FirstCheckinsLine lead="Kept in region shows once 10 people report where their new job is." />
          <FirstCheckinsLine lead="Outcomes show once 10 people sign up through your layoff responses." />
          <EnoughDataNote />
        </article>
      )}
      {v === 'home' && (
        <div className="max-w-3xl space-y-6">
          <ThisWeekBlock institutionId="preview" items={feed} feedHref="#" now={now} />
          <ThisWeekBlock institutionId="preview" items={feed.map((f) => ({ ...f, createdAt: new Date(now - 20 * 86_400_000).toISOString() }))} feedHref="#" now={now} />
        </div>
      )}
      {v === 'value' && (
        <div className="grid gap-6 lg:grid-cols-2">
          {[smallMember, noJobs].map((s) => (
            <div key={s.companyName} className="rounded-lg border border-border bg-white p-6"><MemberValueSection s={s} /></div>
          ))}
        </div>
      )}
      {v === 'directory' && (
        <MemberDirectory
          slug="demo-one-louisville-e8d04"
          orgName="One Louisville"
          entries={[
            { id: 'a', name: 'Riverbend Health (sample)', industry: 'Health care', city: 'Louisville', state: 'KY', sponsored: true, about: null, logoUrl: null, employerPath: null, openJobs: 23 },
            { id: 'b', name: 'Ohio Valley Logistics (sample)', industry: 'Transportation and logistics', city: 'Louisville', state: 'KY', sponsored: false, about: null, logoUrl: null, employerPath: null, openJobs: 4 },
            { id: 'c', name: 'Bluegrass Print Co. (sample)', industry: 'Manufacturing', city: 'Jeffersonville', state: 'IN', sponsored: false, about: null, logoUrl: null, employerPath: null, openJobs: 0 },
          ]}
        />
      )}
      {v === 'partner' && (
        <PartnerBenefitsView
          org={{ id: 'preview', slug: 'demo-one-louisville-e8d04', name: 'One Louisville' }} regionName="Greater Louisville" preview={false} on
          months={['2026-11']} clicks={[]} clicksGate="hide"
          shown={{ entry: SAMPLE_ENTRY, box: SAMPLE_BOX, markets: { '19100': { name: 'Dallas', short: 'Dallas', states: ['TX'] } } }}
          pairs={[{ cbsa: '19100', label: 'Louisville vs Dallas', path: '/rankings/places/compare/louisville-ky-vs-dallas-tx' }]}
          now={NOW}
        />
      )}
    </main>
  )
}
