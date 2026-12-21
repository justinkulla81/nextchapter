'use client'

import Link from 'next/link'
import { useEffect, useState, useTransition } from 'react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { posthog } from '@/lib/posthog/client'
import { answerApplyPrompts } from '@/app/dashboard/find-my-job/my-jobs-actions'
import { GetNoticedLines, type NoticedOfferView } from './GetNoticedLines'

// The weekly email's "Did you apply?" answered on the page (src/app/dashboard/apply-check). Two answers, adjacent buttons; the one
// picked in the email is the primary action. Yes logs it in My jobs and, for a member employer that takes flags, offers
// "Let <company> know".
export function ApplyCheck({ trackedJobId, picked, already, offers: initialOffers }: { trackedJobId: string; picked: 'applied' | 'not_yet'; already: boolean; offers: NoticedOfferView[] }) {
  const [answer, setAnswer] = useState<'applied' | 'not_yet' | null>(already ? 'applied' : null)
  const [offers, setOffers] = useState<NoticedOfferView[]>(initialOffers)
  const [progress, setProgress] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<'applied' | 'not_yet' | null>(null)
  const [, start] = useTransition()

  useEffect(() => {
    posthog.capture('apply_check_opened', { trackedJobId, picked, already })
  }, [trackedJobId, picked, already])

  function send(a: 'applied' | 'not_yet') {
    setBusy(a)
    setError(null)
    start(async () => {
      try {
        const r = await answerApplyPrompts([trackedJobId], a)
        if (!r.ok) return setError(r.error)
        posthog.capture('apply_check_answered', { trackedJobId, answer: a, fromEmail: picked })
        setAnswer(a)
        if (r.progress) setProgress(r.progress)
        if (r.offers?.length) setOffers(r.offers)
      } catch {
        setError('We couldn’t save that. Check your connection and try again.')
      } finally {
        setBusy(null)
      }
    })
  }

  if (answer === 'not_yet') {
    return (
      <div className="space-y-2">
        <p role="status" className="text-sm">Saved. We&apos;ll ask again in a couple of days.</p>
        <Link href="/dashboard" className="text-sm font-medium text-primary underline underline-offset-4">Back to Home</Link>
      </div>
    )
  }

  if (answer === 'applied') {
    return (
      <div className="max-w-2xl space-y-4">
        <p role="status" className="text-sm">Logged in My jobs.{progress ? ` ${progress}` : ''}</p>
        {offers.length > 0 && (
          <div className="rounded-md border border-border bg-muted/40 px-3 py-2">
            <GetNoticedLines noticed={{ offers, seen: [], nudges: [] }} placement="apply_check" />
          </div>
        )}
        <Link href="/dashboard" className="text-sm font-medium text-primary underline underline-offset-4">Back to Home</Link>
      </div>
    )
  }

  return (
    <div className={cn('space-y-2', busy && 'cursor-wait')} aria-busy={!!busy}>
      <div role="group" aria-label="Did you apply?" className="flex gap-2">
        <Button type="button" variant={picked === 'applied' ? 'default' : 'outline'} disabled={!!busy} className={cn(busy && 'cursor-wait')} onClick={() => send('applied')}>
          {busy === 'applied' ? 'Saving…' : 'Yes, I applied'}
        </Button>
        <Button type="button" variant={picked === 'not_yet' ? 'default' : 'outline'} disabled={!!busy} className={cn(busy && 'cursor-wait')} onClick={() => send('not_yet')}>
          {busy === 'not_yet' ? 'Saving…' : 'Not yet'}
        </Button>
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </div>
  )
}
