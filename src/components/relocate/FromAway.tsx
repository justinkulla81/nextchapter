'use client'

import { useState, useTransition } from 'react'
import Link from 'next/link'
import { posthog } from '@/lib/posthog/client'
import { cn } from '@/lib/utils'
import { setMoveBy } from '@/app/dashboard/market/actions'
import { fromAwayDrafts, moveMonthOptions, noteMailto, type FromAwayHelp, type LocalHelp } from '@/lib/relocate/from-away'

// Applying from out of town, for one city: shared by a relocation planner row and a job page for a job in a city the
// member does not live in. We draft; the member copies and sends. Approved mockup: /dev-preview/jobs/find/job-from-away.

type Source = 'planner' | 'job_page'

function Copy({ text, label, draft, track }: { text: string; label: string; draft: string; track: (draft: string) => void }) {
  const [done, setDone] = useState<'ok' | 'fail' | null>(null)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      setDone('ok')
      track(draft)
    } catch {
      setDone('fail')
    }
  }
  return (
    <div className="space-y-2 rounded-xl bg-muted/60 p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-sm whitespace-pre-line text-ink">{text}</p>
      <button type="button" onClick={copy} className="text-sm font-medium text-brand underline underline-offset-4">
        {done === 'ok' ? '✓ Copied' : 'Copy'}
      </button>
      {done === 'fail' && <p className="text-xs text-destructive" role="alert">Your browser did not let us copy. Select the text and copy it yourself.</p>}
    </div>
  )
}

function MoveDate({ value, onChange, source }: { value: string | null; onChange: (v: string | null) => void; source: Source }) {
  const [pending, start] = useTransition()
  const [state, setState] = useState<'saved' | string | null>(null)
  const options = moveMonthOptions()
  // A saved month already past still shows, so the member sees what the drafts say.
  const all = value && !options.some((o) => o.value === value) ? [{ value, label: value }, ...options] : options
  const change = (next: string | null) => {
    const before = value
    onChange(next)
    start(async () => {
      setState(null)
      const r = await setMoveBy(next, source)
      if (r.error) {
        onChange(before)
        setState(r.error)
      } else setState('saved')
    })
  }
  return (
    <div className={cn('flex flex-wrap items-center gap-2 text-sm text-ink', pending && 'cursor-wait')}>
      <label htmlFor={`move-by-${source}`} className="font-semibold">When do you plan to move?</label>
      <select
        id={`move-by-${source}`}
        value={value ?? ''}
        disabled={pending}
        onChange={(e) => change(e.target.value || null)}
        className="h-9 rounded-lg border border-border bg-white px-3 text-sm text-ink disabled:cursor-wait"
      >
        <option value="">Not sure yet</option>
        {all.map((o) => (
          <option key={o.value} value={o.value}>{`By ${o.label}`}</option>
        ))}
      </select>
      {pending && <span className="text-muted-foreground">Saving…</span>}
      {!pending && state === 'saved' && <span className="text-success" role="status">Saved. The drafts below use it.</span>}
      {!pending && state && state !== 'saved' && <span className="text-destructive" role="alert">{state}</span>}
    </div>
  )
}

export function FromAway({ help, localHelp, source, onMoveByChange }: { help: FromAwayHelp; localHelp: LocalHelp[] | null; source: Source; onMoveByChange?: (v: string | null) => void }) {
  const [moveBy, setMove] = useState(help.moveBy)
  const job = help.job
  const d = fromAwayDrafts(help.city, help.st, moveBy, job)
  const track = (draft: string) => posthog.capture('relocation_draft_copied', { draft, source, jobId: job?.id ?? null, city: `${help.city}, ${help.st}`, hasMoveBy: !!moveBy })
  const setBoth = (v: string | null) => {
    setMove(v)
    onMoveByChange?.(v)
  }
  const contact = help.contact
  return (
    <div className="space-y-4">
      <MoveDate value={moveBy} onChange={setBoth} source={source} />
      <ol className="space-y-4">
        <li className="space-y-2">
          <p className="text-base text-ink">
            <span className="font-semibold">1. Your address.</span> Many applicant systems screen out addresses far from the job. Put the city you are moving to and when, in place of your street address. Never give an address you do not live at.
          </p>
          <Copy label="Top of your résumé, in place of your address" text={d.address} draft="address" track={track} />
        </li>
        <li className="space-y-2">
          <p className="text-base text-ink"><span className="font-semibold">2. The location questions.</span> Answer them honestly. A clear yes with a date gets past the screen.</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <Copy label="Do you live within 50 miles?" text={d.within50} draft="within_50" track={track} />
            <Copy label="Are you willing to relocate?" text={d.relocate} draft="relocate" track={track} />
          </div>
        </li>
        <li className="space-y-2">
          <p className="text-base text-ink">
            <span className="font-semibold">3. Tell a person.</span>{' '}
            {contact
              ? `${contact.name}${contact.title ? `, ${contact.title},` : ''} is in your contacts${job?.company ? ` at ${job.company}` : ''}. Send them this after you apply.`
              : source === 'job_page'
                ? 'Send this to the recruiter or hiring manager after you apply. Who to contact, under More about this job, finds them.'
                : `Send this to the recruiter or hiring manager after you apply to a job in ${help.city}.`}
          </p>
          <Copy label={contact ? `Note to ${contact.name}` : 'Note to the recruiter'} text={d.note} draft="note" track={track} />
          {contact?.email && (
            <a
              href={noteMailto(contact.email, job, d.note)}
              onClick={() => posthog.capture('relocation_note_email_opened', { source, jobId: job?.id ?? null })}
              className="inline-flex h-10 items-center rounded-full border border-border px-5 text-sm font-medium text-ink hover:bg-muted"
            >
              Open an email to {contact.name.split(' ')[0]}
            </a>
          )}
        </li>
        {localHelp === null ? (
          <li className="text-sm text-muted-foreground" role="status">Looking up local help in {help.city}…</li>
        ) : (
          localHelp.length > 0 && (
            <li className="space-y-1">
              <p className="text-base text-ink"><span className="font-semibold">4. Local help.</span> Free, and open to people moving in.</p>
              <ul className="space-y-1 text-sm text-ink">
                {localHelp.map((h) => (
                  <li key={h.href}>
                    <Link
                      href={h.href}
                      onClick={() => posthog.capture('relocation_local_help_opened', { source, name: h.name, city: `${help.city}, ${help.st}`, jobId: job?.id ?? null })}
                      className="font-medium text-brand underline underline-offset-4"
                    >
                      {h.name}
                    </Link>
                    : {h.what}.
                  </li>
                ))}
              </ul>
            </li>
          )
        )}
      </ol>
      <p className="text-sm text-muted-foreground">Ask about relocation help once you have an offer, not before.</p>
    </div>
  )
}
