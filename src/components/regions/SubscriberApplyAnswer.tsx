'use client'

import Link from 'next/link'
import { useState, useTransition } from 'react'
import { posthog } from '@/lib/posthog/client'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { submitApplyAnswer } from '@/app/jobs/region/[region]/applied/actions'

// Two answers as adjacent buttons; the one picked in the email is the primary action. Saved on the press (a mail scanner opening
// the link changes nothing).
export function SubscriberApplyAnswer({ token, picked, answered, boardHref }: { token: string; picked: 'yes' | 'no'; answered: 'yes' | 'no' | null; boardHref: string }) {
  const [done, setDone] = useState<'yes' | 'no' | null>(answered)
  const [busy, setBusy] = useState<'yes' | 'no' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [, start] = useTransition()

  function send(a: 'yes' | 'no') {
    setBusy(a)
    setError(null)
    start(async () => {
      try {
        const r = await submitApplyAnswer(token, a)
        if (!r.ok) return setError(r.error)
        posthog.capture('apply_confirmation_page_answered', { answer: a, fromEmail: picked })
        setDone(a)
      } catch {
        setError('We couldn’t save that. Check your connection and try again.')
      } finally {
        setBusy(null)
      }
    })
  }

  if (done) {
    return (
      <div role="status" className="space-y-3">
        <p className="text-sm">{done === 'yes' ? 'Thanks. Your application is counted.' : 'Thanks. We won’t ask about this job again.'}</p>
        <div className="flex flex-wrap gap-3">
          <Button type="button" variant="outline" onClick={() => setDone(null)}>Change my answer</Button>
          <Link href={boardHref} className="self-center text-sm font-medium text-primary underline underline-offset-4">See more jobs</Link>
        </div>
      </div>
    )
  }

  return (
    <div className={cn('space-y-2', busy && 'cursor-wait')} aria-busy={!!busy}>
      <div role="group" aria-label="Did you apply?" className="flex gap-2">
        <Button type="button" variant={picked === 'yes' ? 'default' : 'outline'} disabled={!!busy} className={cn(busy && 'cursor-wait')} onClick={() => send('yes')}>
          {busy === 'yes' ? 'Saving…' : 'Yes, I applied'}
        </Button>
        <Button type="button" variant={picked === 'no' ? 'default' : 'outline'} disabled={!!busy} className={cn(busy && 'cursor-wait')} onClick={() => send('no')}>
          {busy === 'no' ? 'Saving…' : 'No'}
        </Button>
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </div>
  )
}
