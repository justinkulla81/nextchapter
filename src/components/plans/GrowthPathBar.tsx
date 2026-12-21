'use client'

// The growth path to Complete on the "Your plan" page (src/lib/regions/growth-path.ts): how many member employers are active against
// the threshold, what counts as active, and a link to the member list. Once the threshold is reached it says Complete is unlocking.
// The bar is a figure, not an action, so it is not in the accent colour.

import { useEffect } from 'react'
import Link from 'next/link'
import { posthog } from '@/lib/posthog/client'
import { GROWTH_ACTIVE_LINE, GROWTH_UNLOCKING_LINE, GROWTH_VIEWED_EVENT, growthPathHeadline, type GrowthPathView } from '@/lib/regions/growth-path'

export function GrowthPathBar({ orgId, view, membersHref }: { orgId: string; view: GrowthPathView; membersHref: string }) {
  useEffect(() => {
    posthog.capture(GROWTH_VIEWED_EVENT, { orgId, active: view.active, threshold: view.threshold, sample: view.sample })
  }, [orgId, view.active, view.threshold, view.sample])
  const pct = view.threshold > 0 ? Math.min(100, Math.round((view.active / view.threshold) * 100)) : 0
  return (
    <section aria-labelledby="growth-path" className="space-y-3 rounded-lg border border-border bg-card p-5">
      <div className="space-y-1">
        <h3 id="growth-path" className="text-base font-semibold">Growth path to Complete</h3>
        <p className="text-sm">{growthPathHeadline(view)}</p>
      </div>
      <div
        role="progressbar" aria-label="Active member employers" aria-valuemin={0} aria-valuemax={view.threshold} aria-valuenow={Math.min(view.active, view.threshold)}
        className="h-2 w-full overflow-hidden rounded-full bg-muted"
      >
        <div className="h-full rounded-full bg-emerald-600" style={{ width: `${pct}%` }} />
      </div>
      {view.unlocking && <p className="text-sm font-medium text-emerald-800">{GROWTH_UNLOCKING_LINE}</p>}
      <p className="text-xs text-muted-foreground">
        {GROWTH_ACTIVE_LINE}{' '}
        <Link href={membersHref} className="font-medium text-foreground underline underline-offset-2">See your member employers</Link>
        {view.sample ? ' (Sample figures in this demo.)' : ''}
      </p>
    </section>
  )
}
