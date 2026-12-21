'use client'

// The employer relocation network's controls (src/lib/workforce/relocation-network.ts): a job's tag, the pledge, the pledge invitation,
// the monthly mover-interest report and the employer's "invite another employer" note.

import { useActionState, useState } from 'react'
import { posthog } from '@/lib/posthog/client'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Button } from '@/components/ui/button'
import { SubmitButton } from '@/components/ui/submit-button'
import { cn } from '@/lib/utils'
import {
  recordPledgeAction, sendMoverReportAction, sendPledgeInviteAction, setJobRelocationTagAction, setOwnJobRelocationTagAction, setOwnPledgeAction, type RelocResult,
} from '@/app/i/[slug]/(portal)/relocation-actions'
import { MOVE_WINDOW_DEFAULT, mailtoOf, pledgeStep, pledgeText, type Draft, type SettableTag } from '@/lib/workforce/relocation-network'

function Msg({ r }: { r: RelocResult }) {
  if (!r?.error && !r?.message) return null
  return (
    <p role={r.error ? 'alert' : 'status'} className={cn('text-xs', r.error ? 'text-destructive' : 'text-muted-foreground')}>
      {r.error ?? r.message}
    </p>
  )
}

const TAG_CHOICES: { value: SettableTag | 'none'; label: string }[] = [
  { value: 'none', label: 'No tag' },
  { value: 'open_to_relocators', label: 'Open to relocators' },
  { value: 'remote_then_move', label: 'Remote, then move' },
]

/** Three adjacent choices for a job: no tag, open to relocators, or remote then move (with the months to move in). */
export function JobRelocationTagControl({ slug, postingId, title, current, months, by }: { slug: string; postingId: string; title: string; current: SettableTag | null; months: number | null; by: 'staff' | 'employer' }) {
  const [state, action] = useActionState<RelocResult, FormData>((by === 'staff' ? setJobRelocationTagAction : setOwnJobRelocationTagAction).bind(null, slug), undefined)
  const [pick, setPick] = useState<SettableTag | 'none'>(current ?? 'none')
  return (
    <form action={action} className="space-y-1.5" aria-label={`Relocation tag for ${title}`}>
      <input type="hidden" name="postingId" value={postingId} />
      <input type="hidden" name="tag" value={pick} />
      <div role="radiogroup" aria-label="Relocation tag" className="inline-flex flex-wrap gap-1">
        {TAG_CHOICES.map((c) => (
          <button
            key={c.value}
            type="button"
            role="radio"
            aria-checked={pick === c.value}
            onClick={() => setPick(c.value)}
            className={cn('h-7 rounded-md border px-2 text-xs', pick === c.value ? 'border-foreground bg-muted font-medium' : 'border-input text-muted-foreground')}
          >
            {c.label}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {pick === 'remote_then_move' && (
          <label className="flex items-center gap-1 text-xs">
            Move within
            <Input name="months" type="number" min={1} max={24} defaultValue={months ?? MOVE_WINDOW_DEFAULT} className="h-7 w-14 text-xs" aria-label="Months to move in" />
            months
          </label>
        )}
        {pick !== (current ?? 'none') || pick === 'remote_then_move' ? (
          <SubmitButton size="sm" variant="outline" pendingLabel="Saving…">
            Save tag
          </SubmitButton>
        ) : null}
        <Msg r={state} />
      </div>
    </form>
  )
}

/** The pledge, given by the employer itself or recorded by staff for it. */
export function PledgeToggle({ slug, by, companyId, companyName, pledged, areaLabel }: { slug: string; by: 'staff' | 'employer'; companyId?: string; companyName: string; pledged: boolean; areaLabel: string }) {
  const [state, action] = useActionState<RelocResult, FormData>((by === 'staff' ? recordPledgeAction : setOwnPledgeAction).bind(null, slug), undefined)
  const [confirming, setConfirming] = useState(false)
  if (pledged && !confirming) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" size="sm" variant="ghost" onClick={() => setConfirming(true)}>
          Take back the pledge
        </Button>
        <Msg r={state} />
      </div>
    )
  }
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      {companyId && <input type="hidden" name="companyId" value={companyId} />}
      <input type="hidden" name="on" value={pledged ? '0' : '1'} />
      {pledged ? (
        <>
          <span className="text-xs">Take the badge off {companyName}’s jobs?</span>
          <SubmitButton size="sm" variant="outline" pendingLabel="Saving…">
            Yes, take it back
          </SubmitButton>
          <Button type="button" size="sm" variant="ghost" autoFocus onClick={() => setConfirming(false)}>
            Keep it
          </Button>
        </>
      ) : (
        <SubmitButton size="sm" variant={by === 'staff' ? 'outline' : 'default'} pendingLabel="Saving…">
          {by === 'staff' ? `Record for ${companyName}` : `Add: “${pledgeText(areaLabel)}”`}
        </SubmitButton>
      )}
      <Msg r={state} />
    </form>
  )
}

/** The employer's setup step (the program builder's mini setup imports this and pledgeStep). */
export function PledgeStepBody({ slug, companyName, pledged, areaLabel }: { slug: string; companyName: string; pledged: boolean; areaLabel: string }) {
  return (
    <div className="space-y-2">
      <p className="font-medium">{pledgeStep.title}</p>
      <p className="text-sm text-muted-foreground">{pledgeStep.why(areaLabel)}</p>
      <p className="text-sm text-muted-foreground">{pledged ? pledgeStep.payoff(areaLabel) : pledgeStep.how}</p>
      <PledgeToggle slug={slug} by="employer" companyName={companyName} pledged={pledged} areaLabel={areaLabel} />
    </div>
  )
}

/** A drafted email staff review and send through the organization's email (an invitation to pledge, or the monthly report). */
export function OrgDraftForm({ slug, kind, companyId, companyName, to, draft, sentNote }: { slug: string; kind: 'invite' | 'report'; companyId: string; companyName: string; to: string | null; draft: Draft; sentNote?: string | null }) {
  const [state, action] = useActionState<RelocResult, FormData>((kind === 'invite' ? sendPledgeInviteAction : sendMoverReportAction).bind(null, slug), undefined)
  const id = `${kind}-${companyId}`
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="companyId" value={companyId} />
      <div className="space-y-1">
        <Label htmlFor={`${id}-subject`}>Subject</Label>
        <Input id={`${id}-subject`} name="subject" defaultValue={draft.subject} maxLength={200} />
      </div>
      <div className="space-y-1">
        <Label htmlFor={`${id}-body`}>Message</Label>
        <textarea id={`${id}-body`} name="body" defaultValue={draft.body} rows={kind === 'invite' ? 11 : 13} className="w-full rounded-md border border-input bg-background p-2 text-sm" />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        {to ? (
          <SubmitButton size="sm" pendingLabel="Sending…">
            {kind === 'invite' ? `Send invitation to ${to}` : `Send report to ${to}`}
          </SubmitButton>
        ) : (
          <p className="text-xs text-muted-foreground">Add a contact email for {companyName} on its company row to send this.</p>
        )}
        {sentNote && <span className="text-xs text-muted-foreground">{sentNote}</span>}
        <Msg r={state} />
      </div>
    </form>
  )
}

/** "Invite another employer to pledge": a note the employer sends itself, credited to the organization. Never sent by us. */
export function PledgeReferral({ draft, orgId, companyId }: { draft: Draft; orgId: string; companyId: string }) {
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`${draft.subject}\n\n${draft.body}`)
      setCopied(true)
      posthog.capture('employer_pledge_referred', { orgId, companyId, channel: 'copy' })
    } catch {
      setCopied(false)
    }
  }
  return (
    <div className="space-y-2">
      <p className="text-sm font-medium">Invite another employer to pledge</p>
      <pre className="whitespace-pre-wrap rounded-md border border-border bg-muted/40 p-3 text-xs">{draft.body}</pre>
      <div className="flex flex-wrap items-center gap-2">
        <a
          href={mailtoOf('', draft)}
          onClick={() => posthog.capture('employer_pledge_referred', { orgId, companyId, channel: 'email' })}
          className="inline-flex h-8 items-center rounded-md border border-input px-3 text-sm font-medium"
        >
          Open in my email
        </a>
        <Button type="button" size="sm" variant="ghost" onClick={copy}>
          {copied ? 'Copied' : 'Copy the note'}
        </Button>
        <span role="status" className="sr-only">
          {copied ? 'Copied the note' : ''}
        </span>
      </div>
    </div>
  )
}
