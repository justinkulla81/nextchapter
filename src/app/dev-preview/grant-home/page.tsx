import { GrantHomeView, GrantProgress } from '@/components/workforce/GrantHomeView'
import { KY_TALENT_GRANT, grantRegion } from '@/lib/workforce/grant-config'
import { buildGrantProgram, sampleGrantInput } from '@/lib/workforce/grant-program'
import { grantHomePrimary, nextGrantReport } from '@/lib/workforce/grant-home'

// The grant Home (src/lib/workforce/grant-home.ts) with SAMPLE figures, for layout only.
// ?v=demo (sample figures, two needs) | empty (nothing needs her, before the grant starts) | loading | error
export default async function Page({ searchParams }: { searchParams: Promise<{ v?: string }> }) {
  const { v = 'demo' } = await searchParams
  const now = new Date('2026-12-24T12:00:00Z')
  const cfg = KY_TALENT_GRANT
  const region = grantRegion(cfg)!
  const next = nextGrantReport(cfg, now)
  const from = new Date(`${cfg.start}T00:00:00Z`)
  const report = buildGrantProgram(v === 'empty' ? { clicks: [], applications: [], leads: [], signups: [], alerts: [], helpRequests: [], imported: [], hires: [], filledJobs: [] } : sampleGrantInput(region, from, next.period.to), cfg, region, next.period, { sample: v !== 'empty', now })
  const needs = v === 'empty' ? [] : [
    { key: 'help_them', title: 'Sample: 2 people asked for help moving here', why: 'Sample data. On your own portal, people who join through your campaign links and tick “Let you see my name and follow up with me” show here.', href: '#', action: 'Help them' },
    { key: 'review_jobs', title: '3 jobs from employers waiting for your review', why: 'Employers you approved posted these. Approve or decline each.', href: '#', action: 'Review jobs' },
  ]
  const reportHref = '#report'
  return (
    <main className="theme-partner theme-portal mx-auto max-w-5xl space-y-6 bg-white p-6">
      <p className="rounded bg-amber-50 px-3 py-2 text-xs text-amber-900">Dev preview: sample figures, made up for layout.</p>
      <GrantHomeView
        institutionId="preview"
        intro={<p>{needs.length ? `${needs.length} things need you this week.` : 'Nothing needs you this week.'}</p>}
        primary={grantHomePrimary(needs, reportHref)}
        progress={<GrantProgress report={v === 'loading' ? 'loading' : v === 'error' ? null : report} name={cfg.name} start={cfg.start} reportHref={reportHref} institutionId="preview" now={now} reportLink={needs.length > 0} />}
        needs={needs}
        next={next}
        pdfHref="#pdf"
        sample={v !== 'empty'}
        more={<p className="text-sm text-muted-foreground">The region picture, rankings, this week, numbers, layoffs table and participation sit here.</p>}
        moreLabel="More: your region, this week, layoffs and participation"
      />
    </main>
  )
}
