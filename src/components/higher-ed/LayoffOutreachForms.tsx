'use client'

import { useActionState, useRef, useState, useTransition } from 'react'
import posthog from 'posthog-js'
import { SubmitButton } from '@/components/ui/submit-button'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { cn } from '@/lib/utils'
import { DraftBox } from './RelocatorForms'
import { addLayoffContact, draftRapidResponseOffer, markLayoffAccepted, markOutreachFollowedUp, type OutreachResult } from '@/app/i/[slug]/(portal)/layoff-outreach-actions'

const sel = 'h-9 w-full rounded-md border border-border bg-background px-2 text-sm'

function Note({ state }: { state: { error?: string; message?: string } | undefined | null }) {
  if (state?.error) return <p role="alert" className="text-sm text-destructive">{state.error}</p>
  if (state?.message) return <p role="status" className="text-sm text-muted-foreground">{state.message}</p>
  return null
}

/** One layoff, collapsed to a line until opened. Opening it is when the company's contacts are seen (warn_contact_viewed). */
export function NoticeOutreachDetails({ noticeId, institutionId, contacts, open, summary, children }: { noticeId: string; institutionId: string; contacts: number; open: boolean; summary: React.ReactNode; children: React.ReactNode }) {
  const seen = useRef(false)
  return (
    <details
      open={open}
      onToggle={(e) => {
        if ((e.currentTarget as HTMLDetailsElement).open && !seen.current) {
          seen.current = true
          posthog.capture('warn_contact_viewed', { warnNoticeId: noticeId, institutionId, contacts })
        }
      }}
    >
      <summary className="cursor-pointer list-none">{summary}</summary>
      <div className="space-y-4 pt-3">{children}</div>
    </details>
  )
}

export function AddLayoffContactForm({ slug, noticeId }: { slug: string; noticeId: string }) {
  const [state, action] = useActionState<OutreachResult, FormData>(addLayoffContact.bind(null, slug, noticeId), undefined)
  const id = (k: string) => `lc-${noticeId}-${k}`
  return (
    <form action={action} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1"><Label htmlFor={id('name')}>Name</Label><Input id={id('name')} name="name" required maxLength={120} /></div>
        <div className="space-y-1"><Label htmlFor={id('title')}>Title (optional)</Label><Input id={id('title')} name="title" maxLength={120} placeholder="HR director" /></div>
        <div className="space-y-1"><Label htmlFor={id('email')}>Email</Label><Input id={id('email')} name="email" type="email" maxLength={200} /></div>
        <div className="space-y-1"><Label htmlFor={id('phone')}>Phone</Label><Input id={id('phone')} name="phone" maxLength={40} /></div>
        <div className="space-y-1 sm:col-span-2"><Label htmlFor={id('note')}>Note (optional)</Label><Input id={id('note')} name="note" maxLength={500} placeholder="Met at the chamber lunch" /></div>
      </div>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" name="shareWithNc" className="mt-1" />
        <span>Also let NextChapter have this contact <span className="text-muted-foreground">(off: it stays with your organization only)</span></span>
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton variant="outline" pendingLabel="Adding…">Add the contact</SubmitButton>
        <Note state={state} />
      </div>
    </form>
  )
}

/** "Reach out to the employer": choose who it goes to, get the combined offer to send from your own mail, and a follow-up reminder. */
export function OfferRapidResponseForm({ slug, noticeId, contacts }: { slug: string; noticeId: string; contacts: { key: string; label: string }[] }) {
  const [state, action] = useActionState<OutreachResult, FormData>(draftRapidResponseOffer.bind(null, slug, noticeId), undefined)
  return (
    <form action={action} className="space-y-3">
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-64 flex-1 space-y-1">
          <Label htmlFor={`of-${noticeId}`}>Send it to</Label>
          <select id={`of-${noticeId}`} name="contact" className={sel} defaultValue={contacts[0]?.key ?? ''}>
            {contacts.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
            <option value="">Someone else (I will add the address)</option>
          </select>
        </div>
        <SubmitButton pendingLabel="Writing…">Reach out to the employer</SubmitButton>
      </div>
      <Note state={state} />
      {state?.draft && <DraftBox draft={state.draft} what="offer to the employer" />}
    </form>
  )
}

export function FollowUpDoneButton({ slug, outreachId }: { slug: string; outreachId: string }) {
  const [pending, start] = useTransition()
  const [msg, setMsg] = useState<{ error?: string; message?: string } | null>(null)
  if (msg?.message) return <span className="text-xs text-muted-foreground">{msg.message}</span>
  return (
    <span className={cn('inline-flex items-center gap-2', pending && 'cursor-wait')}>
      <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => start(async () => setMsg(await markOutreachFollowedUp(slug, outreachId)))}>
        {pending ? 'Saving…' : 'Followed up'}
      </Button>
      {msg?.error && <span role="alert" className="text-xs text-destructive">{msg.error}</span>}
    </span>
  )
}

/** "They said yes": the offer moves from contacted to accepted, and the follow-up reminder is cleared. */
export function AcceptedButton({ slug, noticeId, employer, institutionId }: { slug: string; noticeId: string; employer: string; institutionId: string }) {
  const [pending, start] = useTransition()
  const [msg, setMsg] = useState<{ error?: string; message?: string } | null>(null)
  if (msg?.message) return <p role="status" className="text-sm text-muted-foreground">{msg.message}</p>
  return (
    <span className={cn('inline-flex flex-wrap items-center gap-2', pending && 'cursor-wait')}>
      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await markLayoffAccepted(slug, noticeId)
            if (!r.error) posthog.capture('layoff_outreach_accept_clicked', { institutionId, noticeId })
            setMsg(r)
          })
        }
      >
        {pending ? 'Saving…' : `${employer.length > 30 ? 'The employer' : employer} said yes`}
      </Button>
      {msg?.error && <span role="alert" className="text-xs text-destructive">{msg.error}</span>}
    </span>
  )
}
