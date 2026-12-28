'use client'

import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { posthog } from '@/lib/posthog/client'
import { askEmployerToConfirm, saveMoverSettings, type MoverActionResult } from '@/app/i/[slug]/(portal)/mover-actions'
import { RECRUITED_RULES } from '@/lib/workforce/move-verification'

function Note({ r }: { r: MoverActionResult }) {
  if (r?.error) return <p role="alert" className="text-xs text-destructive">{r.error}</p>
  if (r?.ok && r.message) return <p role="status" className="text-xs text-muted-foreground">{r.message}</p>
  return null
}

/** Check-ins on or off, and which level counts as recruited (three choices, adjacent buttons). */
export function MoverSettingsForm({ slug, on, recruited, readOnly }: { slug: string; on: boolean; recruited: string; readOnly: boolean }) {
  const [state, setState] = useState<MoverActionResult>(undefined)
  const [pending, start] = useTransition()
  const save = (patch: { on?: boolean; recruited?: string }) => start(async () => setState(await saveMoverSettings(slug, patch)))
  return (
    <div className={cn('space-y-3', pending && 'cursor-wait')}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-medium">Check-ins at 30, 90 and 180 days</span>
        <div role="group" aria-label="Check-ins" className="inline-flex rounded-md border border-border">
          {[true, false].map((v) => (
            <button key={String(v)} type="button" disabled={readOnly || pending} aria-pressed={on === v} onClick={() => save({ on: v })} className={cn('px-3 py-1.5 text-sm first:rounded-l-md last:rounded-r-md', on === v ? 'bg-muted font-medium' : 'text-muted-foreground hover:bg-muted/60', pending && 'cursor-wait')}>
              {v ? 'On' : 'Off'}
            </button>
          ))}
        </div>
      </div>
      <div className="space-y-1.5">
        <p className="text-sm font-medium">What counts as a recruited household</p>
        <div role="group" aria-label="What counts as recruited" className="flex flex-wrap gap-2">
          {RECRUITED_RULES.map((r) => (
            <Button key={r.key} type="button" size="sm" variant={recruited === r.key ? 'default' : 'outline'} aria-pressed={recruited === r.key} disabled={readOnly || pending} onClick={() => save({ recruited: r.key })} className={cn(pending && 'cursor-wait')}>
              {r.label}
            </Button>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">Every level is always shown on its own; this picks the one the headline counts. Set it to the state&apos;s proof rule.</p>
      </div>
      {readOnly && <p className="text-xs text-muted-foreground">Read-only seat: an admin can change these.</p>}
      <Note r={state} />
    </div>
  )
}

/**
 * The employer confirmation goes out by itself when the person answers (move-verification-data.ts). Staff get "Resend", once, while
 * the employer has not answered, or "Send to the employer" when the automatic email could not go out (no contact yet). When it
 * cannot be used, the reason shows next to it.
 */
export function AskEmployerButton({ slug, memberId, institutionId, block, readOnly, sent }: { slug: string; memberId: string; institutionId: string; block: string | null; readOnly: boolean; sent: boolean }) {
  const [state, setState] = useState<MoverActionResult>(undefined)
  const [pending, start] = useTransition()
  const why = readOnly ? 'Read-only seat: an admin can resend.' : block
  if (state?.ok) return <Note r={state} />
  return (
    <div className="space-y-1">
      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={!!why || pending}
        aria-busy={pending}
        className={cn(pending && 'cursor-wait')}
        onClick={() => {
          posthog.capture('employer_confirmation_clicked', { institutionId, memberId, resend: sent })
          start(async () => setState(await askEmployerToConfirm(slug, memberId)))
        }}
      >
        {pending ? 'Sending…' : sent ? 'Resend' : 'Send to the employer'}
      </Button>
      {why && <p className="text-xs text-muted-foreground">{why}</p>}
      <Note r={state} />
    </div>
  )
}
