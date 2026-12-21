'use client'

import { useActionState, useState, useTransition } from 'react'
import { Mail } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { SubmitButton } from '@/components/ui/submit-button'
import { NativeSelect } from '@/components/ui/native-select'
import { cn } from '@/lib/utils'
import { posthog } from '@/lib/posthog/client'
import { addApplicantAction, saveApplicantAction, type PlanResult } from '@/app/i/[slug]/(portal)/employer-plan-actions'
import { APPLICANT_STAGES, NOTE_MAX, applicantMailto, stageCounts, stageLabel, type ApplicantStage } from '@/lib/employer/applicant-tracker-rules'

// The light applicant tracker (Hiring and up): one job at a time, its applicants with a stage, a note and an email link the employer
// sends from their own mail. Six stages, so a dropdown (design-principles.md). The applicant never sees any of it.

export interface TrackerJobView {
  id: string
  title: string
  location: string | null
}
export interface TrackerApplicantView {
  id: string
  postingId: string
  source: 'APPLIED' | 'ADDED' | 'FLAGGED'
  /** FLAGGED (src/lib/get-noticed/): the signed link to the Dossier they shared with you, and whether you opened it. */
  dossierUrl?: string | null
  seen?: boolean
  name: string
  email: string | null
  phone: string | null
  linkedInUrl: string | null
  location: string | null
  stage: ApplicantStage
  note: string | null
  appliedAt: string
}

export interface ApplicantTrackerProps {
  slug: string
  companyName: string
  jobs: TrackerJobView[]
  applicants: TrackerApplicantView[]
  readOnly: boolean
  sample: boolean
  notOn: boolean
  exportHref: string
}

const day = (iso: string) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })

export function ApplicantTracker(p: ApplicantTrackerProps) {
  const firstWithPeople = p.jobs.find((j) => p.applicants.some((a) => a.postingId === j.id)) ?? p.jobs[0]
  const [jobId, setJobId] = useState(firstWithPeople?.id ?? '')
  const [rows, setRows] = useState(p.applicants)
  const job = p.jobs.find((j) => j.id === jobId)
  const mine = rows.filter((a) => a.postingId === jobId)
  const counts = stageCounts(mine)
  const pick = (id: string) => {
    setJobId(id)
    posthog.capture('applicant_tracker_job_opened', { slug: p.slug, jobId: id })
  }
  const update = (id: string, stage: ApplicantStage, note: string | null) => setRows((rs) => rs.map((r) => (r.id === id ? { ...r, stage, note } : r)))
  return (
    <div className="space-y-6">
      {p.sample && <p className="rounded-md bg-muted px-3 py-2 text-sm">Demo: sample applicants with made-up names. Nothing you change here is saved.</p>}
      {p.notOn && !p.sample && <p className="rounded-md bg-muted px-3 py-2 text-sm">The tracker is being switched on for your organization. You can read applicants now; stages save once it is on.</p>}

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-1.5">
          <p id="tracker-job" className="text-sm font-medium">
            Job
          </p>
          {p.jobs.length <= 4 ? (
            <div role="group" aria-labelledby="tracker-job" className="flex flex-wrap gap-1">
              {p.jobs.map((j) => (
                <Button key={j.id} type="button" size="sm" variant={j.id === jobId ? 'secondary' : 'outline'} aria-pressed={j.id === jobId} onClick={() => pick(j.id)}>
                  {j.title} ({rows.filter((a) => a.postingId === j.id).length})
                </Button>
              ))}
            </div>
          ) : (
            <NativeSelect
              name="job"
              aria-label="Job"
              placeholder="Pick a job"
              defaultValue={jobId}
              onChange={(v) => v && pick(v)}
              options={p.jobs.map((j) => ({ value: j.id, label: `${j.title} (${rows.filter((a) => a.postingId === j.id).length})` }))}
            />
          )}
        </div>
        <a
          href={p.exportHref}
          onClick={() => posthog.capture('applicants_export_clicked', { slug: p.slug, rows: rows.length })}
          className="text-sm font-medium text-primary hover:underline"
        >
          Download all applicants (CSV)
        </a>
      </div>

      <dl className="grid grid-cols-3 gap-2 sm:grid-cols-6" aria-label={`Applicants by stage${job ? ` for ${job.title}` : ''}`}>
        {counts.map((c) => (
          <div key={c.key} className="rounded-md bg-muted/40 px-3 py-2">
            <dd className="text-lg font-semibold tabular-nums">{c.count}</dd>
            <dt className="text-xs text-muted-foreground">{c.label}</dt>
          </div>
        ))}
      </dl>

      {mine.length === 0 ? (
        <p className="text-sm text-muted-foreground">No applicants for this job yet. People who apply on NextChapter appear here; add anyone who applied on your own site below.</p>
      ) : (
        <ul className="divide-y divide-border rounded-lg border border-border bg-card">
          {mine.map((a) => (
            <ApplicantRow key={a.id} slug={p.slug} a={a} jobTitle={job?.title ?? ''} companyName={p.companyName} readOnly={p.readOnly} onSaved={update} />
          ))}
        </ul>
      )}

      {job && !p.readOnly && (
        <details className="rounded-lg border border-border bg-card p-4">
          <summary className="cursor-pointer text-sm font-medium text-primary">Add someone who applied on your own site</summary>
          <AddApplicantForm slug={p.slug} postingId={job.id} />
        </details>
      )}
    </div>
  )
}

function ApplicantRow({ slug, a, jobTitle, companyName, readOnly, onSaved }: { slug: string; a: TrackerApplicantView; jobTitle: string; companyName: string; readOnly: boolean; onSaved: (id: string, stage: ApplicantStage, note: string | null) => void }) {
  const [stage, setStage] = useState<ApplicantStage>(a.stage)
  const [note, setNote] = useState(a.note ?? '')
  const [pending, start] = useTransition()
  const [msg, setMsg] = useState<PlanResult>(undefined)
  const dirty = stage !== a.stage || (note.trim() || null) !== (a.note ?? null)
  const mailto = applicantMailto(a, { title: jobTitle }, companyName)
  const save = () =>
    start(async () => {
      setMsg(undefined)
      const r = await saveApplicantAction(slug, a.id, stage, note)
      setMsg(r)
      if (r?.ok) onSaved(a.id, stage, note.trim() || null)
    })
  return (
    <li className={cn('grid gap-3 p-4 sm:grid-cols-[1fr_auto]', pending && 'cursor-wait')}>
      <div className="space-y-1">
        <p className="font-medium">{a.name}</p>
        <p className="text-sm text-muted-foreground">
          {[
            a.location,
            a.source === 'APPLIED' ? `Applied on NextChapter ${day(a.appliedAt)}` : a.source === 'FLAGGED' ? `From the board, applied in your system ${day(a.appliedAt)}` : `Added by you ${day(a.appliedAt)}`,
            a.source === 'FLAGGED' ? (a.seen ? 'Candidate profile opened' : 'Candidate profile not opened yet') : null,
            a.phone,
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
        <div className="flex flex-wrap gap-3 text-sm">
          {a.source === 'FLAGGED' && a.dossierUrl && (
            <a
              href={a.dossierUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => posthog.capture('flagged_dossier_clicked', { slug, applicant: a.id.split(':')[0], seen: !!a.seen, placement: 'tracker' })}
              className="font-medium text-primary hover:underline"
            >
              Open {a.name.split(' ')[0]}&apos;s candidate profile
            </a>
          )}
          {a.source === 'FLAGGED' ? null : mailto ? (
            <a href={mailto} onClick={() => posthog.capture('applicant_emailed', { slug, applicant: a.id.split(':')[0], stage })} className="inline-flex items-center gap-1 font-medium text-primary hover:underline">
              <Mail className="size-3.5" aria-hidden="true" />
              Email {a.name.split(' ')[0]}
            </a>
          ) : (
            <span className="text-muted-foreground">No email given</span>
          )}
          {a.linkedInUrl && (
            <a href={a.linkedInUrl} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">
              LinkedIn
            </a>
          )}
        </div>
      </div>
      <div className="space-y-2 sm:w-72">
        <div className="space-y-1">
          <Label htmlFor={`stage-${a.id}`}>Stage</Label>
          <select
            id={`stage-${a.id}`}
            value={stage}
            disabled={readOnly || pending}
            onChange={(e) => setStage(e.target.value as ApplicantStage)}
            className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
          >
            {APPLICANT_STAGES.map((s) => (
              <option key={s.key} value={s.key}>
                {s.label}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1">
          <Label htmlFor={`note-${a.id}`}>Note (only your team sees it)</Label>
          <Textarea id={`note-${a.id}`} value={note} maxLength={NOTE_MAX} rows={2} disabled={readOnly || pending} onChange={(e) => setNote(e.target.value)} />
        </div>
        <div className="flex items-center gap-2">
          <Button type="button" size="sm" disabled={readOnly || pending || !dirty} onClick={save}>
            {pending ? 'Saving…' : stage !== a.stage ? `Move to ${stageLabel(stage)}` : 'Save note'}
          </Button>
          {!dirty && !msg && <span className="text-xs text-muted-foreground">{readOnly ? 'Read-only preview.' : 'Change the stage or the note to save.'}</span>}
          {msg?.error && (
            <span role="alert" className="text-xs text-destructive">
              {msg.error}
            </span>
          )}
          {msg?.message && (
            <span role="status" className="text-xs text-muted-foreground">
              {msg.message}
            </span>
          )}
        </div>
      </div>
    </li>
  )
}

function AddApplicantForm({ slug, postingId }: { slug: string; postingId: string }) {
  const [state, action] = useActionState<PlanResult, FormData>(addApplicantAction.bind(null, slug), undefined)
  return (
    <form action={action} className="grid gap-3 pt-3 sm:grid-cols-3">
      <input type="hidden" name="postingId" value={postingId} />
      <div className="space-y-1.5">
        <Label htmlFor="add-name">Name</Label>
        <Input id="add-name" name="name" required maxLength={120} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="add-email">Email (optional)</Label>
        <Input id="add-email" name="email" type="email" maxLength={200} />
      </div>
      <div className="flex items-end gap-3">
        <SubmitButton pendingLabel="Adding…">Add to this job</SubmitButton>
      </div>
      {state?.error && (
        <p role="alert" className="text-sm text-destructive sm:col-span-3">
          {state.error}
        </p>
      )}
      {state?.message && (
        <p role="status" className="text-sm text-muted-foreground sm:col-span-3">
          {state.message} Reload to see them in the list.
        </p>
      )}
    </form>
  )
}
