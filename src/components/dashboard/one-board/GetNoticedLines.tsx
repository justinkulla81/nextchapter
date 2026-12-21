'use client'

import { useState, useTransition } from 'react'
import { cn } from '@/lib/utils'
import { posthog } from '@/lib/posthog/client'
import { CopyButton } from '@/components/ui/copy-button'
import { followUpMailto } from '@/lib/get-noticed/rules'
import { declineFlagOfferAction, shareWithEmployerAction, stopSharingAction, type NoticedResult } from '@/app/dashboard/get-noticed-actions'

// Get noticed on Home (src/lib/get-noticed/): lines inside the existing "Did you apply?" box, never a card of their own.
//   offer:  "Let <company> know, and share my Dossier with them" after a Yes, for a member employer that takes flags
//   seen:   "Your Dossier was viewed by <company>"
//   nudge:  a week after the flag with no view, a templated follow-up note to copy or open in their own mail

export interface NoticedOfferView {
  trackedJobId: string
  title: string
  companyName: string
}
export interface NoticedSeenView {
  id: string
  companyName: string
  jobTitle: string
  seenOn: string
}
export interface NoticedNudgeView {
  id: string
  companyName: string
  jobTitle: string
  subject: string
  body: string
}
export interface NoticedView {
  offers: NoticedOfferView[]
  seen: NoticedSeenView[]
  nudges: NoticedNudgeView[]
}

const buttonClass = 'rounded-md border border-border bg-background px-2.5 py-1 text-xs font-medium text-foreground hover:bg-muted'

export const hasNoticed = (n: NoticedView | null | undefined) => !!n && (n.offers.length > 0 || n.seen.length > 0 || n.nudges.length > 0)

export function GetNoticedLines({ noticed, placement = 'home' }: { noticed: NoticedView; placement?: 'home' | 'apply_check' }) {
  const [done, setDone] = useState<Record<string, NoticedResult>>({})
  const [busy, setBusy] = useState<string | null>(null)
  const [, start] = useTransition()

  function run(key: string, fn: () => Promise<NoticedResult>) {
    setBusy(key)
    start(async () => {
      try {
        const r = await fn()
        setDone((d) => ({ ...d, [key]: r }))
      } catch {
        setDone((d) => ({ ...d, [key]: { ok: false, error: 'We couldn’t save that. Check your connection and try again.' } }))
      } finally {
        setBusy(null)
      }
    })
  }

  const result = (key: string) => {
    const r = done[key]
    if (!r) return null
    return r.ok ? (
      <p role="status" className="text-xs text-muted-foreground">{r.message}</p>
    ) : (
      <p role="alert" className="text-xs text-destructive">{r.error}</p>
    )
  }

  return (
    <div className={cn('space-y-3', busy && 'cursor-wait')} aria-busy={!!busy}>
      {noticed.offers.map((o) => {
        const key = `offer:${o.trackedJobId}`
        const answered = done[key]?.ok
        return (
          <div key={key} className="space-y-1.5">
            {!answered && (
              <>
                <p className="text-sm text-foreground">
                  Applications can get lost in an employer&apos;s system. Want us to tell {o.companyName} you applied to <span className="font-medium">{o.title}</span>?
                </p>
                <div className="flex flex-wrap gap-1">
                  <button type="button" disabled={!!busy} aria-busy={busy === key} className={cn(buttonClass, busy && 'cursor-wait')} onClick={() => run(key, () => shareWithEmployerAction(o.trackedJobId, placement))}>
                    {busy === key ? 'Letting them know…' : `Let ${o.companyName} know, and share my Dossier with them`}
                  </button>
                  <button type="button" disabled={!!busy} className={cn(buttonClass, busy && 'cursor-wait')} onClick={() => run(key, () => declineFlagOfferAction(o.trackedJobId, placement))}>
                    No thanks
                  </button>
                </div>
                <p className="text-xs text-muted-foreground">Only {o.companyName} sees it. You can stop sharing any time.</p>
              </>
            )}
            {result(key)}
          </div>
        )
      })}

      {noticed.seen.map((s) => (
        <div key={`seen:${s.id}`} className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-foreground">
            Your Dossier was viewed by <span className="font-medium">{s.companyName}</span> <span className="text-xs text-muted-foreground">· {s.jobTitle} · {s.seenOn}</span>
          </p>
          <StopSharing id={s.id} busy={busy} run={run} done={done} />
        </div>
      ))}

      {noticed.nudges.map((n) => {
        const text = `${n.subject}\n\n${n.body}`
        return (
          <div key={`nudge:${n.id}`} className="space-y-1.5">
            <p className="text-sm text-foreground">
              No word from <span className="font-medium">{n.companyName}</span> on {n.jobTitle} yet. A short follow-up to someone you know there helps:
            </p>
            <details onToggle={(e) => (e.currentTarget as HTMLDetailsElement).open && posthog.capture('follow_up_note_opened', { flagId: n.id, placement })}>
              <summary className="cursor-pointer text-xs font-medium text-primary">See the note we wrote</summary>
              <pre className="mt-1 whitespace-pre-wrap rounded-md bg-background px-3 py-2 font-sans text-xs text-foreground">{n.body}</pre>
            </details>
            <div className="flex flex-wrap items-center gap-2">
              <CopyButton text={text} label={`Copy the follow-up note for ${n.companyName}`} onCopy={() => posthog.capture('follow_up_note_copied', { flagId: n.id, placement })} />
              <a href={followUpMailto(n)} onClick={() => posthog.capture('follow_up_mailto_opened', { flagId: n.id, placement })} className="text-xs font-medium text-primary underline underline-offset-4">
                Open it in my email
              </a>
              <StopSharing id={n.id} busy={busy} run={run} done={done} />
            </div>
          </div>
        )
      })}
    </div>
  )
}

/** Stopping is a removal, so it asks once more (design-principles.md: destructive actions confirm, never the default focus). */
function StopSharing({ id, busy, run, done }: { id: string; busy: string | null; run: (key: string, fn: () => Promise<NoticedResult>) => void; done: Record<string, NoticedResult> }) {
  const key = `stop:${id}`
  const [asking, setAsking] = useState(false)
  const r = done[key]
  if (r) return r.ok ? <span role="status" className="text-xs text-muted-foreground">{r.message}</span> : <span role="alert" className="text-xs text-destructive">{r.error}</span>
  if (asking)
    return (
      <span className="flex flex-wrap items-center gap-1 text-xs">
        <span>Stop sharing your Dossier with them?</span>
        <button type="button" disabled={!!busy} onClick={() => run(key, () => stopSharingAction(id))} className={cn(buttonClass, busy && 'cursor-wait')}>
          {busy === key ? 'Stopping…' : 'Yes, stop sharing'}
        </button>
        <button type="button" autoFocus disabled={!!busy} onClick={() => setAsking(false)} className={buttonClass}>
          Keep sharing
        </button>
      </span>
    )
  return (
    <button type="button" disabled={!!busy} onClick={() => setAsking(true)} className="text-xs text-muted-foreground underline underline-offset-4">
      Stop sharing
    </button>
  )
}
