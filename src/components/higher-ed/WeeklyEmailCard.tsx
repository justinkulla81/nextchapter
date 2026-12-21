'use client'

import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { posthog } from '@/lib/posthog/client'
import { sendWeeklyEmailPreviewAction, setWeeklyEmailAction, type WeeklyEmailResult } from '@/app/i/[slug]/(portal)/weekly-email-actions'

// Admin › Overview: the Monday "what changed" email, off by default. On/Off as two buttons, and a preview sent to yourself now.
export function WeeklyEmailCard({ slug, orgId, on: initial, canEdit }: { slug: string; orgId: string; on: boolean; canEdit: boolean }) {
  const [on, setOn] = useState(initial)
  const [msg, setMsg] = useState<WeeklyEmailResult | null>(null)
  const [pending, start] = useTransition()
  const run = (fn: () => Promise<WeeklyEmailResult>, after?: (r: WeeklyEmailResult) => void) =>
    start(async () => {
      setMsg(null)
      try {
        const r = await fn()
        setMsg(r)
        after?.(r)
      } catch {
        setMsg({ ok: false, message: 'That did not go through. Reload the page and try again.' })
      }
    })
  const toggle = (v: boolean) => {
    if (v === on) return
    posthog.capture('org_weekly_email_toggle_clicked', { orgId, on: v })
    run(() => setWeeklyEmailAction(slug, v), (r) => r.ok && setOn(v))
  }
  return (
    <section id="monday-email" aria-labelledby="monday-email-h" className={cn('space-y-3 rounded-lg border border-border bg-card p-4', pending && 'cursor-wait')}>
      <div>
        <h2 id="monday-email-h" className="text-base font-semibold">
          Monday email: what changed this week
        </h2>
        <p className="max-w-2xl text-sm text-muted-foreground">
          Every Monday, your admins get the three numbers that moved most in your region and the markets you track (new degree jobs, layoffs, unemployment
          claims, your sign-ups), why each matters, and one decision to make, with one button.
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <span className="inline-flex items-center gap-1" role="group" aria-label="Monday email">
          <Button type="button" size="sm" variant={on ? 'default' : 'outline'} aria-pressed={on} disabled={pending || !canEdit} onClick={() => toggle(true)}>
            On
          </Button>
          <Button type="button" size="sm" variant={!on ? 'default' : 'outline'} aria-pressed={!on} disabled={pending || !canEdit} onClick={() => toggle(false)}>
            Off
          </Button>
        </span>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={pending || !canEdit}
          onClick={() => {
            posthog.capture('org_weekly_email_preview_clicked', { orgId })
            run(() => sendWeeklyEmailPreviewAction(slug))
          }}
        >
          {pending ? 'Sending…' : 'Send me a preview now'}
        </Button>
      </div>
      {!canEdit && <p className="text-xs text-muted-foreground">Only an admin can change this. Ask an admin on your team.</p>}
      {msg && (
        <p role="status" className={cn('text-sm', msg.ok ? 'text-emerald-800' : 'text-destructive')}>
          {msg.message}
        </p>
      )}
    </section>
  )
}
