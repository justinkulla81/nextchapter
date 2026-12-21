import { MoveLevels, MoversTable } from '@/components/higher-ed/screens-reports'
import { MoverAnswerForm } from '@/components/workforce/MoverAnswerForm'
import { EmployerConfirmForm } from '@/components/workforce/EmployerConfirmForm'
import { moveSection } from '@/lib/workforce/edo-reports'
import { consentLine, employerEmail, employerResendBlock, moverEmail, moverStatus, type MoverRow } from '@/lib/workforce/move-verification'

const merge = (t: string, v: Record<string, string>) => t.replace(/\{\{(\w+)\}\}/g, (_, k: string) => v[k] ?? '')

// Sample data only (fictional people, example.com addresses): the check-in email, the answer page, the employer's page, and the
// report section and staff list as One Louisville would see them.
export default function MoveVerificationPreview() {
  const mail = moverEmail(30, 'Greater Louisville')
  const values = { firstName: 'Jordan', college: 'One Louisville', link: 'https://onelouisville.launchyournextchapter.com/move/ck_sample?sig=…' }
  const employer = employerEmail({ org: 'One Louisville', firstName: 'Jordan', month: 'November 2026', link: 'https://onelouisville.launchyournextchapter.com/move/ck_sample/employer?sig=…' })
  const counts = { asked: 64, answered: 41, movedSelf: 23, movedAddress: 18, hiredSelf: 15, hiredEmployer: 6, recruited: 12 }
  let n = 0
  const r = (p: Partial<MoverRow>): MoverRow => ({ id: `r${++n}`, step: 30, status: 'ANSWERED', dueAt: new Date('2026-11-20'), sentAt: new Date('2026-11-20'), answeredAt: new Date('2026-11-22'), moved: null, job: null, employer: null, memberCompanyId: null, startMonth: null, addressInRegion: null, employerConsent: false, employerStatus: null, ...p })
  const person = (name: string, email: string, rows: MoverRow[], contact: string | null, company: string | null) => {
    const status = moverStatus(rows)
    return { memberId: email, name, email, status, company: company ? { id: 'mc', name: company, contactEmail: contact } : null, askBlock: employerResendBlock(status, contact) }
  }
  const people = [
    person('Jordan Ellis', 'jordan.ellis.nctest1@example.com', [r({ moved: 'yes', addressInRegion: true, job: 'region', employer: 'Riverbend Health', memberCompanyId: 'mc', startMonth: '2026-11', employerConsent: true })], 'pat.lee@example.com', 'Riverbend Health'),
    person('Sam Ortiz', 'sam.ortiz.nctest2@example.com', [r({ moved: 'yes', addressInRegion: true, job: 'region', employer: 'Falls City Logistics', memberCompanyId: 'mc', startMonth: '2026-10', employerConsent: true, employerStatus: 'YES' })], 'ops.lead@example.com', 'Falls City Logistics'),
    person('Riley Chen', 'riley.chen.nctest3@example.com', [r({ moved: 'yes', addressInRegion: false, job: 'region', employer: 'Sample Bank', startMonth: '2026-12' })], null, null),
    person('Morgan Price', 'morgan.price.nctest4@example.com', [r({ moved: 'yes', addressInRegion: true, job: 'not_yet' })], null, null),
    person('Avery Brooks', 'avery.brooks.nctest5@example.com', [r({ moved: 'not_yet', job: 'not_yet' })], null, null),
    person('Casey Nguyen', 'casey.nguyen.nctest6@example.com', [r({ status: 'SENT', answeredAt: null })], null, null),
  ]
  const counties = ['Jefferson', 'Bullitt', 'Hardin', 'Oldham', 'Shelby'].map((c) => ({ value: `KY:${c.toLowerCase()}`, label: `${c} County, KY` })).concat([{ value: 'IN:clark', label: 'Clark County, IN' }])
  return (
    <main className="mx-auto max-w-5xl space-y-12 px-6 py-10">
      <section id="email" className="space-y-3">
        <h2 className="text-lg font-semibold">1. Check-in email (30 days)</h2>
        <div className="rounded-lg border border-border bg-white p-5 text-sm">
          <p className="text-xs text-muted-foreground">From: One Louisville &lt;support@launchyournextchapter.com&gt; · To: jordan.ellis.nctest1@example.com</p>
          <p className="mt-1 font-semibold">{merge(mail.subject, values)}</p>
          <pre className="mt-3 whitespace-pre-wrap font-sans">{merge(mail.body, values)}</pre>
        </div>
      </section>
      <section id="answer" className="max-w-xl space-y-3">
        <h2 className="text-lg font-semibold">2. Answer page (clicked “Yes” and “Yes, in the region”)</h2>
        <h1 className="text-2xl font-semibold tracking-tight">Jordan, did you make the move?</h1>
        <MoverAnswerForm preview slug="demo" id="x" sig="x" org="One Louisville" regionName="Greater Louisville" counties={counties} initial={{ moved: 'yes', job: 'region', zip: '40205', county: 'KY:jefferson', employer: 'Riverbend Health', startMonth: '2026-11', employerConsent: true }} />
        <p className="text-xs text-muted-foreground">{consentLine('One Louisville')} You can change an answer any time from the same link.</p>
      </section>
      <section id="employer" className="space-y-3">
        <h2 className="text-lg font-semibold">3. Employer confirmation (sent by itself when the person answers; staff can resend once)</h2>
        <div className="rounded-lg border border-border bg-white p-5 text-sm">
          <p className="font-semibold">{employer.subject}</p>
          <pre className="mt-3 whitespace-pre-wrap font-sans">{employer.text}</pre>
        </div>
        <div className="max-w-xl"><EmployerConfirmForm preview slug="demo" id="x" sig="x" initial="yes" /></div>
      </section>
      <section id="report" className="max-w-3xl space-y-3">
        <h2 className="text-lg font-semibold">4. State grant report: moves and hires, by level (counts under 10 withheld)</h2>
        <MoveLevels m={moveSection(counts, 'address_job')} id="pv-levels" title="Moves and hires, by level" />
      </section>
      <section id="staff" className="space-y-3">
        <h2 className="text-lg font-semibold">5. Movers (staff only)</h2>
        <MoversTable people={people} slug="demo" institutionId="demo" readOnly={false} />
      </section>
    </main>
  )
}
