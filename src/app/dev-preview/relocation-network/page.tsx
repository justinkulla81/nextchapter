import { EmployerRelocationCardView, OrgRelocationNetworkView, PledgeBadge } from '@/components/higher-ed/RelocationNetwork'
import { JobRelocationTagControl } from '@/components/higher-ed/RelocationControls'
import { buildMoverInterestRow, moversFirst, primaryTag, tagLabel, tagWhy, type JobTagRow, type MoverActivity } from '@/lib/workforce/relocation-network'
import type { PledgeRow } from '@/lib/workforce/relocation-network-server'

// The employer relocation network with sample data only: made-up companies, made-up people, made-up counts. Never reachable in production.

const AREA = 'the Louisville area'
const companies = [
  { id: 'c1', name: 'Sample Health Systems', contactName: 'Pat Rivera', contactEmail: 'pat.rivera@samplehealth.example', invitedEmail: null },
  { id: 'c2', name: 'Sample Logistics Co.', contactName: 'Jordan Lee', contactEmail: 'jordan.lee@samplelogistics.example', invitedEmail: null },
  { id: 'c3', name: 'Sample Bank & Trust', contactName: null, contactEmail: null, invitedEmail: null },
]
const pledges = new Map<string, PledgeRow>([
  ['c1', { memberCompanyId: 'c1', pledgedAt: new Date('2026-12-18T15:00:00Z'), withdrawnAt: null, invitedAt: null, recordedBy: 'pat.rivera@samplehealth.example', recordedByRole: 'employer', areaLabel: AREA }],
  ['c2', { memberCompanyId: 'c2', pledgedAt: null, withdrawnAt: null, invitedAt: new Date('2026-12-15T15:00:00Z'), recordedBy: null, recordedByRole: null, areaLabel: AREA }],
])
const acts = (n: number, market: string, o: Partial<MoverActivity> = {}): MoverActivity[] =>
  Array.from({ length: n }, (_, i) => ({ candidateId: `${market}-${i}`, market, opened: true, saved: i % 2 === 0, applied: i % 3 === 0, ...o }))
const names: Record<string, string> = { '16980': 'Chicago-Naperville-Elgin, IL-IN', '19100': 'Dallas-Fort Worth-Arlington, TX', OTHER: 'Other markets' }
const report = [
  buildMoverInterestRow(companies[0], [...acts(18, '16980'), ...acts(11, '19100'), ...acts(4, 'OTHER')], (k) => names[k] ?? k),
  buildMoverInterestRow(companies[1], acts(6, '16980'), (k) => names[k] ?? k),
  buildMoverInterestRow(companies[2], [], (k) => names[k] ?? k),
]
const jobs: { id: string; title: string; company: string; tags: JobTagRow[] }[] = [
  { id: 'j1', title: 'Financial Analyst', company: 'Sample Health Systems', tags: [{ postingId: 'j1', tag: 'open_to_relocators', source: 'employer', moveWithinMonths: null }] },
  { id: 'j2', title: 'Data Engineer', company: 'Sample Logistics Co.', tags: [{ postingId: 'j2', tag: 'remote_then_move', source: 'staff', moveWithinMonths: 6 }] },
  { id: 'j3', title: 'Nurse Manager', company: 'Sample Bank & Trust', tags: [{ postingId: 'j3', tag: 'assistance_mentioned', source: 'detected', moveWithinMonths: null }] },
]
const people = moversFirst(
  [{ memberId: 'm1', name: 'Alex Sample' }, { memberId: 'm2', name: 'Sam Example' }, { memberId: 'm3', name: 'Riley Placeholder' }],
  new Map([['m3', 'yes' as const], ['m2', 'maybe' as const]]),
)

export default function RelocationNetworkPreview() {
  return (
    <main className="mx-auto max-w-5xl space-y-10 p-8">
      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Dev preview · sample data</p>
      <section className="space-y-3">
        <h1 className="text-xl font-semibold">Org: Talent Hub › Member companies</h1>
        <OrgRelocationNetworkView slug="demo-one-louisville-e8d04" readOnly={false} orgName="One Louisville" areaLabel={AREA} monthLabel="November 2026" portalUrl="https://launchyournextchapter.com/i/demo-one-louisville-e8d04" companies={companies} pledges={pledges} report={report} sent={new Map([['c1', new Date('2026-12-02T15:00:00Z')]])} />
      </section>
      <section className="space-y-3">
        <h2 className="text-xl font-semibold">Employer: Your company › Overview</h2>
        <EmployerRelocationCardView slug="demo-one-louisville-e8d04" readOnly={false} orgId="org" orgName="One Louisville" company={companies[0]} pledge={pledges.get('c1')!} areaLabel={AREA} joinUrl="https://launchyournextchapter.com/i/demo-one-louisville-e8d04/recruit?ref=pledge" />
        <EmployerRelocationCardView slug="demo-one-louisville-e8d04" readOnly={false} orgId="org" orgName="One Louisville" company={companies[2]} pledge={null} areaLabel={AREA} joinUrl="https://launchyournextchapter.com/i/demo-one-louisville-e8d04/recruit?ref=pledge" />
      </section>
      <section className="space-y-3">
        <h2 className="text-xl font-semibold">Jobs: tags and the tag control</h2>
        <ul className="divide-y divide-border rounded-lg border border-border">
          {jobs.map((j) => {
            const t = primaryTag(j.tags)!
            return (
              <li key={j.id} className="flex flex-wrap items-start justify-between gap-4 p-4 text-sm">
                <div>
                  <p className="font-semibold">{j.title}</p>
                  <p className="text-muted-foreground">{j.company} · Louisville, KY</p>
                  <p className="mt-1 text-xs font-medium text-emerald-800" title={tagWhy(t, 'One Louisville')}>{tagLabel(t)}</p>
                  <p className="text-xs text-muted-foreground">{tagWhy(t, 'One Louisville')}</p>
                  {j.id === 'j1' && <PledgeBadge areaLabel={AREA} className="mt-2" />}
                </div>
                {t.tag !== 'assistance_mentioned' && <JobRelocationTagControl slug="demo-one-louisville-e8d04" postingId={j.id} title={j.title} by="staff" current={t.tag} months={t.moveWithinMonths} />}
              </li>
            )
          })}
        </ul>
      </section>
      <section className="space-y-3">
        <h2 className="text-xl font-semibold">Employer: shared candidate profiles, relocators first</h2>
        <p className="text-sm text-muted-foreground">People who said at sign-up that they plan to move to the area come first.</p>
        <ul className="grid gap-3 sm:grid-cols-3">
          {people.map((p) => (
            <li key={p.memberId} className="rounded-lg border border-border p-4 text-sm">
              <p className="font-semibold">{p.name}</p>
            </li>
          ))}
        </ul>
      </section>
    </main>
  )
}
