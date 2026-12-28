'use client'

// One feature switch in Settings › Features: two adjacent buttons (On, Off), the safe default kept, a busy cursor while it saves,
// and the result in words. Fires org_feature_toggled when the change is saved; the Simple view switch (feature "simpleView")
// saves through setSimpleView and fires simple_view_toggled.

import { useState, useTransition } from 'react'
import posthog from 'posthog-js'
import { cn } from '@/lib/utils'
import { setPortalFeature, setSimpleView } from '@/app/i/[slug]/(portal)/portal-feature-actions'

export function PortalFeatureSwitch({ slug, institutionId, feature, label, on: initial, disabledWhy }: { slug: string; institutionId: string; feature: string; label: string; on: boolean; disabledWhy: string | null }) {
  const [on, setOn] = useState(initial)
  const [pending, start] = useTransition()
  const [msg, setMsg] = useState<{ error?: string; message?: string } | null>(null)
  const choose = (next: boolean) => {
    if (next === on || disabledWhy) return
    start(async () => {
      const simple = feature === 'simpleView'
      const r = simple ? await setSimpleView(slug, next) : await setPortalFeature(slug, feature, next)
      setMsg(r)
      if (!r.error) {
        setOn(next)
        if (simple) posthog.capture('simple_view_toggled', { institutionId, on: next })
        else posthog.capture('org_feature_toggled', { institutionId, feature, on: next })
      }
    })
  }
  const btn = (value: boolean) =>
    cn(
      'h-8 px-3 text-sm font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:cursor-not-allowed',
      on === value ? 'bg-foreground text-background' : 'bg-card text-muted-foreground hover:bg-muted',
      pending && 'cursor-wait',
    )
  return (
    <div className={cn('flex shrink-0 flex-col items-end gap-1', pending && 'cursor-wait')}>
      <div role="group" aria-label={`${label}: ${on ? 'on' : 'off'}`} className="inline-flex overflow-hidden rounded-md border border-border">
        <button type="button" className={btn(true)} aria-pressed={on} disabled={!!disabledWhy || pending} onClick={() => choose(true)}>
          On
        </button>
        <button type="button" className={cn(btn(false), 'border-l border-border')} aria-pressed={!on} disabled={!!disabledWhy || pending} onClick={() => choose(false)}>
          Off
        </button>
      </div>
      {msg?.error ? <p role="alert" className="max-w-64 text-right text-xs text-destructive">{msg.error}</p> : msg?.message ? <p role="status" className="text-xs text-muted-foreground">{msg.message}</p> : null}
    </div>
  )
}
