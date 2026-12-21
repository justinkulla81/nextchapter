import { PlanView } from '@/components/higher-ed/screens-plan'
import { Activity, GapLineView } from '@/components/higher-ed/screens-reports'
import { CompletePreview, CompleteTag } from '@/components/plans/CompleteParts'
import { PLAN_ITEMS } from '@/lib/regions/plan-items'
import { DEMO_GROWTH_PATH } from '@/lib/regions/growth-path'
import { buildActivityReport, monthPeriod, moveSection, OTHER, REGION, type PersonRow } from '@/lib/workforce/edo-reports'

// Essentials reporting, Advanced reporting and Your plan, with SAMPLE figures (made up, for layout only).
// ?v=plan (demo, growth path sample 37 of 50) | plan-off (real, no Complete, 37 of 50) | plan-unlocking (real, threshold reached) | activity | preview
export default async function Page({ searchParams }: { searchParams: Promise<{ v?: string }> }) {
  const { v = 'plan' } = await searchParams
  const NOW = new Date('2026-12-21T12:00:00Z')
  const d = (s: string) => new Date(`${s}T12:00:00Z`)
  const p = (n: number, over: Partial<PersonRow>): PersonRow[] => Array.from({ length: n }, () => ({ listedAt: d('2026-12-01'), joinedAt: d('2026-12-03'), market: REGION, openToMove: false, firstResumeAt: null, applications: [], landedAt: null, ...over }))
  const people = [...p(46, { origin: 'mover', market: OTHER, movingHere: true, applications: [d('2026-12-08')] }), ...p(14, { origin: 'returner', market: OTHER, movingHere: true }), ...p(71, { origin: 'local', applications: [d('2026-12-10'), d('2026-12-12')] }), ...p(12, { origin: 'unknown', market: 'UNKNOWN', landedAt: d('2026-12-15') })]
  const links = [{ key: 'dallas', label: 'Dallas LinkedIn ad', market: '19100', target: null }, { key: 'chicago', label: 'Chicago bourbon night', market: '16980', target: null }, { key: 'comehome-uofl', label: 'Come home: University of Louisville', market: null, target: null, partnerId: 'p1' }]
  const counts = new Map([['dallas', { visits: 1240, signups: 31 }], ['chicago', { visits: 410, signups: 12 }], ['comehome-uofl', { visits: 220, signups: 14 }]])
  const r = buildActivityReport({ people, period: monthPeriod(NOW), prior: monthPeriod(NOW, 1), links, counts, suggested: { counts: { prompted: 2300, clicked: 180, optedIn: 22, moved: 0 }, sample: true }, boardViews: 3820, boardVisits: [{ source: 'search', visits: 2140 }, { source: 'site:liveinlou.com', visits: 1710 }, { source: 'link:dallas', visits: 980 }, { source: 'social', visits: 640 }, { source: 'direct', visits: 520 }, { source: 'utm:newsletter', visits: 260 }, { source: 'other', visits: 90 }], trackingFrom: '2026-12-21' })
  const moves = moveSection({ asked: 120, answered: 64, movedSelf: 23, movedAddress: 17, hiredSelf: 19, hiredEmployer: 11, recruited: 17 }, 'address_job')
  const item = PLAN_ITEMS.find((i) => i.key === 'advanced-reporting')!
  return (
    <main className="mx-auto max-w-6xl space-y-6 bg-white p-6">
      <p className="rounded bg-amber-50 px-3 py-2 text-xs text-amber-900">Dev preview: sample figures, made up for layout.</p>
      {(v === 'plan' || v === 'plan-off' || v === 'plan-unlocking') && (
        <PlanView
          orgId="preview" orgName="One Louisville" base="/workforce/demo-one-louisville-e8d04" isDemo={v === 'plan'} on={{ asked: true, included: true, complete: false }} email="support@launchyournextchapter.com"
          growth={v === 'plan' ? DEMO_GROWTH_PATH : v === 'plan-unlocking' ? { active: 52, threshold: 50, unlocking: true, sample: false } : { active: 37, threshold: 50, unlocking: false, sample: false }}
        />
      )}
      {v === 'activity' && (
        <div className="grid gap-8 lg:grid-cols-[14rem_1fr]">
          <nav className="space-y-4 text-sm">
            <div className="space-y-1"><h2 className="px-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Essentials reporting</h2>
              {['Monthly activity', 'Board summary', 'Incoming talent', 'Campaign report', 'Market tracker'].map((x, i) => <p key={x} className={i ? 'px-3 py-2 text-muted-foreground' : 'rounded-md bg-muted px-3 py-2 font-semibold'}>{x}</p>)}</div>
            <div className="space-y-1"><h2 className="px-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Advanced reporting</h2>
              {['State grant report', 'Employer report', 'Movers', 'Partner benefits'].map((x) => <p key={x} className="flex items-center gap-1.5 px-3 py-2 text-muted-foreground">{x}<CompleteTag /></p>)}</div>
          </nav>
          <article className="space-y-6">
            <h2 className="text-xl font-semibold">Monthly activity</h2>
            <GapLineView g={{ saying: { value: 60, text: '60' }, confirmed: moves }} mode="demo" orgId="preview" orgName="One Louisville" />
            <GapLineView g={{ saying: { value: 60, text: '60' }, confirmed: null }} mode="off" orgId="preview" orgName="One Louisville" />
            <Activity r={r} />
          </article>
        </div>
      )}
      {v === 'preview' && <CompletePreview orgId="preview" orgName="One Louisville" item={item.key} label="State grant report" line={item.line} email="support@launchyournextchapter.com" planHref="/workforce/demo-one-louisville-e8d04/workforce-hub/plan" />}
    </main>
  )
}
