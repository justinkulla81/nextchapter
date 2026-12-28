'use client'

import { useState, useTransition } from 'react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { posthog } from '@/lib/posthog/client'
import { WarnWebhooksPanel, type WebhookRow } from '@/components/warn/WarnWebhooksPanel'
import type { WebhookActionResult, WebhookFormState } from '@/app/i/[slug]/(portal)/warn-webhook-actions'
import { setFlagDigestAction } from '@/app/i/[slug]/(portal)/get-noticed-actions'

// Employer view › Applicants, under the tracker (Get noticed, src/lib/get-noticed/): "Tell me when someone from the board applies"
// and the company's own webhook for those people. Two options, so two adjacent buttons (design-principles.md).

export interface GetNoticedPanelProps {
  slug: string
  orgName: string
  on: boolean
  /** What the plan gives when the company has not chosen (on for Hiring and up). */
  planDefault: boolean
  readOnly: boolean
  /** Null: the webhooks could not be read. */
  webhooks: WebhookRow[] | null
  max: number
  actions: {
    create: (prev: WebhookFormState, f: FormData) => Promise<WebhookFormState>
    test: (id: string) => Promise<WebhookActionResult>
    setActive: (id: string, active: boolean) => Promise<WebhookActionResult>
    remove: (id: string) => Promise<WebhookActionResult>
  }
}

export function GetNoticedPanel(p: GetNoticedPanelProps) {
  const [on, setOn] = useState(p.on)
  const [busy, setBusy] = useState<boolean | null>(null)
  const [msg, setMsg] = useState<WebhookActionResult | null>(null)
  const [, start] = useTransition()
  const choose = (next: boolean) => {
    if (next === on) return
    setBusy(next)
    setMsg(null)
    start(async () => {
      try {
        const r = await setFlagDigestAction(p.slug, next)
        setMsg(r)
        if (r.ok) setOn(next)
      } catch {
        setMsg({ ok: false, message: 'That did not save. Reload the page and try again.' })
      } finally {
        setBusy(null)
      }
    })
  }
  return (
    <section aria-labelledby="get-noticed-title" className={cn('space-y-4 rounded-lg border border-border bg-card p-4', busy !== null && 'cursor-wait')}>
      <div className="space-y-1">
        <h2 id="get-noticed-title" className="text-base font-semibold">People from {p.orgName}&apos;s board who applied in your system</h2>
        <p className="max-w-2xl text-sm text-muted-foreground">
          Most people from the board apply on your own careers site, where an application can get lost. When this is on, they can let you know they applied and share
          their Dossier (their candidate profile) with you. They land here as New, and in your Tuesday email with a link to each Dossier. They hear when you open it, nothing more.
        </p>
      </div>
      <div className="space-y-1.5">
        <p id="flag-digest-label" className="text-sm font-medium">Tell me when someone from the board applies</p>
        <div role="group" aria-labelledby="flag-digest-label" className="flex gap-1">
          {[true, false].map((v) => (
            <Button
              key={String(v)}
              type="button"
              size="sm"
              variant={on === v ? 'secondary' : 'outline'}
              aria-pressed={on === v}
              disabled={p.readOnly || busy !== null}
              className={cn(busy !== null && 'cursor-wait')}
              onClick={() => choose(v)}
            >
              {busy === v ? 'Saving…' : v ? 'On' : 'Off'}
            </Button>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">
          {p.readOnly ? 'Read-only: your company’s hiring contact can change this.' : `Your plan’s default is ${p.planDefault ? 'on' : 'off'}.`}
        </p>
        {msg && (
          <p role={msg.ok ? 'status' : 'alert'} className={cn('text-sm', msg.ok ? 'text-muted-foreground' : 'text-destructive')}>
            {msg.message}
          </p>
        )}
      </div>
      <details onToggle={(e) => (e.currentTarget as HTMLDetailsElement).open && posthog.capture('employer_webhooks_opened', { slug: p.slug })}>
        <summary className="cursor-pointer text-sm font-medium text-primary">Send them to your ATS or Zapier (webhook)</summary>
        <div className="pt-3">
          {p.webhooks === null ? (
            <p role="alert" className="text-sm text-destructive">Your webhooks could not be loaded right now. Reload the page in a minute.</p>
          ) : (
            <WarnWebhooksPanel audience="employer" webhooks={p.webhooks} canEdit={!p.readOnly} defaultStates="" defaultCounties="" regionHint="" max={p.max} actions={p.actions} />
          )}
        </div>
      </details>
    </section>
  )
}
