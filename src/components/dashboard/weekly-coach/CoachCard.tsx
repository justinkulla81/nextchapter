'use client'

import Link from 'next/link'
import { useEffect, useState, useTransition } from 'react'
import { Check } from 'lucide-react'
import { posthog } from '@/lib/posthog/client'
import { cn } from '@/lib/utils'
import { gmailComposeHref } from '@/lib/email/gmail-compose-href'
import { markCoachDone } from '@/app/dashboard/coach-actions'
import type { CoachFlow, CoachView } from '@/lib/weekly-coach/coach'

const MAX_DOTS = 40
export const coachPrimary = 'inline-flex min-h-12 items-center rounded-full bg-action px-7 py-2.5 text-base font-semibold text-action-foreground hover:brightness-95'
export const coachLink = 'text-sm font-medium text-brand underline underline-offset-4'

/** Each application or message is one dot; the ones that led somewhere are filled. The words under it say the same thing. */
export function FlowRow({ f }: { f: CoachFlow }) {
  return (
    <div className="space-y-2">
      <p className="text-base text-ink"><span className="font-display text-3xl font-bold tabular-nums">{f.sent}</span> {f.label}</p>
      {f.sent <= MAX_DOTS && (
        <div className="flex min-h-4 flex-wrap gap-1.5" aria-hidden>
          {Array.from({ length: f.sent }, (_, i) => <span key={i} className={cn('size-4 rounded-full border-2 border-brand', i < f.got ? 'bg-brand' : 'bg-white')} />)}
        </div>
      )}
      {f.gotLabel && f.sent > 0 && <p className="text-sm text-ink">led to <span className="font-semibold">{f.got} {f.gotLabel}</span></p>}
    </div>
  )
}

/** Home's one note when the weekly coach is it: what the last 4 weeks show, one thing to do next, and the note or the jobs to do it with. */
export function CoachCard({ view }: { view: CoachView }) {
  const today = new Date().toISOString().slice(0, 10)
  const [open, setOpen] = useState(false)
  const [done, setDone] = useState(false)
  const [hidden, setHidden] = useState(false)
  const [message, setMessage] = useState('')
  const [copied, setCopied] = useState(false)
  const [pending, start] = useTransition()
  const panel = view.panel
  const props = { kind: view.kind }

  const finish = (via: 'sent' | 'pick' | 'link') =>
    start(async () => {
      const r = await markCoachDone({ kind: view.kind, via, note: via === 'sent' ? panel?.note : undefined, contactId: panel?.noteTo?.id }).catch(() => ({ ok: false }))
      if (r.ok) setDone(true)
      else setMessage('That didn’t save. Check your connection and try again.')
    })
  const copy = async () => {
    posthog.capture('weekly_coach_note_copied', props)
    try {
      await navigator.clipboard.writeText(panel?.note ?? '')
      setMessage('Copied. Paste it into your own email or LinkedIn.')
    } catch {
      setMessage('We couldn’t copy it. Select the text above and copy it.')
    }
    setCopied(true)
  }

  // "Not now" holds until tomorrow, like every note on Home.
  useEffect(() => {
    const t = setTimeout(() => {
      try {
        if (window.localStorage.getItem('nc-note-dismissed:weekly_coach') === today) setHidden(true)
      } catch {}
    }, 0)
    return () => clearTimeout(t)
  }, [today])

  if (hidden) return null
  return (
    <section aria-labelledby="coach" className={cn('space-y-6 rounded-2xl border border-paper-edge bg-paper p-5 sm:p-7', pending && 'cursor-wait')}>
      <div className="space-y-3">
        <p className="text-sm font-semibold text-muted-foreground">Your last 4 weeks</p>
        <h2 id="coach" className="font-display text-2xl leading-tight font-semibold tracking-tight text-ink text-balance sm:text-3xl">{view.headline}</h2>
        <p className="max-w-2xl text-base text-ink">{view.why}</p>
        {view.win && <p className="max-w-2xl text-base text-ink">{view.win}</p>}
      </div>
      {view.kind !== 'new' && <div className="grid gap-6 rounded-xl bg-tint-sky p-5 sm:grid-cols-2">{view.flows.map((f) => <FlowRow key={f.label} f={f} />)}</div>}
      {done ? (
        <p role="status" className="flex gap-3 rounded-xl bg-tint-mint p-4 text-base text-ink">
          <Check className="mt-0.5 size-5 shrink-0 text-tint-mint-ink" aria-hidden />
          <span><span className="font-semibold">Done.</span> {view.done}</span>
        </p>
      ) : (
        <div className="space-y-4">
          <p className="text-base text-ink"><span className="font-semibold">Do this next:</span> {view.next}</p>
          {open && panel && (
            <div className="space-y-4 rounded-xl border border-border bg-white p-5">
              <h3 className="font-display text-xl font-semibold text-ink">{panel.title}</h3>
              {panel.before && <p className="text-base text-muted-foreground">Instead of: “{panel.before}”</p>}
              {panel.note && <p className="text-base whitespace-pre-line text-ink">{panel.note}</p>}
              {panel.tip && <p className="text-sm text-ink"><span className="font-semibold">Why this works:</span> {panel.tip}</p>}
              {panel.picks && (
                <ul className="divide-y divide-border">
                  {panel.picks.map((p) => (
                    <li key={p.name} className="py-3">
                      <Link
                        href={p.href}
                        onClick={() => { posthog.capture('weekly_coach_pick_opened', { ...props, pick: p.name, href: p.href }); finish('pick') }}
                        className="text-base font-semibold text-brand underline underline-offset-4"
                      >
                        {p.name}
                      </Link>
                      <p className="text-sm text-muted-foreground">{p.fact}</p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
          {message && <p role="status" className="text-sm text-ink">{message}</p>}
          <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
            {!panel && view.href && (
              <Link href={view.href} className={coachPrimary} onClick={() => { posthog.capture('weekly_coach_opened', props); finish('link') }}>{view.button}</Link>
            )}
            {panel && !open && (
              <button type="button" className={coachPrimary} onClick={() => { posthog.capture('weekly_coach_opened', props); setOpen(true) }}>{view.button}</button>
            )}
            {open && panel?.note && !copied && <button type="button" className={coachPrimary} onClick={copy}>Copy the note</button>}
            {open && panel?.note && copied && <button type="button" disabled={pending} className={coachPrimary} onClick={() => finish('sent')}>{pending ? 'Saving…' : 'I sent it'}</button>}
            {open && panel?.note && panel.noteTo?.email && (
              <a
                href={gmailComposeHref(panel.noteTo.email, 'A quick question', panel.note)}
                target="_blank" rel="noopener noreferrer" className={coachLink}
                onClick={() => { posthog.capture('weekly_coach_note_opened_in_gmail', props); setCopied(true) }}
              >
                Open it in Gmail
              </a>
            )}
            <button type="button" className={coachLink} onClick={() => { posthog.capture('weekly_coach_dismissed', props); try { window.localStorage.setItem('nc-note-dismissed:weekly_coach', today) } catch {} setHidden(true) }}>Not now</button>
            <details>
              <summary className={cn(coachLink, 'cursor-pointer list-none [&::-webkit-details-marker]:hidden')}>Why am I seeing this?</summary>
              <p className="mt-2 max-w-md text-sm text-ink">{view.whyDetail}</p>
            </details>
          </div>
        </div>
      )}
    </section>
  )
}
