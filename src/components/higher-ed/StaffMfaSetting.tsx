'use client'

// Admin › Staff › Security: "Require two-step login for staff" (owner brief, 2026-12-21). Two choices, so two adjacent buttons.

import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { SpinnerCursor } from '@/components/ui/spinner-cursor'
import { cn } from '@/lib/utils'

type Result = { ok?: boolean; error?: string; message?: string } | undefined

export function StaffMfaSetting({ required, selfVerified, mfaHref, save }: { required: boolean; selfVerified: boolean; mfaHref: string; save: (on: boolean) => Promise<Result> }) {
  const [on, setOn] = useState(required)
  const [result, setResult] = useState<Result>(undefined)
  const [pending, start] = useTransition()
  const pick = (v: boolean) =>
    start(async () => {
      if (v === on) return
      const r = await save(v)
      setResult(r)
      if (r?.ok) setOn(v)
    })
  return (
    <section aria-labelledby="staff-mfa" className={cn('space-y-2 rounded-lg border border-border bg-card p-4', pending && 'cursor-wait')} aria-busy={pending}>
      <SpinnerCursor active={pending} />
      <h3 id="staff-mfa" className="text-sm font-semibold">
        Require two-step login for staff
      </h3>
      <p className="text-xs text-muted-foreground">Everyone with a staff seat enters a code from an authenticator app after signing in. Job seekers, member companies and partners are not asked.</p>
      <div role="group" aria-labelledby="staff-mfa" className="flex gap-2">
        <Button type="button" size="sm" variant={on ? 'outline' : 'secondary'} aria-pressed={!on} onClick={() => pick(false)} disabled={pending}>
          Optional
        </Button>
        <Button type="button" size="sm" variant={on ? 'secondary' : 'outline'} aria-pressed={on} onClick={() => pick(true)} disabled={pending || (!on && !selfVerified)} aria-describedby={!on && !selfVerified ? 'staff-mfa-why' : undefined}>
          Required
        </Button>
      </div>
      {!on && !selfVerified && (
        <p id="staff-mfa-why" className="text-xs text-muted-foreground">
          To require it, first <a href={mfaHref} className="font-medium text-primary underline">set up two-step login for yourself</a>, so you can’t be locked out.
        </p>
      )}
      {result?.error && (
        <p role="alert" className="text-xs text-destructive">
          {result.error}
        </p>
      )}
      {result?.message && (
        <p role="status" className="text-xs text-muted-foreground">
          {result.message}
        </p>
      )}
    </section>
  )
}
