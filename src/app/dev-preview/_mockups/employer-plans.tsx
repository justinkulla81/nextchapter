import { PlanChooser } from '@/components/employer-plans/PlanChooser'
import { ApplicantTracker } from '@/components/employer-plans/ApplicantTracker'
import { OrgEmployerPlans } from '@/components/employer-plans/OrgEmployerPlans'
import { MemberDirectory } from '@/components/employer-plans/MemberDirectory'
import { StatTile } from '@/components/higher-ed/StatTile'
import { sampleApplicants } from '@/lib/employer/applicant-tracker-sample'
import { directoryOrder } from '@/lib/workforce/chamber-rules'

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
        <StatTile label="On Hiring or Hiring Pro" value={2} />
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
          { id: 'c1', name: 'Riverbend Health', industry: 'Health care', connected: true, plan: 'HIRING_PRO', billing: 'YEAR', member: true, sponsoredUntil: '2027-03-31T23:59:59Z', requested: null, filled: 4 },
          { id: 'c2', name: 'Ohio Valley Logistics', industry: 'Logistics', connected: true, plan: 'HIRING', billing: 'MONTH', member: true, sponsoredUntil: null, requested: null, filled: 3 },
          { id: 'c3', name: 'Bluegrass Credit Union', industry: 'Financial services', connected: true, plan: 'FREE', billing: 'MONTH', member: true, sponsoredUntil: null, requested: { plan: 'HIRING', billing: 'YEAR', at }, filled: 0 },
          { id: 'c4', name: 'Derby City Software', industry: 'Technology', connected: false, plan: 'FREE', billing: 'MONTH', member: false, sponsoredUntil: null, requested: null, filled: 0 },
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
