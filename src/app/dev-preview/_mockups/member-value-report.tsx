import MarketDigestEmployerEmail from '@/emails/market-digest-employer'
import { MemberValueReportView } from '@/components/higher-ed/screens-member-value'
import { sampleSection, type ValueReportSummary } from '@/lib/workforce/member-value-report-server'
import { reportQuarter, valueTotals } from '@/lib/workforce/member-value-report'

// The quarterly member value report (src/lib/workforce/member-value-report.ts), with sample data (dev only). Fictional companies;
// nothing here is read or saved.

const NOW = new Date('2027-01-05T13:00:00Z')
const Q = reportQuarter(NOW)
const ORG = { id: 'demo', name: 'One Louisville', programBrandName: null, logoUrl: null, accentColor: '#c8102e', slug: 'demo-one-louisville-e8d04' }
const sample = sampleSection(ORG, 'the Louisville area', Q)
const small = { ...sampleSection(ORG, 'the Louisville area', Q), memberCompanyId: 'sample-2', companyName: 'Ohio Valley Logistics (sample)', jobs: 0, views: 0, applications: 0, relocatorPeople: 0 }

/** The Tuesday employer email in January, with the member value report on top (no new email). */
export function MemberValueEmailPreview() {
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
      value={[sample]}
    />
  )
}

/** Talent Hub › Member value report, after a quarter's send. */
export function MemberValuePortalPreview() {
  const rows = [sample, small].map((s) => ({
    memberCompanyId: s.memberCompanyId, companyName: s.companyName, sentAt: NOW, via: s === sample ? 'digest' : 'monthly_email',
    jobs: s.jobs, views: s.views, applications: s.applications, relocators: s.relocatorPeople >= 10 ? String(s.relocatorPeople) : 'Fewer than 10',
  }))
  const r: ValueReportSummary = { quarter: { key: Q.key, label: Q.label }, rows, totals: valueTotals([sample, small]), eligible: true, sample }
  return (
    <main className="mx-auto max-w-5xl space-y-6 p-6">
      <h1 className="text-2xl font-semibold tracking-tight">Talent Hub</h1>
      <MemberValueReportView r={r} orgId="demo" orgName="One Louisville" next="April 6, 2027" />
    </main>
  )
}
