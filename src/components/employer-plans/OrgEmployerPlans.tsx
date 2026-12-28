'use client'

import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { cn } from '@/lib/utils'
import { saveOrgPlanSettingsAction, setChamberMemberAction, setEmployerPlanAction, setSponsorshipAction, type PlanResult } from '@/app/i/[slug]/(portal)/employer-plan-actions'
import { HIRING_PLANS, MAX_MEMBER_DISCOUNT_PCT, billingLabel, hiringPlan, priceFor, usd, type Billing, type HiringPlanKey, type PlanPricing } from '@/lib/employer/hiring-plans'

const PRICE_NOTE: Record<PlanPricing, string> = { free: 'Free', fixed: '', per_seat: 'Priced per person', ask: 'Price agreed with NextChapter' }

// Talent Hub › Employer plans: the organization's admin sets each member company's plan, whether it is a member (the member
// rate), a sponsorship (a featured-employer placement), the member discount and the public member directory. Requests from
// "Upgrade" come first. Five plans, so a dropdown; two billing choices, so adjacent buttons (design-principles.md). Billing
// applies to Hiring alone: Outplacement is per person and Learning and development and Enterprise are agreed with NextChapter.

export interface OrgPlanCompany {
  id: string
  name: string
  industry: string | null
  connected: boolean
  plan: HiringPlanKey
  billing: Billing
  member: boolean
  sponsoredUntil: string | null
  requested: { plan: HiringPlanKey; billing: Billing; at: string } | null
  filled: number
}

export interface OrgEmployerPlansProps {
  slug: string
  canEdit: boolean
  /** Why editing is off, said next to the controls. */
  lockedWhy: string | null
  discountPct: number
  directory: boolean
  directoryUrl: string
  companies: OrgPlanCompany[]
}

function Feedback({ r }: { r: PlanResult }) {
  if (r?.error)
    return (
      <p role="alert" className="text-xs text-destructive">
        {r.error}
      </p>
    )
  if (r?.message)
    return (
      <p role="status" className="text-xs text-muted-foreground">
        {r.message}
      </p>
    )
  return null
}

export function OrgEmployerPlans(p: OrgEmployerPlansProps) {
  const requests = p.companies.filter((c) => c.requested)
  return (
    <div className="space-y-8">
      {p.lockedWhy && <p className="rounded-md bg-muted px-3 py-2 text-sm">{p.lockedWhy}</p>}
      <OrgSettings {...p} />
      {requests.length > 0 && (
        <section aria-labelledby="plan-requests" className="space-y-2 rounded-lg bg-amber-50 p-4">
          <h2 id="plan-requests" className="text-base font-semibold">
            Plan requests
          </h2>
          <ul className="space-y-1 text-sm">
            {requests.map((c) => (
              <li key={c.id}>
                <span className="font-medium">{c.name}</span> asked for {hiringPlan(c.requested!.plan).label}
                {hiringPlan(c.requested!.plan).pricing === 'fixed' ? `, ${c.requested!.billing === 'YEAR' ? 'yearly' : 'monthly'}` : ''}, on{' '}
                {new Date(c.requested!.at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })}. Set it below once the terms are agreed.
              </li>
            ))}
          </ul>
        </section>
      )}
      <section aria-labelledby="plan-companies" className="space-y-3">
        <h2 id="plan-companies" className="text-base font-semibold">
          Member companies
        </h2>
        {p.companies.length === 0 ? (
          <p className="text-sm text-muted-foreground">No member companies yet. Add them under Member companies, or import your member list.</p>
        ) : (
          <ul className="divide-y divide-border rounded-lg border border-border bg-card">
            {p.companies.map((c) => (
              <CompanyRow key={c.id} slug={p.slug} c={c} canEdit={p.canEdit} discountPct={p.discountPct} />
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}

function OrgSettings(p: OrgEmployerPlansProps) {
  const [discount, setDiscount] = useState(String(p.discountPct || ''))
  const [directory, setDirectory] = useState(p.directory)
  const [pending, start] = useTransition()
  const [r, setR] = useState<PlanResult>(undefined)
  const save = (dir: boolean) =>
    start(async () => {
      setR(undefined)
      setR(await saveOrgPlanSettingsAction(p.slug, discount, dir))
    })
  return (
    <section aria-labelledby="plan-settings" className={cn('grid gap-4 rounded-lg border border-border bg-card p-4 sm:grid-cols-2', pending && 'cursor-wait')}>
      <h2 id="plan-settings" className="text-base font-semibold sm:col-span-2">
        Member rate and directory
      </h2>
      <div className="space-y-1.5">
        <Label htmlFor="member-discount">Member discount on Hiring (%)</Label>
        <div className="flex gap-2">
          <Input id="member-discount" type="number" min={0} max={MAX_MEMBER_DISCOUNT_PCT} value={discount} onChange={(e) => setDiscount(e.target.value)} disabled={!p.canEdit || pending} className="w-24" />
          <Button type="button" size="sm" className="h-10" disabled={!p.canEdit || pending} onClick={() => save(directory)}>
            Save discount
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">Applied automatically to every company you mark as a member. 0 to {MAX_MEMBER_DISCOUNT_PCT}.</p>
      </div>
      <div className="space-y-1.5">
        <p id="dir-label" className="text-sm font-medium">
          Public member directory
        </p>
        <div role="group" aria-labelledby="dir-label" className="flex gap-1">
          {[true, false].map((on) => (
            <Button
              key={String(on)}
              type="button"
              size="sm"
              variant={directory === on ? 'secondary' : 'outline'}
              aria-pressed={directory === on}
              disabled={!p.canEdit || pending}
              onClick={() => {
                setDirectory(on)
                save(on)
              }}
            >
              {on ? 'On' : 'Off'}
            </Button>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">
          {directory ? (
            <>
              Members are listed at{' '}
              <a href={p.directoryUrl} className="text-primary hover:underline" target="_blank" rel="noopener noreferrer">
                {p.directoryUrl}
              </a>
              , sponsors first.
            </>
          ) : (
            'Off: no public page. Turn it on to list your members, sponsors first.'
          )}
        </p>
      </div>
      <div className="sm:col-span-2">
        <Feedback r={r} />
      </div>
    </section>
  )
}

function CompanyRow({ slug, c, canEdit, discountPct }: { slug: string; c: OrgPlanCompany; canEdit: boolean; discountPct: number }) {
  const [plan, setPlanState] = useState(c.plan)
  const [billing, setBilling] = useState(c.billing)
  const [member, setMember] = useState(c.member)
  const [until, setUntil] = useState(c.sponsoredUntil?.slice(0, 10) ?? '')
  const [pending, start] = useTransition()
  const [r, setR] = useState<PlanResult>(undefined)
  const run = (fn: () => Promise<PlanResult>, after?: () => void) =>
    start(async () => {
      setR(undefined)
      const out = await fn()
      setR(out)
      if (out?.ok) after?.()
    })
  const price = priceFor(plan, billing, { member, memberDiscountPct: discountPct })
  const off = !canEdit || pending
  return (
    <li className={cn('space-y-3 p-4', pending && 'cursor-wait')}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="font-medium">
          {c.name}
          {c.industry && <span className="ml-2 text-xs font-normal text-muted-foreground">{c.industry}</span>}
        </p>
        <p className="text-xs text-muted-foreground">
          {price ? `${usd(price.pays)} ${billingLabel(billing)}${price.discountPct ? ` (member rate)` : ''}` : PRICE_NOTE[hiringPlan(plan).pricing]} · {c.filled} filled through the board
        </p>
      </div>
      <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
        <div className="space-y-1">
          <Label htmlFor={`plan-${c.id}`} className="text-xs font-medium text-muted-foreground">
            Plan
          </Label>
          <select
            id={`plan-${c.id}`}
            value={plan}
            disabled={off}
            onChange={(e) => {
              const next = e.target.value as HiringPlanKey
              run(() => setEmployerPlanAction(slug, c.id, next, billing), () => setPlanState(next))
            }}
            className="h-7 w-56 rounded-md border border-input bg-background px-2 text-sm"
          >
            {HIRING_PLANS.map((pl) => (
              <option key={pl.key} value={pl.key}>
                {pl.label}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1">
          <p className="text-xs font-medium text-muted-foreground">Billed</p>
          <div role="group" aria-label={`${c.name} billing`} className="flex gap-1">
            {(['MONTH', 'YEAR'] as const).map((b) => (
              <Button key={b} type="button" size="sm" variant={billing === b ? 'secondary' : 'outline'} aria-pressed={billing === b} disabled={off || hiringPlan(plan).pricing !== 'fixed'} onClick={() => run(() => setEmployerPlanAction(slug, c.id, plan, b), () => setBilling(b))}>
                {b === 'MONTH' ? 'Monthly' : 'Yearly'}
              </Button>
            ))}
          </div>
          {hiringPlan(plan).pricing !== 'fixed' && <p className="text-xs text-muted-foreground">Monthly or yearly applies to Hiring only.</p>}
        </div>
        <div className="space-y-1">
          <p className="text-xs font-medium text-muted-foreground">Member</p>
          <div role="group" aria-label={`${c.name} is a member`} className="flex gap-1">
            {[true, false].map((m) => (
              <Button key={String(m)} type="button" size="sm" variant={member === m ? 'secondary' : 'outline'} aria-pressed={member === m} disabled={off} onClick={() => run(() => setChamberMemberAction(slug, c.id, m), () => setMember(m))}>
                {m ? 'Member' : 'Not a member'}
              </Button>
            ))}
          </div>
        </div>
        <div className="space-y-1">
          <Label htmlFor={`sponsor-${c.id}`} className="text-xs font-medium text-muted-foreground">
            Sponsor: featured through
          </Label>
          <div className="flex gap-1">
            <Input id={`sponsor-${c.id}`} type="date" value={until} onChange={(e) => setUntil(e.target.value)} disabled={off || !c.connected} className="h-7 w-40 text-sm" />
            <Button type="button" size="sm" variant="outline" disabled={off || !c.connected || !until} onClick={() => run(() => setSponsorshipAction(slug, c.id, until))}>
              Feature
            </Button>
            {c.sponsoredUntil && (
              <Button type="button" size="sm" variant="ghost" disabled={off} onClick={() => run(() => setSponsorshipAction(slug, c.id, ''), () => setUntil(''))}>
                End
              </Button>
            )}
          </div>
          {!c.connected && <p className="text-xs text-muted-foreground">Connect its login first (Member companies, Portal access).</p>}
        </div>
      </div>
      <Feedback r={r} />
    </li>
  )
}
