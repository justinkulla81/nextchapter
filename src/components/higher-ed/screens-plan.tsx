// Workforce Hub › Your plan (owner, 2026-12-21): what an economic development organization asked for, what is included, and what
// Complete adds, in three columns drawn from one list (src/lib/regions/plan-items.ts). Marks what is switched on for this
// organization; every Complete item opens its page, which shows a preview when Complete is off. No prices. One small read, plus the
// growth path's one aggregate (cached 10 minutes) for a real chamber or economic development org without Complete.

import { Check } from 'lucide-react'
import Link from 'next/link'
import type { WorkspaceContext } from '@/lib/higher-ed/access'
import { orgBasePath } from '@/lib/higher-ed/workspaces'
import { planOf, PLAN_CONTACT_EMAIL } from '@/lib/plans/entitlements'
import { prisma } from '@/lib/prisma'
import { PLAN_COLUMNS, completeMode, planHref, planItemsIn, type PlanColumn, type PlanItem } from '@/lib/regions/plan-items'
import { CompleteTag, PlanAskLink, PlanCompleteLink } from '@/components/plans/CompleteParts'
import { GrowthPathBar } from '@/components/plans/GrowthPathBar'
import { DEMO_GROWTH_PATH, growthPathApplies, type GrowthPathView } from '@/lib/regions/growth-path'
import { growthPathFor } from '@/lib/regions/growth-path-server'

type Props = { ctx: WorkspaceContext; base: string }

export async function WfPlan({ ctx }: Props) {
  const org = await prisma.institution.findUniqueOrThrow({ where: { id: ctx.institution.id }, select: { id: true, name: true, plan: true, isDemo: true, orgType: true, enabledFeatures: true, crmOrganizationId: true } })
  const orgType = String(org.orgType)
  const mode = completeMode({ ...org, orgType })
  const paid = org.isDemo || planOf(org.plan) === 'PAID'
  // The growth path: a sample in a demo, the real count otherwise (null when it does not apply or Complete is already on).
  const growth = org.isDemo ? (growthPathApplies(orgType) ? DEMO_GROWTH_PATH : null) : await growthPathFor({ ...org, orgType })
  return (
    <PlanView
      orgId={org.id} orgName={org.name} base={orgBasePath(ctx.institution.slug, ctx.institution.orgType)} isDemo={org.isDemo}
      on={{ asked: paid, included: paid, complete: mode === 'on' }} email={PLAN_CONTACT_EMAIL} growth={growth}
    />
  )
}

/** The page from plain values (the dev preview renders it too). */
export function PlanView({ orgId, orgName, base, isDemo, on, email, growth = null }: { orgId: string; orgName: string; base: string; isDemo: boolean; on: Record<PlanColumn, boolean>; email: string; growth?: GrowthPathView | null }) {
  const status = (c: PlanColumn) => (isDemo ? 'Shown in this demo' : on[c] ? 'Switched on' : 'Not switched on')
  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-2xl space-y-1">
          <h2 className="text-xl font-semibold">Your plan</h2>
          <p className="text-sm text-muted-foreground">
            What {orgName} asked for, everything that comes with it, and what Complete adds. {isDemo ? 'This demo shows all of it; Complete parts carry a small “Complete” label.' : 'Each Complete item opens a short preview of what it does.'}
          </p>
        </div>
        {!on.complete && <PlanAskLink email={email} orgId={orgId} orgName={orgName} />}
      </header>
      {growth && !on.complete && <GrowthPathBar orgId={orgId} view={growth} membersHref={`${base}/employers/members`} />}
      <div className="grid gap-4 lg:grid-cols-3">
        {PLAN_COLUMNS.map((col) => (
          <section key={col.key} aria-labelledby={`plan-${col.key}`} className="space-y-3 rounded-lg border border-border bg-card p-5">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 id={`plan-${col.key}`} className="text-base font-semibold">{col.title}</h3>
                <span className={on[col.key] || isDemo ? 'inline-flex items-center gap-1 text-xs font-medium text-emerald-800' : 'text-xs text-muted-foreground'}>
                  {(on[col.key] || isDemo) && <Check className="size-3.5" aria-hidden="true" />}
                  {status(col.key)}
                </span>
              </div>
              <p className="text-xs text-muted-foreground">{col.line}</p>
            </div>
            <ul className="space-y-3">
              {planItemsIn(col.key).map((item) => <PlanRow key={item.key} item={item} base={base} orgId={orgId} complete={col.key === 'complete'} tagged={col.key === 'complete' && !on.complete} />)}
            </ul>
          </section>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">To move a part between packages or switch Complete on, email {email}.</p>
    </div>
  )
}

function PlanRow({ item, base, orgId, complete, tagged }: { item: PlanItem; base: string; orgId: string; complete: boolean; tagged: boolean }) {
  const href = planHref(base, item)
  const label = !href ? (
    <span className="font-medium">{item.label}</span>
  ) : complete ? (
    <PlanCompleteLink href={href} orgId={orgId} item={item.key}>{item.label}</PlanCompleteLink>
  ) : (
    <Link href={href} className="font-medium text-foreground underline-offset-2 hover:underline">{item.label}</Link>
  )
  return (
    <li className="text-sm">
      <span className="flex flex-wrap items-center gap-2">
        {label}
        {tagged && <CompleteTag />}
      </span>
      <span className="mt-0.5 block text-xs text-muted-foreground">{item.line}</span>
    </li>
  )
}
