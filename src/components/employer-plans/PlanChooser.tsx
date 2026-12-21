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
  PRO_OUTPLACEMENT_DISCOUNT_PCT,
  billingLabel,
  priceFor,
  seatPrice,
  upgradesFrom,
  usd,
  yearlySaving,
  type Billing,
  type HiringPlanKey,
} from '@/lib/employer/hiring-plans'

// "Your plan" in a member company's portal: the three plans with this company's prices (the member rate applied automatically)
// and one primary action, asking for the next plan up. Asking sends a request, never a checkout. Portal only: prices never go on
// the public website.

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
  return (
    <div className={cn('space-y-6', pending && 'cursor-wait')}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {p.member && p.discountPct > 0
            ? `As a member of ${p.orgName} you get ${p.discountPct}% off Hiring and Hiring Pro. The prices below include it.`
            : p.member
              ? `Prices for ${p.orgName} members.`
              : `You are not listed as a member of ${p.orgName}, so these are list prices.`}
        </p>
        <div role="group" aria-label="Billing" className="flex gap-1">
          {(['MONTH', 'YEAR'] as const).map((b) => (
            <Button key={b} type="button" size="sm" variant={billing === b ? 'secondary' : 'outline'} aria-pressed={billing === b} onClick={() => pickBilling(b)}>
              {b === 'MONTH' ? 'Monthly' : 'Yearly'}
            </Button>
          ))}
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        {HIRING_PLANS.map((plan, i) => {
          const price = priceFor(plan.key, billing, { member: p.member, memberDiscountPct: p.discountPct })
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
              <div>
                {price ? (
                  <>
                    <p className="text-2xl font-semibold tabular-nums">
                      {usd(price.pays)} <span className="text-sm font-normal text-muted-foreground">{billingLabel(billing)}</span>
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {price.discountPct ? `${usd(price.list)} list, ${price.discountPct}% member rate. ` : ''}
                      {billing === 'YEAR' ? `Two months free against paying monthly (${usd(yearlySaving(plan.key))} at list).` : 'Or pay yearly and get two months free.'}
                    </p>
                  </>
                ) : (
                  <p className="text-2xl font-semibold">No charge</p>
                )}
              </div>
              <div className="flex-1 space-y-2">
                {i > 0 && <p className="text-xs font-medium text-muted-foreground">Everything in {HIRING_PLANS[i - 1].label}, plus:</p>}
                <ul className="space-y-1.5 text-sm">
                  {plan.adds.map((f) => (
                    <li key={f} className="flex gap-2">
                      <Check className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                      <span>{FEATURE_LABELS[f]}</span>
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
      <p className="text-xs text-muted-foreground">Asking sends a request to NextChapter and {p.orgName}. Nothing is charged until you agree the terms with them.</p>

      <section aria-labelledby="outplacement-seats" className="space-y-2 rounded-lg bg-muted/40 p-4">
        <h2 id="outplacement-seats" className="text-sm font-semibold">
          Outplacement, when you have a layoff
        </h2>
        <p className="text-sm text-muted-foreground">
          Sold per person, on its own, never inside a hiring plan. Hiring Pro takes {PRO_OUTPLACEMENT_DISCOUNT_PCT}% off each seat.
        </p>
        <ul className="grid gap-2 text-sm sm:grid-cols-3">
          {OUTPLACEMENT_SEATS.map((s) => {
            const yours = seatPrice(s.price, p.plan)
            return (
              <li key={s.key} className="rounded-md bg-card px-3 py-2">
                <span className="font-medium">{s.label}</span>{' '}
                <span className="tabular-nums">{usd(yours)}</span>
                {yours !== s.price && <span className="text-xs text-muted-foreground"> (was {usd(s.price)})</span>}
                <span className="block text-xs text-muted-foreground">a person</span>
              </li>
            )
          })}
        </ul>
      </section>
    </div>
  )
}
