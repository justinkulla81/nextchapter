// Admin › Budget and usage: this month's AI use against the included budget, what happens past it, and the organization
// admin's choice (Lock to budget, the default, or Allow overage in blocks). Rules: src/lib/ai-spend/org-pool.ts.
// Reads: one ApiUsageCounter row and the organization's budget (cached 5 minutes per server).

import type { WorkspaceContext } from '@/lib/higher-ed/access'
import { orgAiUsage } from '@/lib/ai-spend/user-scope'
import { blockPriceUsdFromEnv, blocksStarted, fullModelLimitUsd, hardStopUsd, OVERAGE_BLOCK_CHOICES } from '@/lib/ai-spend/org-pool'
import { resetDateLabel } from '@/lib/ai-spend/user-budget'
import { canChangeAiBudget } from '@/lib/ai-spend/budget-access'
import { AiBudgetChoice } from './AiBudgetChoice'

type Props = { ctx: WorkspaceContext; base: string; searchParams: Record<string, string | undefined> }

export async function AdminAiBudget({ ctx }: Props) {
  if (ctx.units?.length) return <p className="text-sm text-muted-foreground">The AI budget covers the whole organization. Your organization admin manages it.</p>
  const usage = await orgAiUsage(ctx.institution.id).catch(() => null)
  if (!usage) return <p className="text-sm text-muted-foreground">This month&apos;s AI use could not be loaded. Refresh the page in a minute.</p>
  const { spentUsd, policy } = usage
  const reset = resetDateLabel()
  const pct = policy.baseUsd > 0 ? Math.round((spentUsd / policy.baseUsd) * 100) : 0
  const full = fullModelLimitUsd(policy)
  const stop = hardStopUsd(policy)
  const status = spentUsd >= stop ? 'paused' : spentUsd > full ? 'lighter' : 'full'
  const started = blocksStarted(policy, spentUsd)

  return (
    <div className="max-w-3xl space-y-8">
      <div className="space-y-1">
        <h2 className="text-lg font-semibold">Budget and usage</h2>
        <p className="text-sm text-muted-foreground">
          Your plan includes a monthly budget for your members&apos; AI help: résumé reviews, job fit, interview practice. You decide what happens when it is used up.
        </p>
      </div>

      <section className="space-y-2" aria-label="This month">
        <div className="flex items-baseline justify-between text-sm">
          <span className="font-medium">This month: {pct}% of the included budget used</span>
          <span className="text-muted-foreground">Resets on {reset}</span>
        </div>
        <div className="h-3 w-full overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(pct, 100)} aria-label="Included AI budget used">
          <div className={`h-full ${pct >= 100 ? 'bg-amber-500' : 'bg-slate-600'}`} style={{ width: `${Math.min(pct, 100)}%` }} />
        </div>
        <p className="text-sm">
          {status === 'full' && (pct >= 100 && policy.mode === 'overage' ? `Overage block ${started} of ${policy.overageBlocks} in use. Members have the full AI model.` : 'Members have the full AI model.')}
          {status === 'lighter' && `Using the lighter AI model until ${reset}. Every feature keeps working.`}
          {status === 'paused' && `AI help is paused until ${reset}. Everything else works: matches, saved work, jobs and reports.`}
        </p>
      </section>

      <section className="space-y-3" aria-label="When the included budget is used">
        <h3 className="font-medium">When the included budget is used</h3>
        <AiBudgetChoice
          slug={ctx.institution.slug}
          orgId={ctx.institution.id}
          mode={policy.mode}
          overageBlocks={policy.overageBlocks}
          blockChoices={OVERAGE_BLOCK_CHOICES}
          blockPriceUsd={blockPriceUsdFromEnv()}
          blockSharePct={policy.baseUsd > 0 ? Math.round((policy.blockUsd / policy.baseUsd) * 100) : 0}
          canChange={canChangeAiBudget(ctx)}
          resetLabel={reset}
        />
        <p className="text-xs text-muted-foreground">
          In every setting AI help pauses at a hard limit, half the included budget past the full-model limit, so the month can never run away. You and NextChapter are emailed at 80%, at 100%, when the lighter model starts, at each overage block, and if AI help pauses.
        </p>
      </section>
    </div>
  )
}
