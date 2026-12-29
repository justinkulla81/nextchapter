import { ApplyPrompts } from '@/components/dashboard/one-board/ApplyPrompts'
import { ApplyCheck } from '@/components/dashboard/one-board/ApplyCheck'
import { PageHeader } from '@/components/candidate/PageHeader'
import { FlaggedDossierView } from '@/components/employer-plans/FlaggedDossierView'
import { ApplicantTracker } from '@/components/employer-plans/ApplicantTracker'
import { GetNoticedPanel } from '@/components/employer-plans/GetNoticedPanel'
import { WarnWebhooksPanel } from '@/components/warn/WarnWebhooksPanel'
import { StatTile } from '@/components/higher-ed/StatTile'
import MarketDigestCandidateEmail from '@/emails/market-digest-candidate'
import MarketDigestEmployerEmail from '@/emails/market-digest-employer'
import { followUpMailto, followUpNote } from '@/lib/get-noticed/rules'
import { createEmployerWebhookAction, deleteEmployerWebhookAction, setEmployerWebhookActiveAction, testEmployerWebhookAction } from '@/app/i/[slug]/(portal)/get-noticed-actions'
import { createWarnWebhookAction, deleteWarnWebhookAction, setWarnWebhookActiveAction, testWarnWebhookAction } from '@/app/i/[slug]/(portal)/warn-webhook-actions'

// Get noticed (src/lib/get-noticed/), with sample data (dev only). Fictional people and companies; nothing here is saved.

const SLUG = 'demo-one-louisville-e8d04'
const note = followUpNote({ firstName: 'Jordan', lastName: 'Example', jobTitle: 'Financial analyst', companyName: 'Riverbend Health', appliedAt: new Date('2026-12-07T15:00:00Z') })

const frame = (title: string, children: React.ReactNode) => (
  <main className="mx-auto max-w-5xl space-y-6 p-6">
    <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
    {children}
  </main>
)

/** Home, the existing "Did you apply?" box with the Get noticed lines in it (no new card). */
export function HomeNoticedPreview() {
  return frame(
    'Home: Did you apply? with Get noticed',
    <div className="max-w-2xl space-y-6">
      <ApplyPrompts
        prompts={[{ trackedJobId: 't1', title: 'Financial analyst', companyName: 'Riverbend Health', clickedOn: 'Dec 14' }]}
        noticed={{
          offers: [{ trackedJobId: 't2', title: 'HR generalist', companyName: 'Ohio Valley Logistics' }],
          seen: [{ id: 'f1', companyName: 'Bluegrass Credit Union', jobTitle: 'Senior accountant', seenOn: 'Dec 18' }],
          nudges: [{ id: 'f2', companyName: 'Riverbend Health', jobTitle: 'Financial analyst', ...note }],
        }}
      />
    </div>,
  )
}

/** The weekly email's "Did you apply?" link opens this page; the answer saves on the button. */
export function ApplyCheckPreview() {
  return (
    <main className="mx-auto max-w-3xl space-y-6 p-6">
      <PageHeader title="Did you apply to Financial analyst at Riverbend Health?" intro="Telling us keeps My jobs right, and lets us help the employer notice you." />
      <ApplyCheck trackedJobId="t1" picked="applied" already={false} offers={[]} />
    </main>
  )
}

export function ApplyCheckOfferPreview() {
  return (
    <main className="mx-auto max-w-3xl space-y-6 p-6">
      <PageHeader title="Did you apply to Financial analyst at Riverbend Health?" intro="Telling us keeps My jobs right, and lets us help the employer notice you." />
      <ApplyCheck trackedJobId="t1" picked="applied" already offers={[{ trackedJobId: 't1', title: 'Financial analyst', companyName: 'Riverbend Health' }]} />
    </main>
  )
}

/** The employer's signed link: the Dossier the person shared with that one company. */
export function FlaggedDossierPreview() {
  return (
    <main className="mx-auto max-w-2xl space-y-6 px-4 py-10">
      <p className="font-semibold">One Louisville</p>
      <FlaggedDossierView
        org="One Louisville"
        d={{
          name: 'Jordan Example',
          jobTitle: 'Financial analyst',
          companyName: 'Riverbend Health',
          appliedAt: '2026-12-07T15:00:00Z',
          title: 'Senior financial analyst',
          years: 9,
          place: 'Louisville, KY',
          summary:
            'I build the forecasting and reporting that lets operators make decisions a week sooner. Nine years in healthcare finance, most recently leading the monthly close for a 12-site clinic group.',
          linkedInUrl: 'https://www.linkedin.com/in/example',
        }}
      />
      <p className="text-xs text-muted-foreground">powered by NextChapter</p>
    </main>
  )
}

const jobs = [
  { id: 'j1', title: 'Financial analyst', location: 'Louisville, KY' },
  { id: 'j2', title: 'HR generalist', location: 'Louisville, KY' },
]

/** Employer view › Applicants: a flagged person from the board, and the Get noticed settings under the tracker. */
export function EmployerApplicantsNoticedPreview() {
  const at = '2026-12-14T15:00:00Z'
  const applicants = [
    { id: 'row:a1', postingId: 'j1', source: 'FLAGGED' as const, dossierUrl: '#', seen: false, name: 'Jordan Example', email: null, phone: null, linkedInUrl: null, location: null, stage: 'NEW' as const, note: null, appliedAt: at },
    { id: 'row:a2', postingId: 'j1', source: 'FLAGGED' as const, dossierUrl: '#', seen: true, name: 'Casey Sample', email: null, phone: null, linkedInUrl: null, location: null, stage: 'REVIEWING' as const, note: null, appliedAt: '2026-12-09T15:00:00Z' },
    { id: 'app:a3', postingId: 'j1', source: 'APPLIED' as const, name: 'Riley Test', email: 'riley@example.com', phone: null, linkedInUrl: null, location: 'Louisville, KY', stage: 'INTERVIEW' as const, note: null, appliedAt: '2026-12-02T15:00:00Z' },
  ]
  return frame(
    'Applicants',
    <div className="space-y-6">
      <section aria-label="Hiring report" className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatTile label="Open jobs" value={2} />
        <StatTile label="Applicants" value={applicants.length} />
        <StatTile label="Interviewing" value={1} />
        <StatTile label="Filled through the board" value={0} note="Hires you marked, counted for One Louisville" />
      </section>
      <ApplicantTracker slug={SLUG} companyName="Riverbend Health" jobs={jobs} applicants={applicants} readOnly={false} sample={false} notOn={false} exportHref="#" />
      <GetNoticedPanel
        slug={SLUG}
        orgName="One Louisville"
        on
        planDefault
        readOnly={false}
        webhooks={[]}
        max={5}
        actions={{
          create: createEmployerWebhookAction.bind(null, SLUG),
          test: testEmployerWebhookAction.bind(null, SLUG),
          setActive: setEmployerWebhookActiveAction.bind(null, SLUG),
          remove: deleteEmployerWebhookAction.bind(null, SLUG),
        }}
      />
    </div>,
  )
}

/** Admin › Layoff data feed › Webhooks: the organization picks what to send; each event says what it carries. */
export function OrgWebhooksPreview() {
  return frame(
    'Webhooks',
    <WarnWebhooksPanel
      webhooks={[
        {
          id: 'w1',
          url: 'hooks.example.org/nextchapter',
          region: 'Kentucky: Jefferson County',
          events: ['layoff', 'member_signed_up'],
          active: true,
          createdAt: '2026-12-01T15:00:00Z',
          deliveries: [
            { id: 'd1', event: 'member.signed_up', status: 'DELIVERED', attempts: 1, lastStatusCode: 200, lastError: null, createdAt: '2026-12-21T14:00:00Z', nextAttemptAt: null, notices: 3 },
            { id: 'd2', event: 'warn.notices.created', status: 'DELIVERED', attempts: 1, lastStatusCode: 200, lastError: null, createdAt: '2026-12-20T09:00:00Z', nextAttemptAt: null, notices: 1 },
          ],
        },
      ]}
      canEdit
      defaultStates="KY"
      defaultCounties="jefferson"
      regionHint="Your region: Kentucky: Jefferson County. You can narrow it, not widen it."
      max={5}
      actions={{
        create: createWarnWebhookAction.bind(null, SLUG),
        test: testWarnWebhookAction.bind(null, SLUG),
        setActive: setWarnWebhookActiveAction.bind(null, SLUG),
        remove: deleteWarnWebhookAction.bind(null, SLUG),
      }}
    />,
  )
}

/** The Tuesday candidate email with the Get noticed lines (no new email). */
export function CandidateWeeklyNoticedPreview() {
  return (
    <MarketDigestCandidateEmail
      firstName="Jordan"
      introCopy={null}
      openRolesLabel="director-level Operations roles in Illinois"
      openRoles={1240}
      openRolesInIndustry={86}
      blsYoyChangePct={1.4}
      nuggetTitle={null}
      nuggetUrl={null}
      nuggetSummary={null}
      noticed={{
        prompts: [{ job: 'HR generalist at Ohio Valley Logistics', yesUrl: '#', notYetUrl: '#' }],
        seen: [{ companyName: 'Bluegrass Credit Union', jobTitle: 'Senior accountant' }],
        nudge: { companyName: 'Riverbend Health', jobTitle: 'Financial analyst', mailtoUrl: followUpMailto(note), copyUrl: '#' },
      }}
      dashboardUrl="#"
      unsubscribeUrl="#"
    />
  )
}

/** The Tuesday employer email carrying the flagged applicants (no new email). */
export function EmployerWeeklyNoticedPreview() {
  return (
    <MarketDigestEmployerEmail
      contactName="Pat"
      companyName="Riverbend Health"
      matchLines={[]}
      nuggetTitle={null}
      nuggetUrl={null}
      nuggetSummary={null}
      portalUrl="#"
      unsubscribeUrl="#"
      flagged={{
        items: [
          { name: 'Casey Sample', jobTitle: 'Financial analyst', appliedOn: 'Dec 9', dossierUrl: '#' },
          { name: 'Jordan Example', jobTitle: 'Financial analyst', appliedOn: 'Dec 14', dossierUrl: '#a' },
        ],
        more: 0,
        trackerUrl: '#',
      }}
      movers={[
        {
          orgName: 'One Louisville', areaLabel: 'the Louisville area', monthLabel: 'November 2026', companyName: 'Riverbend Health',
          people: '33', opened: '33', saved: '17', applied: 'Fewer than 10',
          markets: [{ name: 'Chicago-Naperville-Elgin, IL-IN', text: '18' }, { name: 'Other markets', text: '15' }],
        },
      ]}
    />
  )
}
