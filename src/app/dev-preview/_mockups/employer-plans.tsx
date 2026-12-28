import { PlanChooser } from '@/components/employer-plans/PlanChooser'
import { ApplicantTracker } from '@/components/employer-plans/ApplicantTracker'
import { OrgEmployerPlans } from '@/components/employer-plans/OrgEmployerPlans'
import { MemberDirectory } from '@/components/employer-plans/MemberDirectory'
import { StatTile } from '@/components/higher-ed/StatTile'
import { sampleApplicants } from '@/lib/employer/applicant-tracker-sample'
import { directoryOrder } from '@/lib/workforce/chamber-rules'
import { TalentSearch, type TalentView } from '@/components/employer-plans/TalentSearch'
import { CareersPageForm, JobSystemForm, TeamManager } from '@/components/employer-plans/ProTools'
import { MarketView } from '@/components/employer-plans/MarketView'
import { CareersPublicView } from '@/components/employer-plans/CareersPublicView'

// Employer plans, with sample data (dev only): a member company's plan page and applicant tracker, the organization's Employer
// plans page, and the public member directory. Fictional companies and people.

const frame = (title: string, children: React.ReactNode) => (
  <main className="mx-auto max-w-5xl space-y-6 p-6">
    <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
    {children}
  </main>
)

export function EmployerPlanPreview() {
  return frame(
    'Your plan',
    <PlanChooser slug="demo-one-louisville-e8d04" orgName="One Louisville" plan="FREE" billing="MONTH" requested={null} member discountPct={20} readOnly={false} />,
  )
}

const jobs = [
  { id: 'j1', title: 'Financial analyst', location: 'Louisville, KY' },
  { id: 'j2', title: 'HR generalist', location: 'Louisville, KY' },
]

export function ApplicantTrackerPreview() {
  const applicants = sampleApplicants(jobs.map((j) => ({ ...j, status: 'approved', createdAt: new Date() })), new Date('2026-12-21T12:00:00Z'))
  return frame(
    'Applicants',
    <div className="space-y-6">
      <section aria-label="Hiring report" className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatTile label="Open jobs" value={2} />
        <StatTile label="Applicants" value={applicants.length} />
        <StatTile label="Interviewing" value={applicants.filter((a) => a.stage === 'INTERVIEW').length} />
        <StatTile label="Filled through the board" value={applicants.filter((a) => a.stage === 'HIRED').length} note="Hires you marked, counted for One Louisville" />
      </section>
      <ApplicantTracker
        slug="demo-one-louisville-e8d04"
        companyName="Riverbend Health"
        jobs={jobs}
        applicants={applicants.map((a) => ({ ...a, appliedAt: a.appliedAt.toISOString() }))}
        readOnly={false}
        sample
        notOn={false}
        exportHref="#"
      />
    </div>,
  )
}

export function OrgEmployerPlansPreview() {
  const at = '2026-12-20T15:00:00Z'
  return frame(
    'Talent Hub › Employer plans',
    <div className="space-y-6">
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatTile label="Member companies" value={4} />
        <StatTile label="On a paid plan" value={2} />
        <StatTile label="Sponsors" value={1} />
        <StatTile label="Filled through the board" value={7} note="Hires employers marked in their trackers" />
      </section>
      <OrgEmployerPlans
        slug="demo-one-louisville-e8d04"
        canEdit
        lockedWhy={null}
        discountPct={20}
        directory
        directoryUrl="https://launchyournextchapter.com/i/demo-one-louisville-e8d04/members"
        companies={[
          { id: 'c1', name: 'Riverbend Health', industry: 'Health care', connected: true, plan: 'ENTERPRISE', billing: 'YEAR', member: true, sponsoredUntil: '2027-03-31T23:59:59Z', requested: null, filled: 4 },
          { id: 'c2', name: 'Ohio Valley Logistics', industry: 'Logistics', connected: true, plan: 'HIRING', billing: 'MONTH', member: true, sponsoredUntil: null, requested: null, filled: 3 },
          { id: 'c3', name: 'Bluegrass Credit Union', industry: 'Financial services', connected: true, plan: 'FREE', billing: 'MONTH', member: true, sponsoredUntil: null, requested: { plan: 'HIRING', billing: 'YEAR', at }, filled: 0 },
          { id: 'c4', name: 'Derby City Software', industry: 'Technology', connected: false, plan: 'FREE', billing: 'MONTH', member: false, sponsoredUntil: null, requested: { plan: 'OUTPLACEMENT', billing: 'MONTH', at }, filled: 0 },
        ]}
      />
    </div>,
  )
}

export function MemberDirectoryPreview() {
  const e = (id: string, name: string, industry: string, sponsored: boolean, about: string | null) => ({ id, name, industry, city: 'Louisville', state: 'KY', sponsored, about, logoUrl: null, employerPath: null })
  const entries = directoryOrder([
    e('c2', 'Ohio Valley Logistics', 'Logistics', false, 'Regional freight and warehousing, 600 people across three sites.'),
    e('c1', 'Riverbend Health', 'Health care', true, 'A community health system with two hospitals and 40 clinics.'),
    e('c3', 'Bluegrass Credit Union', 'Financial services', false, null),
    e('c5', 'Falls City Engineering', 'Engineering', false, 'Civil and structural engineering for public works.'),
  ])
  return frame(
    'One Louisville members',
    <MemberDirectory slug="demo-one-louisville-e8d04" orgName="One Louisville" entries={entries} />,
  )
}

// ── Hiring tools (sample data) ────────────────────────────────

const SLUG = 'demo-one-louisville-e8d04'
const person = (memberId: string, name: string, field: string, level: string, city: string, state: string, moving = false, summary: string | null = null, intro: TalentView['intro'] = null): TalentView => ({
  memberId,
  name,
  field,
  level,
  city,
  state,
  summary,
  movingHere: moving,
  movingWhen: moving ? '3–6 months' : null,
  openToRelocation: moving,
  intro,
})

export function TalentSearchPreview() {
  const people = [
    person('t1', 'Dana Whitfield', 'Finance', 'Director', 'Columbus', 'OH', true, 'Finance director who has run FP&A for two regional manufacturers; moving to be near family.'),
    person('t2', 'Marcus Bell', 'Operations', 'Manager', 'Louisville', 'KY', false, 'Plant operations manager, lean and safety programs, 40-person teams.'),
    person('t3', 'Priya Nair', 'Data & Analytics', 'IC', 'Jeffersonville', 'IN', false, null, { status: 'ACCEPTED', email: 'priya.nair.nctest@example.com' }),
    person('t4', 'Owen Carter', 'Human Resources', 'Manager', 'Nashville', 'TN', true, 'HR manager for a 600-person logistics company.'),
    person('t5', 'Lena Ortiz', 'Finance', 'Manager', 'Louisville', 'KY', false, null, { status: 'REQUESTED', email: null }),
    person('t6', 'Sam Okafor', 'Engineering', 'IC', 'Lexington', 'KY'),
  ]
  return frame('Talent search', <TalentSearch slug={SLUG} orgName="One Louisville" people={people} canAsk />)
}

export function CareersSetupPreview() {
  return frame(
    'Careers page',
    <div className="space-y-8">
      <CareersPageForm slug={SLUG} pageUrl="#" color="#1f4e79" intro="Bluegrass Freight moves goods for 300 Kentucky businesses. We hire drivers, planners and analysts, and we train people new to logistics." published canEdit />
      <JobSystemForm slug={SLUG} current={{ url: 'https://boards.greenhouse.io/bluegrassfreight', label: 'Greenhouse', status: '14 jobs near you at the last daily read' }} canEdit />
    </div>,
  )
}

export function CareersPublicPreview() {
  return (
    <CareersPublicView
      slug={SLUG}
      orgName="One Louisville"
      instName="One Louisville"
      instLogoUrl={null}
      isDemo
      brandColor="#1f4e79"
      intro="Bluegrass Freight moves goods for 300 Kentucky businesses. We hire drivers, planners and analysts, and we train people new to logistics."
      company={{ id: 'c1', name: 'Bluegrass Freight', industry: 'Logistics', city: 'Louisville', state: 'KY', logoUrl: null, about: null, website: null }}
      jobs={[
        { id: 'p1', title: 'Transportation planner', location: 'Louisville, KY', href: '#', external: false },
        { id: 'p2', title: 'Financial analyst', location: 'Louisville, KY', href: '#', external: true },
        { id: 'p3', title: 'Warehouse operations manager', location: 'Shepherdsville, KY', href: '#', external: true },
      ]}
    />
  )
}

export function MarketPreview() {
  return frame(
    'Pay and new hires',
    <MarketView
      slug={SLUG}
      orgName="One Louisville"
      welcomeUrl="#"
      roles={[
        { postingId: 'p1', title: 'Financial analyst', fn: 'Finance', group: 'MID_LEVEL', groupLabel: 'Mid-level', state: 'KY', posted: { low: 62000, high: 74000 }, market: { p25: 64000, p50: 72000, p75: 83000, geo: 'KY', sample: 212 }, verdict: 'in_line' },
        { postingId: 'p2', title: 'HR generalist', fn: 'Human Resources', group: 'MID_LEVEL', groupLabel: 'Mid-level', state: 'KY', posted: null, market: { p25: 52000, p50: 58000, p75: 66000, geo: 'US', sample: 1840 }, verdict: null },
        { postingId: 'p3', title: 'Operations manager', fn: 'Operations', group: 'MANAGER', groupLabel: 'Manager', state: 'KY', posted: { low: 70000, high: 78000 }, market: { p25: 82000, p50: 94000, p75: 108000, geo: 'KY', sample: 96 }, verdict: 'below' },
      ]}
      markets={[
        { fn: 'Finance', group: 'MID_LEVEL', groupLabel: 'Mid-level', state: 'KY', competitors: [{ companyName: 'Ohio Valley Health', open: 14, payMid: 78000 }, { companyName: 'River City Bank', open: 6, payMid: 70000 }, { companyName: 'Derby Mills', open: 4, payMid: null }] },
        { fn: 'Operations', group: 'MANAGER', groupLabel: 'Manager', state: 'KY', competitors: [{ companyName: 'Falls Logistics', open: 22, payMid: 91000 }, { companyName: 'Kentucky Appliance Works', open: 9, payMid: 97000 }] },
      ]}
      incentives={[
        { id: 'i1', kind: 'incentive', level: 'state', title: 'Kentucky relocation tax credit', whoQualifies: 'New residents who take a full-time job in the state', amount: 'Up to $5,000', url: '#', verifiedOn: '2026-12-01', active: true, position: 0, source: null, suggested: false, acceptsApplications: false, workTrack: null, housing: null, fields: [] },
        { id: 'i2', kind: 'incentive', level: 'city', title: 'Live in Lou welcome package', whoQualifies: 'Remote workers and new hires moving to Louisville', amount: null, url: '#', verifiedOn: null, active: true, position: 1, source: null, suggested: false, acceptsApplications: false, workTrack: null, housing: null, fields: [] },
      ]}
    />,
  )
}

export function TeamPreview() {
  return frame(
    'Colleagues and sites',
    <TeamManager
      slug={SLUG}
      companyName="Bluegrass Freight"
      locations={['Downtown office', 'Shepherdsville warehouse']}
      colleagues={[
        { id: 'k1', email: 'jo.hr.nctest1@example.com', roles: ['HIRING'], accepted: true, location: 'Downtown office' },
        { id: 'k2', email: 'ray.ops.nctest2@example.com', roles: ['HIRING', 'WORKFORCE'], accepted: false, location: 'Shepherdsville warehouse' },
      ]}
      canManage
      hiringConnected
    />,
  )
}
