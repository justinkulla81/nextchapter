import { PartnerCompareCredit } from '@/components/partners/PartnerCompareCredit'
import { PartnerHiringBox } from '@/components/partners/PartnerHiringBox'
import { PartnerBenefitsView, RecruitingLayoffsView } from '@/components/partners/PartnerBenefitsPanel'
import { SAMPLE_BOX, SAMPLE_ENTRY, sampleReport } from './sample'

// The three partner benefits with SAMPLE figures (made up, for layout only). ?v=box | compare | report | portal shows one at a time;
// ?v=portal&live=1 is a live partner (clicks, stored editions) instead of the demo preview.
export default async function Page({ searchParams }: { searchParams: Promise<{ v?: string; live?: string }> }) {
  const { v, live } = await searchParams
  const r = sampleReport()
  return (
    <main className="mx-auto max-w-4xl space-y-10 bg-off-white p-6">
      <p className="rounded bg-amber-50 px-3 py-2 text-xs text-amber-900">Dev preview: sample figures, made up for layout. Links do nothing here.</p>
      {v === 'portal' && (
        <section className="rounded-xl bg-white p-6">
          <p className="mb-3 text-xs uppercase tracking-wide text-muted-foreground">Portal: Workforce Hub › Reports › Recruiting where the layoffs are (Essentials)</p>
          <RecruitingLayoffsView
            org={{ id: 'preview', name: 'One Louisville' }} regionName="Greater Louisville" preview={!live}
            clicks={live ? [
              { month: '2026-12', market: '19100', event: 'partner_hiring_box_clicked', n: 41 }, { month: '2026-12', market: '19100', event: 'comparison_partner_link_clicked', n: 12 },
              { month: '2026-11', market: '19100', event: 'partner_hiring_box_clicked', n: 33 }, { month: '2026-12', market: '34980', event: 'partner_hiring_box_clicked', n: 18 },
              { month: '2026-11', market: '16980', event: 'comparison_partner_link_clicked', n: 7 },
            ] : []}
            shown={{ entry: SAMPLE_ENTRY, box: SAMPLE_BOX, markets: { '19100': { name: 'Dallas', short: 'Dallas', states: ['TX'] }, '34980': { name: 'Nashville', short: 'Nashville', states: ['TN'] }, '16980': { name: 'Chicago', short: 'Chicago', states: ['IL'] } } }}
            now={new Date('2026-12-21T12:00:00Z')}
          />
          <p className="mb-3 mt-8 text-xs uppercase tracking-wide text-muted-foreground">Portal: Workforce Hub › Reports › Monthly jobs report (Complete)</p>
          <PartnerBenefitsView
            org={{ id: 'preview', slug: 'demo-one-louisville-e8d04', name: 'One Louisville' }} regionName="Greater Louisville" preview={!live} on={!!live}
            months={live ? ['2026-11', '2026-10', '2026-09'] : []}
            pairs={[
              { cbsa: '19100', label: 'Louisville vs Dallas', path: '/rankings/places/compare/louisville-ky-vs-dallas-tx' },
              { cbsa: '34980', label: 'Louisville vs Nashville', path: '/rankings/places/compare/louisville-ky-vs-nashville-tn' },
              { cbsa: '16980', label: 'Louisville vs Chicago', path: '/rankings/places/compare/louisville-ky-vs-chicago-il' },
            ]}
            now={new Date('2026-12-21T12:00:00Z')}
          />
        </section>
      )}
      {(!v || v === 'box') && (
        <section>
          <p className="text-xs uppercase tracking-wide text-muted-foreground">1. On /layoffs/texas and a Dallas employer’s layoff page</p>
          <PartnerHiringBox box={SAMPLE_BOX} page="/layoffs/texas" preview className="mt-3" />
          <p className="mt-4 text-xs uppercase tracking-wide text-muted-foreground">Fallback: no industry match</p>
          <PartnerHiringBox box={{ ...SAMPLE_BOX, matched: false, sectorLabel: null, roles: SAMPLE_ENTRY.top }} page="/layoffs/texas" preview className="mt-3" />
        </section>
      )}
      {(!v || v === 'compare') && (
        <section>
          <p className="mb-3 text-xs uppercase tracking-wide text-muted-foreground">3. On /rankings/places/compare/louisville-ky-vs-dallas-tx</p>
          <PartnerCompareCredit partner={SAMPLE_ENTRY} market="19100" marketName="Dallas" page="/rankings/places/compare/louisville-ky-vs-dallas-tx" builtAt="2026-12-21T09:00:00.000Z" preview />
        </section>
      )}
      {(!v || v === 'report') && (
        <section className="space-y-4 rounded-xl border border-border bg-white p-6">
          <p className="text-xs uppercase tracking-wide text-muted-foreground">2. The monthly report (what the PDF holds; the PDF itself: /dev-preview/partner-benefits/pdf)</p>
          <h2 className="text-2xl font-semibold text-navy">{r.orgName}: {r.title}, {r.edition}</h2>
          <p className="text-sm">{r.headlineLine}</p>
          <ul className="space-y-1 text-sm">{r.headline.map((f) => <li key={f.label}><span className="font-medium">{f.value}</span> {f.label}</li>)}</ul>
          {r.tables.map((t) => (
            <div key={t.title}>
              <h3 className="font-semibold">{t.title}</h3>
              <table className="mt-1 w-full text-left text-xs">
                <thead><tr>{t.head.map((h) => <th key={h} className="py-1 pr-2">{h}</th>)}</tr></thead>
                <tbody>{t.rows.map((row) => <tr key={row.join('|')} className="border-t border-border">{row.map((c, i) => <td key={i} className="py-1 pr-2">{c}</td>)}</tr>)}</tbody>
              </table>
              <p className="mt-1 text-[11px] text-muted-foreground">Source: {t.source}</p>
            </div>
          ))}
        </section>
      )}
    </main>
  )
}
