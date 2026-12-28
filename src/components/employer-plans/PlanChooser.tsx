'use client'

import { useState, useTransition } from 'react'
import { Check } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { posthog } from '@/lib/posthog/client'
import { requestPlanUpgrade } from '@/app/i/[slug]/(portal)/employer-plan-actions'
import {
  FEATURE_LABELS,
  HIRING_PLANS,
  OUTPLACEMENT_SEATS,
  OUTPLACEMENT_VOLUME_DISCOUNTS,
  billingLabel,
  hiringPlan,
  priceFor,
  upgradesFrom,
  usd,
  yearlySaving,
  type Billing,
  type HiringPlan,
  type HiringPlanKey,
} from '@/lib/employer/hiring-plans'

// "Your plan" in a member company's portal: Free, Hiring, Outplacement, Learning and development and Enterprise, with this
// company's prices (the member rate applied automatically to Hiring), and one primary action, asking for the next plan up.
// Outplacement is priced per person; Learning and development and Enterprise show "Ask for pricing". Asking sends a request,
// never a checkout. Portal only: prices never go on the public website.

export interface PlanChooserProps {
  slug: string
  orgName: string
  plan: HiringPlanKey
  billing: Billing
  requested: { plan: HiringPlanKey; at: string } | null
  member: boolean
  discountPct: number
  readOnly: boolean
}

export function PlanChooser(p: PlanChooserProps) {
  const [billing, setBilling] = useState<Billing>(p.billing)
  const [pending, start] = useTransition()
  const [asked, setAsked] = useState<HiringPlanKey | null>(p.requested?.plan ?? null)
  const [msg, setMsg] = useState<{ error?: string; message?: string } | null>(null)
  const next = upgradesFrom(p.plan)[0]?.key ?? null
  const ask = (plan: HiringPlanKey) =>
    start(async () => {
      setMsg(null)
      const r = await requestPlanUpgrade(p.slug, plan, billing)
      setMsg(r ?? null)
      if (r?.ok) setAsked(plan)
    })
  const pickBilling = (b: Billing) => {
    setBilling(b)
    posthog.capture('employer_plan_billing_viewed', { slug: p.slug, billing: b, plan: p.plan })
  }
  const hasFixed = HIRING_PLANS.some((pl) => pl.pricing === 'fixed' && pl.key !== p.plan)
  return (
    <div className={cn('space-y-6', pending && 'cursor-wait')}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {p.member && p.discountPct > 0
            ? `As a member of ${p.orgName} you get ${p.discountPct}% off Hiring. The price below includes it.`
            : p.member
              ? `Prices for ${p.orgName} members.`
              : `You are not listed as a member of ${p.orgName}, so these are list prices.`}
        </p>
        {hasFixed && (
          <div role="group" aria-label="Billing for Hiring" className="flex gap-1">
            {(['MONTH', 'YEAR'] as const).map((b) => (
              <Button key={b} type="button" size="sm" variant={billing === b ? 'secondary' : 'outline'} aria-pressed={billing === b} onClick={() => pickBilling(b)}>
                {b === 'MONTH' ? 'Monthly' : 'Yearly'}
              </Button>
            ))}
          </div>
        )}
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {HIRING_PLANS.map((plan) => {
          const current = plan.key === p.plan
          const isNext = plan.key === next
          const upgrade = upgradesFrom(p.plan).some((u) => u.key === plan.key)
          return (
            <section key={plan.key} aria-labelledby={`plan-${plan.key}`} className={cn('flex flex-col gap-4 rounded-lg border bg-card p-4', current ? 'border-foreground' : 'border-border')}>
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <h2 id={`plan-${plan.key}`} className="text-base font-semibold">
                    {plan.label}
                  </h2>
                  {current && <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium">Your plan</span>}
                </div>
                <p className="text-sm text-muted-foreground">{plan.blurb}</p>
              </div>
              <PlanPriceBlock plan={plan} billing={billing} member={p.member} discountPct={p.discountPct} />
              <div className="flex-1 space-y-2">
                {plan.key !== 'FREE' && <p className="text-xs font-medium text-muted-foreground">{plan.includes.length ? 'Everything in:' : 'Everything in Free, plus:'}</p>}
                <ul className="space-y-1.5 text-sm">
                  {(plan.includes.length ? plan.includes.map((k) => hiringPlan(k).label) : plan.adds.map((f) => FEATURE_LABELS[f])).map((line) => (
                    <li key={line} className="flex gap-2">
                      <Check className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                      <span>{line}</span>
                    </li>
                  ))}
                </ul>
              </div>
              {upgrade &&
                (asked === plan.key ? (
                  <p role="status" className="text-sm text-muted-foreground">
                    Asked for {plan.label}. NextChapter and {p.orgName} will set it up and tell you.
                  </p>
                ) : (
                  <Button type="button" variant={isNext ? 'default' : 'outline'} disabled={pending || p.readOnly} onClick={() => ask(plan.key)}>
                    {pending ? 'Sending…' : `Ask for ${plan.label}`}
                  </Button>
                ))}
              {upgrade && p.readOnly && <p className="text-xs text-muted-foreground">Read-only preview: asking is off.</p>}
            </section>
          )
        })}
      </div>
      {msg?.error && (
        <p role="alert" className="text-sm text-destructive">
          {msg.error}
        </p>
      )}
      {msg?.message && (
        <p role="status" className="text-sm text-muted-foreground">
          {msg.message}
        </p>
      )}
      <p className="text-xs text-muted-foreground">
        Asking sends a request to NextChapter and {p.orgName}. Nothing is charged until you agree the terms with them. To have Hiring with Outplacement or Learning and
        development, ask for Enterprise.
      </p>
    </div>
  )
}

function PlanPriceBlock({ plan, billing, member, discountPct }: { plan: HiringPlan; billing: Billing; member: boolean; discountPct: number }) {
  if (plan.pricing === 'free') return <p className="text-2xl font-semibold">No charge</p>
  if (plan.pricing === 'ask')
    return (
      <div>
        <p className="text-2xl font-semibold">Ask for pricing</p>
        <p className="text-xs text-muted-foreground">NextChapter sets the price with you.</p>
      </div>
    )
  if (plan.pricing === 'per_seat')
    return (
      <div className="space-y-1">
        <ul className="space-y-0.5 text-sm">
          {OUTPLACEMENT_SEATS.map((s) => (
            <li key={s.key} className="flex justify-between gap-2">
              <span className="font-medium">{s.label}</span>
              <span className="tabular-nums">
                {usd(s.price)} <span className="text-xs text-muted-foreground">a person</span>
              </span>
            </li>
          ))}
        </ul>
        <p className="text-xs text-muted-foreground">
          Volume discounts: {OUTPLACEMENT_VOLUME_DISCOUNTS.slice()
            .reverse()
            .map((d) => `${d.pct}% at ${d.seats} seats`)
            .join(', ')}
          .
        </p>
      </div>
    )
  const price = priceFor(plan.key, billing, { member, memberDiscountPct: discountPct })
  if (!price) return null
  return (
    <div>
      <p className="text-2xl font-semibold tabular-nums">
        {usd(price.pays)} <span className="text-sm font-normal text-muted-foreground">{billingLabel(billing)}</span>
      </p>
      <p className="text-xs text-muted-foreground">
        {price.discountPct ? `${usd(price.list)} list, ${price.discountPct}% member rate. ` : ''}
        {billing === 'YEAR' ? `Two months free against paying monthly (${usd(yearlySaving(plan.key))} at list).` : 'Or pay yearly and get two months free.'}
      </p>
    </div>
  )
}
