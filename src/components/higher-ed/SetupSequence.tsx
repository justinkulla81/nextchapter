'use client'

// Admin › Overview for a workforce organization: first-login setup, one step on screen at a time (owner brief, 2026-12-21).
// Each step has one primary action and shows what it gave the admin as soon as it is done. Skippable and resumable: the server
// decides where to resume (src/lib/workforce/setup-sequence.ts), the dots open any step.

import { useState, useTransition, type ReactNode } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import posthog from 'posthog-js'
import { Check } from 'lucide-react'
import { Button, buttonVariants } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { nextSetupStep, type SetupStep, type SetupStepKey } from '@/lib/workforce/setup-sequence'
import { MarketPicker, type MarketNumbers } from './MarketPicker'
import { BulkInviteForm } from './BulkInviteForm'
import { IndustryPicker, type IndustryChoice } from './IndustryControls'

type Result = { ok?: boolean; error?: string; message?: string; failed?: { label: string; reason: string }[]; links?: { org: string; url: string }[] } | undefined

export interface SetupSequenceProps {
  slug: string
  orgName: string
  steps: SetupStep[]
  initial: SetupStepKey
  staffRoles: boolean
  hrefs: { region: string; branding: string; plan: string }
  markets: { choices: { cbsa: string; name: string }[]; suggested: string[]; tracked: MarketNumbers[]; trackerUrl: string }
  /** The Industries step (src/lib/workforce/industries.ts): the region's suggested industries, the rest, and what is tracked. */
  industries?: { suggested: IndustryChoice[]; others: IndustryChoice[]; tracked: string[]; layoffMin: number }
  actions: {
    skip: (step: string) => Promise<Result>
    saveMarkets: (cbsas: string[]) => Promise<Result & { markets?: MarketNumbers[] }>
    saveIndustries?: (codes: string[], layoffMin: number) => Promise<Result>
    staff: (text: string, option: string) => Promise<Result>
    partners: (text: string, option: string) => Promise<Result>
    companies: (text: string, option: string) => Promise<Result>
  }
}

export function SetupSequence(p: SetupSequenceProps) {
  const [shown, setShown] = useState<SetupStepKey>(p.initial)
  const [pending, start] = useTransition()
  const router = useRouter()
  const i = Math.max(0, p.steps.findIndex((s) => s.key === shown))
  const step = p.steps[i]
  const next = nextSetupStep(p.steps, step.key)
  const nextTitle = next ? p.steps.find((s) => s.key === next)!.title : null

  const open = (key: SetupStepKey, how: 'dot' | 'next' | 'skip') => {
    setShown(key)
    posthog.capture('setup_step_opened', { slug: p.slug, step: key, how })
  }
  const skip = () =>
    start(async () => {
      await p.actions.skip(step.key)
      if (next) open(next, 'skip')
      router.refresh()
    })

  return (
    <section aria-labelledby="setup-title" className={cn('space-y-4 rounded-xl border border-border bg-card p-5 sm:p-6', pending && 'cursor-wait')}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
          Set up {p.orgName} · Step {i + 1} of {p.steps.length}
        </p>
        <ol className="flex items-center gap-1.5" aria-label="Setup steps">
          {p.steps.map((s, n) => (
            <li key={s.key}>
              <button
                type="button"
                onClick={() => open(s.key, 'dot')}
                aria-label={`Step ${n + 1}: ${s.title}${s.done ? ' (done)' : ''}`}
                aria-current={s.key === step.key ? 'step' : undefined}
                className={cn(
                  'flex size-6 items-center justify-center rounded-full border text-[11px] font-medium',
                  s.key === step.key ? 'border-foreground bg-foreground text-background' : s.done ? 'border-emerald-600 bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300' : 'border-border text-muted-foreground',
                )}
              >
                {s.done && s.key !== step.key ? <Check className="size-3.5" aria-hidden /> : n + 1}
              </button>
            </li>
          ))}
        </ol>
      </div>

      <div className="space-y-1">
        <h2 id="setup-title" className="text-lg font-semibold">
          {step.title}
        </h2>
        <p className="max-w-2xl text-sm text-muted-foreground">{step.why}</p>
        <p className="max-w-2xl text-xs text-muted-foreground">
          <span className="font-medium text-foreground">How it works:</span> {step.how}
        </p>
      </div>

      {step.done && step.payoff && (
        <p className="flex items-center gap-2 text-sm font-medium text-emerald-700 dark:text-emerald-400" role="status">
          <Check className="size-4" aria-hidden /> {step.payoff}
        </p>
      )}

      <div>{STEP_BODIES[step.key](p)}</div>

      <div className="flex flex-wrap items-center gap-3 border-t border-border pt-4">
        {step.done && next ? (
          <Button type="button" onClick={() => open(next, 'next')}>
            Next: {nextTitle}
          </Button>
        ) : null}
        {!step.done && (
          <Button type="button" variant="ghost" onClick={skip} disabled={pending}>
            {pending ? 'Skipping…' : 'Skip for now'}
          </Button>
        )}
        {!next && step.done && <p className="text-sm text-muted-foreground">That was the last step. Your full checklist is below.</p>}
      </div>
    </section>
  )
}

// Each step's body, registered by id (the step definitions are in src/lib/workforce/setup-sequence.ts). One primary action each.
const actionLink = (p: SetupSequenceProps, step: SetupStepKey, href: string, label: string, done: boolean, extra: Record<string, unknown> = {}) => (
  <Link href={href} className={buttonVariants({ variant: done ? 'outline' : 'default' })} onClick={() => posthog.capture('setup_step_action_clicked', { slug: p.slug, step, ...extra })}>
    {label}
  </Link>
)
const doneOf = (p: SetupSequenceProps, key: SetupStepKey) => !!p.steps.find((s) => s.key === key)?.done

const STEP_BODIES: Record<SetupStepKey, (p: SetupSequenceProps) => ReactNode> = {
  region: (p) => actionLink(p, 'region', p.hrefs.region, doneOf(p, 'region') ? 'Change your region' : 'Set your region', doneOf(p, 'region')),
  markets: (p) => <MarketPicker slug={p.slug} choices={p.markets.choices} suggested={p.markets.suggested} tracked={p.markets.tracked} trackerUrl={p.markets.trackerUrl} save={p.actions.saveMarkets} />,
  industries: (p) =>
    p.industries && p.actions.saveIndustries ? (
      <IndustryPicker suggested={p.industries.suggested} others={p.industries.others} tracked={p.industries.tracked} layoffMin={p.industries.layoffMin} save={p.actions.saveIndustries} />
    ) : (
      <p className="text-sm text-muted-foreground">Set your region first: the suggestions come from its industries.</p>
    ),
  branding: (p) => actionLink(p, 'branding', p.hrefs.branding, doneOf(p, 'branding') ? 'Change your logo and color' : 'Add your logo and color', doneOf(p, 'branding')),
  team: (p) => (p.staffRoles ? <BulkInviteForm kind="staff" slug={p.slug} run={p.actions.staff} /> : actionLink(p, 'team', p.hrefs.plan, 'See what the paid plan adds', false, { locked: true })),
  partners: (p) => <BulkInviteForm kind="partners" slug={p.slug} run={p.actions.partners} />,
  members: (p) => <BulkInviteForm kind="companies" slug={p.slug} run={p.actions.companies} />,
}
