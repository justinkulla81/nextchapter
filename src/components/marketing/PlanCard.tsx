import { TrackedLink } from '@/components/marketing/TrackedLink'
import type { Plan, PortalKey } from '@/lib/marketing/plans'

/** One plan on https://launchyournextchapter.com/pricing: what it includes and how it starts, never an amount. */
export function PlanCard({ plan, page, portal }: { plan: Plan; page: string; portal?: PortalKey }) {
  return (
    <li className="flex flex-col rounded-2xl border border-border bg-white p-5">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-base font-semibold text-ink">{plan.name}</p>
        {plan.free && <span className="rounded-full bg-success/10 px-2.5 py-0.5 text-xs font-semibold text-success">Free</span>}
      </div>
      <p className="mt-1 text-sm text-muted-foreground">{plan.audience}</p>
      <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-ink">
        {plan.includes.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
      {plan.addOns.length > 0 && <p className="mt-3 text-sm text-muted-foreground">Add-ons: {plan.addOns.join('; ')}.</p>}
      <div className="mt-auto pt-4">
        <TrackedLink
          href={plan.cta.href}
          event="portal_plan_cta_clicked"
          properties={{ page, portal: portal ?? 'all_sections', planKey: plan.planKey, cta: plan.cta.label, free: !!plan.free }}
          className={plan.free ? 'inline-flex h-11 items-center rounded-full bg-action px-6 text-sm font-semibold text-action-foreground hover:brightness-95' : 'inline-flex h-11 items-center rounded-full border border-ink px-6 text-sm font-semibold text-ink hover:bg-muted'}
        >
          {plan.cta.label}
        </TrackedLink>
      </div>
    </li>
  )
}
