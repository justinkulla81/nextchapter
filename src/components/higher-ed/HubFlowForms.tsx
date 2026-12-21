'use client'

import { useActionState } from 'react'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { SubmitButton } from '@/components/ui/submit-button'
import { cn } from '@/lib/utils'
import { addGroupJob, setPublicJobsDefault, confirmJobOpen, archiveGroupJob, approveEmployerJob, declineEmployerJob, connectFeed, disconnectFeed, refreshFeed, featureJob, unfeatureJob, importGroupJobs, linkResponseFunding, saveFundingApplication, setResponseStep, type HubResult } from '@/app/i/[slug]/(portal)/hub-actions'
import { FUNDING_STATUSES } from '@/lib/workforce/hub-flow'
import { EMPLOYMENT_TYPES } from '@/lib/workforce/public-org-jobs'

const sel = 'h-9 w-full rounded-md border border-input bg-background px-2 text-sm'

function Msg({ r }: { r: HubResult }) {
  if (!r?.error && !r?.message) return null
  return (
    <p role={r.error ? 'alert' : 'status'} className={cn('text-xs', r.error ? 'text-destructive' : 'text-muted-foreground')}>
      {r.error ?? r.message}
    </p>
  )
}

// One step of a layoff response: mark it done, or take it back.
export function StepToggle({ slug, responseId, stepKey, done }: { slug: string; responseId: string; stepKey: string; done: boolean }) {
  const [state, action] = useActionState<HubResult, FormData>(setResponseStep.bind(null, slug), undefined)
  return (
    <form action={action} className="flex items-center gap-2">
      <input type="hidden" name="responseId" value={responseId} />
      <input type="hidden" name="key" value={stepKey} />
      <input type="hidden" name="done" value={done ? '0' : '1'} />
      <SubmitButton size="sm" variant={done ? 'ghost' : 'outline'} pendingLabel="Saving…">
        {done ? 'Undo' : 'Mark done'}
      </SubmitButton>
      <Msg r={state} />
    </form>
  )
}

// Which funding application pays for a response.
export function LinkFunding({ slug, responseId, current, options }: { slug: string; responseId: string; current: string | null; options: { id: string; name: string }[] }) {
  const [state, action] = useActionState<HubResult, FormData>(linkResponseFunding.bind(null, slug), undefined)
  return (
    <form action={action} className="flex flex-wrap items-end gap-2">
      <input type="hidden" name="responseId" value={responseId} />
      <div className="space-y-1">
        <Label htmlFor={`fund-${responseId}`} className="text-xs">
          Paid for by
        </Label>
        <select id={`fund-${responseId}`} name="fundingId" defaultValue={current ?? ''} className={cn(sel, 'w-64')}>
          <option value="">Not linked to funding</option>
          {options.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </select>
      </div>
      <SubmitButton size="sm" variant="outline" pendingLabel="Saving…">
        Save link
      </SubmitButton>
      <Msg r={state} />
    </form>
  )
}

type Initial = { id?: string; name?: string; funder?: string | null; status?: string; amountRequested?: number | null; amountAwarded?: number | null; matchRequired?: number | null; matchCommitted?: number | null; dueDate?: string; partners?: string; notes?: string | null }

// Add or edit a funding application. The five-or-more statuses are a dropdown; the rest are plain fields.
export function FundingForm({ slug, initial = {} }: { slug: string; initial?: Initial }) {
  const [state, action] = useActionState<HubResult, FormData>(saveFundingApplication.bind(null, slug), undefined)
  const k = initial.id ?? 'new'
  return (
    <form action={action} className="grid gap-3 sm:grid-cols-3">
      <input type="hidden" name="id" value={initial.id ?? ''} />
      <div className="space-y-1.5 sm:col-span-2">
        <Label htmlFor={`fa-name-${k}`}>Grant or funding</Label>
        <Input id={`fa-name-${k}`} name="name" required maxLength={160} defaultValue={initial.name ?? ''} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`fa-status-${k}`}>Status</Label>
        <select id={`fa-status-${k}`} name="status" defaultValue={initial.status ?? 'CONSIDERING'} className={sel}>
          {FUNDING_STATUSES.map((s) => (
            <option key={s.key} value={s.key}>
              {s.label}
            </option>
          ))}
        </select>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`fa-funder-${k}`}>Funder</Label>
        <Input id={`fa-funder-${k}`} name="funder" maxLength={160} defaultValue={initial.funder ?? ''} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`fa-due-${k}`}>Due date</Label>
        <Input id={`fa-due-${k}`} name="dueDate" type="date" defaultValue={initial.dueDate ?? ''} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`fa-partners-${k}`}>Partners (comma separated)</Label>
        <Input id={`fa-partners-${k}`} name="partners" defaultValue={initial.partners ?? ''} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`fa-req-${k}`}>Amount requested ($)</Label>
        <Input id={`fa-req-${k}`} name="amountRequested" inputMode="numeric" defaultValue={initial.amountRequested ?? ''} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`fa-awd-${k}`}>Amount awarded ($)</Label>
        <Input id={`fa-awd-${k}`} name="amountAwarded" inputMode="numeric" defaultValue={initial.amountAwarded ?? ''} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`fa-mreq-${k}`}>Match required ($)</Label>
        <Input id={`fa-mreq-${k}`} name="matchRequired" inputMode="numeric" defaultValue={initial.matchRequired ?? ''} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`fa-mcom-${k}`}>Match committed ($)</Label>
        <Input id={`fa-mcom-${k}`} name="matchCommitted" inputMode="numeric" defaultValue={initial.matchCommitted ?? ''} />
      </div>
      <div className="space-y-1.5 sm:col-span-2">
        <Label htmlFor={`fa-notes-${k}`}>Notes</Label>
        <Input id={`fa-notes-${k}`} name="notes" maxLength={2000} defaultValue={initial.notes ?? ''} />
      </div>
      <div className="flex items-end gap-3 sm:col-span-3">
        <SubmitButton pendingLabel="Saving…">{initial.id ? 'Save changes' : 'Add application'}</SubmitButton>
        <Msg r={state} />
      </div>
    </form>
  )
}

// Add one job: title, employer, where, pay, where people apply, what it is. "Show on the public board" starts at the organization's
// default; the public board's own rules (a state, a real description, no internships yet) are said next to it, not after a refusal.
export function GroupJobForm({ slug, orgName, publicDefault, defaultCity, defaultState }: { slug: string; orgName: string; publicDefault: boolean; defaultCity: string; defaultState: string }) {
  const [state, action] = useActionState<HubResult, FormData>(addGroupJob.bind(null, slug), undefined)
  return (
    <form action={action} className="grid gap-3 sm:grid-cols-3">
      <div className="space-y-1.5 sm:col-span-2">
        <Label htmlFor="gj-title">Job title</Label>
        <Input id="gj-title" name="title" required maxLength={160} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="gj-company">Employer</Label>
        <Input id="gj-company" name="companyName" required maxLength={160} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="gj-city">City</Label>
        <Input id="gj-city" name="city" maxLength={80} defaultValue={defaultCity} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="gj-state">State</Label>
        <Input id="gj-state" name="state" maxLength={20} defaultValue={defaultState} placeholder="KY" />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="gj-type">Type</Label>
        <select id="gj-type" name="employmentType" defaultValue="full_time" className={sel}>
          {EMPLOYMENT_TYPES.map((t) => (
            <option key={t.key} value={t.key}>
              {t.label}
            </option>
          ))}
        </select>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="gj-min">Pay from ($ a year or an hour)</Label>
        <Input id="gj-min" name="salaryMin" inputMode="decimal" placeholder="55000" />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="gj-max">Pay to</Label>
        <Input id="gj-max" name="salaryMax" inputMode="decimal" placeholder="70000" />
      </div>
      <label className="flex items-end gap-2 pb-2 text-sm">
        <input type="checkbox" name="remote" className="size-4" />
        Remote
      </label>
      <div className="space-y-1.5 sm:col-span-3">
        <Label htmlFor="gj-apply">Where people apply</Label>
        <Input id="gj-apply" name="apply" required maxLength={2000} placeholder="https://… or jobs@employer.com" />
      </div>
      <div className="space-y-1.5 sm:col-span-3">
        <Label htmlFor="gj-desc">What the job is</Label>
        <textarea id="gj-desc" name="description" rows={5} maxLength={20000} className="w-full rounded-md border border-input bg-background p-2 text-sm" placeholder="What the person does, who it suits, what it needs." />
      </div>
      <label className="flex items-start gap-2 text-sm sm:col-span-3">
        <input type="checkbox" name="public" defaultChecked={publicDefault} className="mt-0.5 size-4" />
        <span>
          Show on the public board
          <span className="block text-xs text-muted-foreground">
            Anyone looking for work in your area finds it, marked “Posted through {orgName}”, and your group still sees it. Needs a state and a description of 200 characters or more; internships stay with your group for now.
          </span>
        </span>
      </label>
      <div className="flex flex-wrap items-center gap-3 sm:col-span-3">
        <SubmitButton pendingLabel="Adding…">Add job</SubmitButton>
        <Msg r={state} />
      </div>
      {state?.existingId && (
        <div className="flex flex-wrap items-center gap-3 sm:col-span-3">
          <a href={`/jobs/${state.existingId}`} target="_blank" rel="noreferrer" className="text-sm text-[color:var(--accent-text,var(--primary))] hover:underline">
            See the job on the public board
          </a>
          <FeatureJobButton slug={slug} postingId={state.existingId} title="this job" featured={false} />
        </div>
      )}
    </form>
  )
}

// The organization's default for new jobs. Two choices, so two adjacent buttons; the current one is marked.
export function PublicDefaultToggle({ slug, on }: { slug: string; on: boolean }) {
  const [state, action] = useActionState<HubResult, FormData>(setPublicJobsDefault.bind(null, slug), undefined)
  return (
    <form action={action} className="flex flex-wrap items-center gap-2 text-sm">
      <span className="text-muted-foreground">New jobs go to</span>
      <div role="group" aria-label="Where new jobs go" className="inline-flex gap-1">
        <SubmitButton size="sm" variant={on ? 'default' : 'outline'} name="on" value="1" aria-pressed={on} pendingLabel="Saving…">
          The public board
        </SubmitButton>
        <SubmitButton size="sm" variant={on ? 'outline' : 'default'} name="on" value="0" aria-pressed={!on} pendingLabel="Saving…">
          Your group only
        </SubmitButton>
      </div>
      <Msg r={state} />
    </form>
  )
}

// "Still open": another 30 days on the public board.
export function ConfirmOpenButton({ slug, id }: { slug: string; id: string }) {
  const [state, action] = useActionState<HubResult, FormData>(confirmJobOpen.bind(null, slug), undefined)
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="id" value={id} />
      <SubmitButton size="sm" pendingLabel="Confirming…">
        Still open
      </SubmitButton>
      <Msg r={state} />
    </form>
  )
}

// Add many jobs from a pasted list.
export function ImportJobsForm({ slug }: { slug: string }) {
  const [state, action] = useActionState<HubResult, FormData>(importGroupJobs.bind(null, slug), undefined)
  return (
    <form action={action} className="space-y-3">
      <div className="space-y-1.5">
        <Label htmlFor="gj-rows">One job a line: title, company, location, link</Label>
        <textarea id="gj-rows" name="rows" rows={6} required className="w-full rounded-md border border-input bg-background p-2 font-mono text-xs" placeholder={'Controller | Acme Co | Louisville, KY | https://acme.example/jobs/1\nSenior Analyst | Beta Inc | Louisville, KY | https://beta.example/jobs/2'} />
        <p className="text-xs text-muted-foreground">Separate the parts with a pipe, a tab or a comma. Paste straight from a spreadsheet. Up to 100 jobs at a time.</p>
      </div>
      <div className="flex items-center gap-3">
        <SubmitButton pendingLabel="Adding…">Add these jobs</SubmitButton>
        <Msg r={state} />
      </div>
    </form>
  )
}

// Take a job down. Reversible only by adding it again, so it asks first.
export function ArchiveJobButton({ slug, id, title }: { slug: string; id: string; title: string }) {
  const [state, action] = useActionState<HubResult, FormData>(archiveGroupJob.bind(null, slug), undefined)
  return (
    <form
      action={action}
      onSubmit={(e) => {
        if (!window.confirm(`Take down “${title}”? People in your group will no longer see it.`)) e.preventDefault()
      }}
      className="flex items-center gap-2"
    >
      <input type="hidden" name="id" value={id} />
      <SubmitButton size="sm" variant="ghost" pendingLabel="Removing…">
        Take down
      </SubmitButton>
      <Msg r={state} />
    </form>
  )
}

// Feature a job (with an optional one-line reason the group sees), or take it off the featured list.
export function FeatureJobButton({ slug, postingId, title, featured }: { slug: string; postingId: string; title: string; featured: boolean }) {
  const [state, action] = useActionState<HubResult, FormData>((featured ? unfeatureJob : featureJob).bind(null, slug), undefined)
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="postingId" value={postingId} />
      {!featured && <Input name="note" maxLength={160} placeholder="Why (optional)" aria-label={`Why you feature ${title}`} className="h-8 w-40 text-xs" />}
      <SubmitButton size="sm" variant={featured ? 'ghost' : 'outline'} pendingLabel={featured ? 'Removing…' : 'Featuring…'}>
        {featured ? 'Remove from featured' : 'Feature'}
      </SubmitButton>
      <Msg r={state} />
    </form>
  )
}

// Connect an employer's job board (Greenhouse, Lever or Ashby) so the jobs near the region come in and stay current.
export function ConnectFeedForm({ slug, defaultPlace }: { slug: string; defaultPlace: string }) {
  const [state, action] = useActionState<HubResult, FormData>(connectFeed.bind(null, slug), undefined)
  return (
    <form action={action} className="grid gap-3 sm:grid-cols-2">
      <div className="space-y-1.5 sm:col-span-2">
        <Label htmlFor="feed-link">Link to the employer’s job board</Label>
        <Input id="feed-link" name="link" required placeholder="https://boards.greenhouse.io/acme" />
        <p className="text-xs text-muted-foreground">Greenhouse, Lever and Ashby boards, such as boards.greenhouse.io/acme, jobs.lever.co/acme or jobs.ashbyhq.com/acme.</p>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="feed-company">Employer name</Label>
        <Input id="feed-company" name="companyName" required maxLength={160} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="feed-place">Only jobs in</Label>
        <Input id="feed-place" name="locationFilter" maxLength={80} defaultValue={defaultPlace} />
        <p className="text-xs text-muted-foreground">Leave empty to keep every job on the board.</p>
      </div>
      <label className="flex items-center gap-2 text-sm sm:col-span-2">
        <input type="checkbox" name="includeRemote" defaultChecked className="size-4" />
        Include remote jobs
      </label>
      <div className="flex items-center gap-3 sm:col-span-2">
        <SubmitButton pendingLabel="Reading the board…">Connect this board</SubmitButton>
        <Msg r={state} />
      </div>
    </form>
  )
}

export function RefreshFeedButton({ slug, id }: { slug: string; id: string }) {
  const [state, action] = useActionState<HubResult, FormData>(refreshFeed.bind(null, slug), undefined)
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="id" value={id} />
      <SubmitButton size="sm" variant="outline" pendingLabel="Refreshing…">
        Refresh now
      </SubmitButton>
      <Msg r={state} />
    </form>
  )
}

export function DisconnectFeedButton({ slug, id, name }: { slug: string; id: string; name: string }) {
  const [state, action] = useActionState<HubResult, FormData>(disconnectFeed.bind(null, slug), undefined)
  return (
    <form
      action={action}
      onSubmit={(e) => {
        if (!window.confirm(`Disconnect ${name}? Its jobs are taken down for your group.`)) e.preventDefault()
      }}
      className="flex items-center gap-2"
    >
      <input type="hidden" name="id" value={id} />
      <SubmitButton size="sm" variant="ghost" pendingLabel="Disconnecting…">
        Disconnect
      </SubmitButton>
      <Msg r={state} />
    </form>
  )
}

// Approve an employer's job (it then goes to NextChapter's review) or decline it with a reason the employer sees. One form, the two
// buttons side by side; Decline asks for the reason first (the field is right there) and confirms before it sends.
export function EmployerJobDecision({ slug, id, title }: { slug: string; id: string; title: string }) {
  const [approved, approve] = useActionState<HubResult, FormData>(approveEmployerJob.bind(null, slug), undefined)
  const [declined, decline] = useActionState<HubResult, FormData>(declineEmployerJob.bind(null, slug), undefined)
  return (
    <form action={approve} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="id" value={id} />
      <Input name="reason" maxLength={200} placeholder="Reason, if you decline (the employer sees it)" aria-label={`Why you decline ${title}`} className="h-8 w-72 text-xs" />
      <SubmitButton size="sm" pendingLabel="Saving…">
        Approve
      </SubmitButton>
      <SubmitButton
        size="sm"
        variant="outline"
        formAction={decline}
        pendingLabel="Saving…"
        onClick={(e) => {
          if (!window.confirm(`Decline “${title}”? The employer sees your reason.`)) e.preventDefault()
        }}
      >
        Decline
      </SubmitButton>
      <Msg r={approved} />
      <Msg r={declined} />
    </form>
  )
}
