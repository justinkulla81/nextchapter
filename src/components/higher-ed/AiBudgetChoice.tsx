'use client'

// Admin › Budget and usage: Lock to budget, or Allow overage with a monthly limit in blocks. Server action
// setAiBudgetMode (src/app/i/[slug]/(portal)/ai-budget-actions.ts) checks the person is the organization's admin and sends
// ai_budget_mode_set.

import { useState, useTransition } from 'react'
import posthog from 'posthog-js'
import { Button } from '@/components/ui/button'
import { setAiBudgetMode, type AiBudgetFormState } from '@/app/i/[slug]/(portal)/ai-budget-actions'

type Mode = 'lock' | 'overage'

export function AiBudgetChoice(props: {
  slug: string
  orgId: string
  mode: Mode
  overageBlocks: number
  blockChoices: readonly number[]
  blockPriceUsd: number
  blockSharePct: number
  canChange: boolean
  resetLabel: string
}) {
  const [mode, setMode] = useState<Mode>(props.mode)
  const [blocks, setBlocks] = useState<number>(props.overageBlocks || props.blockChoices[0])
  const [state, setState] = useState<AiBudgetFormState>(undefined)
  const [pending, start] = useTransition()
  const price = `$${props.blockPriceUsd.toLocaleString('en-US')}`
  const dirty = mode !== props.mode || (mode === 'overage' && blocks !== props.overageBlocks)

  const save = () =>
    start(async () => {
      posthog.capture('ai_budget_mode_submitted', { orgId: props.orgId, mode, overageBlocks: mode === 'overage' ? blocks : 0 })
      setState(await setAiBudgetMode(props.slug, mode, blocks))
    })

  return (
    <div className="space-y-4" style={pending ? { cursor: 'wait' } : undefined}>
      <div role="group" aria-label="When the included budget is used" className="flex flex-wrap gap-2">
        <Button type="button" variant={mode === 'lock' ? 'default' : 'outline'} aria-pressed={mode === 'lock'} disabled={!props.canChange || pending} onClick={() => setMode('lock')}>
          Lock to budget
        </Button>
        <Button type="button" variant={mode === 'overage' ? 'default' : 'outline'} aria-pressed={mode === 'overage'} disabled={!props.canChange || pending} onClick={() => setMode('overage')}>
          Allow overage
        </Button>
      </div>
      <p className="max-w-2xl text-sm text-muted-foreground">
        {mode === 'lock'
          ? `Nothing extra is billed. Past the included budget, AI help uses a lighter model until ${props.resetLabel}, so every feature keeps working.`
          : `Members keep the full AI model past the included budget, up to the blocks you approve. Each block adds ${props.blockSharePct}% more full-model use and is billed at ${price}, only when it starts. After the last block, AI help uses the lighter model.`}
      </p>

      {mode === 'overage' && (
        <div className="space-y-2">
          <p className="text-sm font-medium">Monthly limit, at {price} a block</p>
          <div role="group" aria-label="Overage blocks a month" className="flex flex-wrap gap-2">
            {props.blockChoices.map((b) => (
              <Button key={b} type="button" variant={blocks === b ? 'default' : 'outline'} aria-pressed={blocks === b} disabled={!props.canChange || pending} onClick={() => setBlocks(b)}>
                {b} block{b === 1 ? '' : 's'} · up to ${(b * props.blockPriceUsd).toLocaleString('en-US')}
              </Button>
            ))}
          </div>
        </div>
      )}

      {props.canChange ? (
        <Button type="button" onClick={save} disabled={!dirty || pending} aria-describedby={!dirty ? 'ai-budget-nochange' : undefined}>
          {pending ? 'Saving…' : 'Save budget setting'}
        </Button>
      ) : (
        <p className="text-sm text-muted-foreground">Only your organization&apos;s admin can change this setting.</p>
      )}
      {props.canChange && !dirty && !state && (
        <p id="ai-budget-nochange" className="text-xs text-muted-foreground">
          This is your current setting. Pick another choice to save it.
        </p>
      )}
      {state?.ok && <p role="status" className="text-sm text-emerald-700">{state.ok}</p>}
      {state?.error && <p role="alert" className="text-sm text-destructive">{state.error}</p>}
    </div>
  )
}
