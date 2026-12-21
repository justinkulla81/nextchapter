import { requireAdmin } from '@/lib/admin/auth'
import { loadAiSpendReport } from '@/lib/ai-spend/report'
import { monthKey } from '@/lib/ai-spend/user-budget'
import { BudgetForm } from './BudgetForm'
import { EarlyWarnings } from './EarlyWarnings'

export const dynamic = 'force-dynamic'

const usd = (n: number) => `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const TH = 'px-3 py-2 text-left font-medium text-muted-foreground'
const TD = 'px-3 py-2'

// The month's real AI cost, from the counters that enforce the caps: per feature, per organization, per member, and the
// system pool (crons, batch and admin jobs). Every figure is what the API reported, priced (src/lib/ai-spend/price.ts).
export default async function AiSpendPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  await requireAdmin()
  const { month: m } = await searchParams
  const month = /^\d{4}-\d{2}$/.test(m ?? '') ? (m as string) : monthKey()
  const r = await loadAiSpendReport(month)

  return (
    <div className="mx-auto max-w-5xl space-y-8 p-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">AI spend, {month}</h1>
        <p className="mt-1 text-muted-foreground">
          {usd(r.totalUsd)} so far this month across every feature. Members are capped at {usd(r.userCapUsd)} a month ({usd(r.paidUserCapUsd)} paid or coached); system jobs at {usd(r.systemCapUsd)}. Each call reserves its worst case before it is sent and settles to its real cost.
        </p>
        <form className="mt-3 flex items-end gap-2 text-sm">
          <label>
            <span className="block text-muted-foreground">Month</span>
            <input name="month" defaultValue={month} pattern="\d{4}-\d{2}" className="h-9 w-28 rounded-md border border-input bg-background px-2" />
          </label>
          <button className="h-9 rounded-md border border-input px-3">Show month</button>
        </form>
      </div>

      {month === monthKey() ? <EarlyWarnings /> : null}

      <section className="space-y-2">
        <h2 className="text-lg font-semibold">By feature</h2>
        {r.features.length === 0 ? <p className="text-sm text-muted-foreground">No AI calls recorded this month.</p> : (
          <table className="w-full text-sm"><thead><tr><th className={TH}>Feature</th><th className={`${TH} text-right`}>Cost</th></tr></thead>
            <tbody>{r.features.map((f) => <tr key={f.feature} className="border-t border-border"><td className={TD}>{f.feature}</td><td className={`${TD} text-right`}>{usd(f.usd)}</td></tr>)}</tbody></table>
        )}
        <p className="text-sm text-muted-foreground">System pool (crons, batch and admin jobs): {usd(r.systemUsd)} of {usd(r.systemCapUsd)}.</p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold">By organization</h2>
        <p className="text-sm text-muted-foreground">The members attributed to an organization&apos;s program draw from its monthly pool. Past it they use the lighter model, unless the organization approved overage blocks on its Budget and usage page; at the hard stop (the full-model limit plus half the budget) their AI help pauses until the month turns.</p>
        {r.orgs.length === 0 ? <p className="text-sm text-muted-foreground">No organization&apos;s members have used AI help this month.</p> : (
          <table className="w-full text-sm"><thead><tr><th className={TH}>Organization</th><th className={`${TH} text-right`}>Cost</th><th className={`${TH} text-right`}>Budget</th><th className={TH}>Setting</th><th className={`${TH} text-right`}>Blocks started</th><th className={`${TH} text-right`}>Hard stop</th><th className={TH}>Now</th></tr></thead>
            <tbody>{r.orgs.map((o) => <tr key={o.orgId} className="border-t border-border"><td className={TD}>{o.name ?? o.orgId}</td><td className={`${TD} text-right`}>{usd(o.usd)}</td><td className={`${TD} text-right`}>{usd(o.budgetUsd)}</td><td className={TD}>{o.mode === 'overage' ? `Overage, ${o.overageBlocks} block${o.overageBlocks === 1 ? '' : 's'}` : 'Lock to budget'}</td><td className={`${TD} text-right`}>{o.blocksStarted}</td><td className={`${TD} text-right`}>{usd(o.hardStopUsd)}</td><td className={TD}>{o.tier === 'full' ? 'Full model' : o.tier === 'lighter' ? 'Lighter model' : 'Paused'}</td></tr>)}</tbody></table>
        )}
        <div className="pt-2"><BudgetForm /></div>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold">Top members</h2>
        {r.users.length === 0 ? <p className="text-sm text-muted-foreground">No member has used AI help this month.</p> : (
          <table className="w-full text-sm"><thead><tr><th className={TH}>Member</th><th className={`${TH} text-right`}>Cost</th></tr></thead>
            <tbody>{r.users.map((u) => <tr key={u.userId} className="border-t border-border"><td className={TD}>{u.name ?? 'No name'} <span className="text-muted-foreground">{u.userId}</span></td><td className={`${TD} text-right`}>{usd(u.usd)}</td></tr>)}</tbody></table>
        )}
      </section>
    </div>
  )
}
