'use client'

import { useActionState, useState, useTransition } from 'react'
import posthog from 'posthog-js'
import { SubmitButton } from '@/components/ui/submit-button'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { CopyButton } from '@/components/ui/copy-button'
import { cn } from '@/lib/utils'
import { RELOCATOR_STATUSES, gmailComposeHref, mailtoHref, type Draft, type FlagSource } from '@/lib/workforce/relocators-core'
import { answerRelocatorHandoff, flagRelocator, handToPartner, matchRelocator, nudgeCompany, prepareRelocatorInvite, setRelocatorStatus, type RelocatorResult } from '@/app/i/[slug]/(portal)/relocator-actions'

const sel = 'h-9 w-full rounded-md border border-border bg-background px-2 text-sm'
const area = 'w-full rounded-md border border-border bg-background p-2 text-sm'

function Note({ state }: { state: { error?: string; message?: string } | undefined | null }) {
  if (state?.error) return <p role="alert" className="text-sm text-destructive">{state.error}</p>
  if (state?.message) return <p role="status" className="text-sm text-muted-foreground">{state.message}</p>
  return null
}

/** A message ready to send from the person's own email: who it goes to, the text, and three ways to send it. NextChapter sends nothing. */
export function DraftBox({ draft, what }: { draft: Draft; what: string }) {
  const track = (how: string) => posthog.capture('outreach_draft_opened', { what, how, hasRecipient: !!draft.to })
  return (
    <div className="space-y-2 rounded-md border border-border bg-muted/40 p-3 text-sm">
      <p className="text-xs text-muted-foreground">
        To: {draft.to ?? 'add their address'} · Subject: {draft.subject}
      </p>
      <pre className="whitespace-pre-wrap font-sans text-sm">{draft.body}</pre>
      <div className="flex flex-wrap items-center gap-3">
        <a href={mailtoHref(draft)} onClick={() => track('mailto')} className="rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground hover:opacity-90">
          Open in my email
        </a>
        <a href={gmailComposeHref(draft)} target="_blank" rel="noreferrer" onClick={() => track('gmail')} className="text-sm font-medium text-primary hover:underline">
          Open in Gmail
        </a>
        <CopyButton text={`Subject: ${draft.subject}\n\n${draft.body}`} label={`Copy the ${what}`} onCopy={() => track('copy')} />
      </div>
    </div>
  )
}

/** Flag someone moving to the region. Used by partners, member employers and the organization's own staff. */
export function FlagRelocatorForm({ slug, as, org }: { slug: string; as: FlagSource; org: string }) {
  const [state, action] = useActionState<RelocatorResult, FormData>(flagRelocator.bind(null, slug, as), undefined)
  const id = (k: string) => `rl-${as}-${k}`
  return (
    <form action={action} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1"><Label htmlFor={id('name')}>Their name</Label><Input id={id('name')} name="name" required maxLength={120} placeholder="Ana Ruiz" /></div>
        <div className="space-y-1"><Label htmlFor={id('email')}>Email</Label><Input id={id('email')} name="email" type="email" maxLength={200} placeholder="ana@example.com" /></div>
        <div className="space-y-1 sm:col-span-2"><Label htmlFor={id('url')}>Or a link to their NextChapter or LinkedIn profile</Label><Input id={id('url')} name="profileUrl" maxLength={300} placeholder="linkedin.com/in/…" /></div>
        <div className="space-y-1"><Label htmlFor={id('field')}>Their field</Label><Input id={id('field')} name="field" maxLength={120} placeholder="Finance manager" /></div>
        <div className="space-y-1"><Label htmlFor={id('from')}>Moving from</Label><Input id={id('from')} name="movingFrom" maxLength={120} placeholder="Dallas, TX" /></div>
        <div className="space-y-1"><Label htmlFor={id('when')}>When</Label><Input id={id('when')} name="timing" maxLength={80} placeholder="In about 3 months" /></div>
        <div className="space-y-1 sm:col-span-2"><Label htmlFor={id('note')}>A note (optional)</Label><textarea id={id('note')} name="note" rows={2} maxLength={1000} className={area} placeholder="Spouse starting at the hospital in March; wants a hybrid role." /></div>
      </div>
      <p className="text-xs text-muted-foreground">
        {as === 'STAFF' ? 'Kept as you typed it until they join.' : `${org} keeps what you type here as you typed it, and uses it only to help this person. Employers see their name only if they join and choose to share it.`}
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton pendingLabel="Sending…">{as === 'STAFF' ? 'Add to the list' : `Send to ${org}`}</SubmitButton>
        <Note state={state} />
      </div>
    </form>
  )
}

/** "Match to jobs": reads the region's open jobs and the member employers' jobs, keeps the best five. */
export function MatchButton({ slug, id, again }: { slug: string; id: string; again: boolean }) {
  const [pending, start] = useTransition()
  const [msg, setMsg] = useState<{ error?: string; message?: string } | null>(null)
  return (
    <div className={cn('space-y-1', pending && 'cursor-wait')}>
      <Button type="button" variant={again ? 'outline' : 'default'} disabled={pending} onClick={() => start(async () => setMsg(await matchRelocator(slug, id)))}>
        {pending ? 'Reading open jobs…' : again ? 'Match again' : 'Match to open jobs'}
      </Button>
      <Note state={msg} />
    </div>
  )
}

export function InviteButton({ slug, id }: { slug: string; id: string }) {
  const [pending, start] = useTransition()
  const [res, setRes] = useState<{ error?: string; message?: string; draft?: Draft } | null>(null)
  return (
    <div className={cn('space-y-2', pending && 'cursor-wait')}>
      {!res?.draft && (
        <Button type="button" variant="outline" disabled={pending} onClick={() => start(async () => setRes(await prepareRelocatorInvite(slug, id)))}>
          {pending ? 'Writing…' : 'Write their invitation'}
        </Button>
      )}
      <Note state={res} />
      {res?.draft && <DraftBox draft={res.draft} what="invitation" />}
    </div>
  )
}

export function NudgeCompanyForm({ slug, id, companies, jobs, defaultCompanyId }: { slug: string; id: string; companies: { id: string; name: string }[]; jobs: { id: string; label: string }[]; defaultCompanyId?: string }) {
  const [state, action] = useActionState<RelocatorResult, FormData>(nudgeCompany.bind(null, slug, id), undefined)
  if (!companies.length) return <p className="text-sm text-muted-foreground">Add a member company first (Talent Hub › Member companies) to introduce people to it.</p>
  return (
    <form action={action} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor={`nc-${id}`}>Employer</Label>
          <select id={`nc-${id}`} name="companyId" className={sel} defaultValue={defaultCompanyId ?? ''} required>
            <option value="" disabled>Choose an employer</option>
            {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>
        <div className="space-y-1">
          <Label htmlFor={`nj-${id}`}>The job (optional)</Label>
          <select id={`nj-${id}`} name="jobId" className={sel} defaultValue="">
            <option value="">No particular job</option>
            {jobs.map((j) => <option key={j.id} value={j.id}>{j.label}</option>)}
          </select>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton pendingLabel="Writing…">Write the intro</SubmitButton>
        <Note state={state} />
      </div>
      {state?.draft && <DraftBox draft={state.draft} what="intro" />}
    </form>
  )
}

export function HandToPartnerForm({ slug, id, partners }: { slug: string; id: string; partners: { id: string; name: string }[] }) {
  const [state, action] = useActionState<RelocatorResult, FormData>(handToPartner.bind(null, slug, id), undefined)
  if (!partners.length) return <p className="text-sm text-muted-foreground">Add a partner in the Partner Hub to hand people to them.</p>
  return (
    <form action={action} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor={`hp-${id}`}>Partner</Label>
          <select id={`hp-${id}`} name="partnerId" className={sel} defaultValue="" required>
            <option value="" disabled>Choose a partner</option>
            {partners.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </div>
        <div className="space-y-1"><Label htmlFor={`ha-${id}`}>What you are asking (optional)</Label><Input id={`ha-${id}`} name="ask" maxLength={600} placeholder="Can they join the January cohort?" /></div>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton variant="outline" pendingLabel="Handing over…">Hand to the partner</SubmitButton>
        <Note state={state} />
      </div>
      {state?.draft && <DraftBox draft={state.draft} what="handoff note" />}
    </form>
  )
}

export function RelocatorStatusForm({ slug, id, status }: { slug: string; id: string; status: string }) {
  const [state, action] = useActionState<RelocatorResult, FormData>(setRelocatorStatus.bind(null, slug, id), undefined)
  return (
    <form action={action} className="flex flex-wrap items-end gap-2">
      <div className="space-y-1">
        <Label htmlFor={`st-${id}`}>Status</Label>
        <select id={`st-${id}`} name="status" className={cn(sel, 'w-44')} defaultValue={status}>
          {RELOCATOR_STATUSES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
        </select>
      </div>
      <SubmitButton variant="outline" pendingLabel="Saving…">Save status</SubmitButton>
      <Note state={state} />
    </form>
  )
}

export function AnswerHandoffForm({ slug, id }: { slug: string; id: string }) {
  const [state, action] = useActionState<RelocatorResult, FormData>(answerRelocatorHandoff.bind(null, slug, id), undefined)
  return (
    <form action={action} className="space-y-2">
      <Label htmlFor={`ah-${id}`}>Your answer</Label>
      <textarea id={`ah-${id}`} name="note" rows={2} maxLength={600} className={area} placeholder="We can take them in the January cohort." />
      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton pendingLabel="Sending…">Send my answer</SubmitButton>
        <Note state={state} />
      </div>
    </form>
  )
}
