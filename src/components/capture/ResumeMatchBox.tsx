'use client'

import { startTransition, useActionState, useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { posthog } from '@/lib/posthog/client'
import { cn } from '@/lib/utils'
import { saveResumeMatch, scoreResumeForJob, type ResumeMatchSummary, type SaveMatchState, type ScoreState } from '@/lib/leads/resume-match'
import { resumeFileProblem } from '@/lib/resume/upload-file'

// The résumé ask on public pages (owner decision 2026-11-18): drop a résumé, get the answer for this job in seconds, give an email
// for the full report. On a layoff page there is no job to score against, so the file and the email go in one step.
// Server side: src/lib/leads/resume-match.ts. The file is kept in the browser between the two steps and stored only with an email.

export const RESUME_EMAIL_KEY = 'nc_apply_email_given_v1'
/** Fired on window when a résumé box gets an email, so Apply on the same page stops asking for one. */
export const EMAIL_GIVEN_EVENT = 'nc:email-given'
const BAND_STYLE = { strong: 'text-green-700', good: 'text-green-700', partial: 'text-amber-700', weak: 'text-red-700' } as const
// What the score means and what to do next: a low score with no way forward is where people left (103 scored, 11 gave an email, 30 days to 2026-12-30).
const NEXT_STEP = {
  strong: 'Your résumé already speaks this posting’s language. Apply.',
  good: 'Worth applying. Adding a few of these first would make it stronger.',
  partial: 'You can raise this before you apply. Add the ones that are true for you, in the job where you did them.',
  weak: 'This compares wording, not ability. Add the ones that are true for you. If most are not, a closer match is a better use of your time.',
} as const
const SHOWN_FREE = 5
const ACCEPT = '.pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document'

type Common = { company: string; onSaved?: () => void; className?: string; /** Shown under the "check your inbox" note once saved. */ afterSaved?: React.ReactNode }
type Props = (Common & { placement: 'job_top'; jobId: string; /** An anchor to similar jobs on the page, offered with a low score. */ similarHref?: string }) | (Common & { placement: 'layoff'; layoffSlug: string })

export function ResumeMatchBox(props: Props) {
  const { placement, company } = props
  const jobId = 'jobId' in props ? props.jobId : null
  const layoffSlug = 'layoffSlug' in props ? props.layoffSlug : null
  const similarHref = 'similarHref' in props ? props.similarHref : undefined
  const track = { design: 'next_step', placement, jobId, company, layoffSlug }

  const [file, setFile] = useState<File | null>(null)
  const [dragging, setDragging] = useState(false)
  const [fileProblem, setFileProblem] = useState<string | null>(null)
  const [scoreState, score, scoring] = useActionState<ScoreState, FormData>(scoreResumeForJob, undefined)
  const [saveState, save, saving] = useActionState<SaveMatchState, FormData>(saveResumeMatch, undefined)
  const inputRef = useRef<HTMLInputElement>(null)
  const emailRef = useRef<HTMLInputElement>(null)
  const boxRef = useRef<HTMLElement>(null)
  const shown = useRef(false)

  const result: ResumeMatchSummary | undefined = saveState?.result ?? scoreState?.result
  const saved = !!saveState?.saved
  const busy = scoring || saving
  const hasMore = !!result && result.missing.length > SHOWN_FREE

  useEffect(() => {
    if (shown.current) return
    shown.current = true
    posthog.capture('resume_match_box_shown', track)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (scoreState?.result) {
      posthog.capture('resume_match_scored', { ...track, score: scoreState.result.score, band: scoreState.result.band, missing: scoreState.result.missing.length, email_prefilled: !!scoreState.email })
      // Show the score, not the email field: focusing the field scrolled a phone past the result.
      boxRef.current?.scrollIntoView({ block: window.matchMedia('(max-width: 1023px)').matches ? 'start' : 'nearest' })
    }
    if (scoreState?.error) posthog.capture('resume_match_failed', { ...track, step: 'score', error: scoreState.error.slice(0, 80) })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scoreState])

  useEffect(() => {
    if (saveState?.saved) {
      try {
        localStorage.setItem(RESUME_EMAIL_KEY, '1')
        window.dispatchEvent(new Event(EMAIL_GIVEN_EVENT))
      } catch {}
      props.onSaved?.()
    }
    if (saveState?.error) posthog.capture('resume_match_failed', { ...track, step: 'save', error: saveState.error.slice(0, 80) })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saveState])

  function choose(f: File | null | undefined) {
    if (!f) return
    const why = resumeFileProblem(f)
    setFileProblem(why)
    if (why) {
      posthog.capture('resume_match_failed', { ...track, step: 'file', error: why.slice(0, 80), sizeKb: Math.round(f.size / 1024) })
      return
    }
    setFile(f)
    posthog.capture('resume_match_file_chosen', { ...track, sizeKb: Math.round(f.size / 1024), type: f.name.split('.').pop()?.toLowerCase() ?? '' })
    if (jobId) {
      const fd = new FormData()
      fd.set('file', f)
      fd.set('jobId', jobId)
      startTransition(() => score(fd))
    } else {
      setTimeout(() => emailRef.current?.focus(), 0)
    }
  }

  const heading =
    placement === 'layoff'
      ? `Laid off from ${company}? See the jobs you fit right now`
      : 'Will your résumé get you an interview here?'
  const sub =
    placement === 'layoff'
      ? 'Drop your résumé and we rank every open job by how well you fit. Free.'
      : `Drop your résumé and see in seconds how well it matches what ${company} asks for. Free, no account needed.`

  return (
    <section
      ref={boxRef}
      aria-labelledby={`rmb-${placement}`}
      data-capture-active={file && !saved ? '' : undefined}
      className={cn('scroll-mt-4 rounded-2xl border-2 border-action/40 bg-white p-5', busy && 'cursor-wait', props.className)}
    >
      {!saved && (
        <>
          <h2 id={`rmb-${placement}`} className="text-lg font-semibold text-navy">{heading}</h2>
          {!result && <p className="mt-1 text-sm text-muted-foreground">{sub}</p>}
        </>
      )}

      {!file && !saved && (
        <label
          onDragOver={(e) => {
            e.preventDefault()
            setDragging(true)
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault()
            setDragging(false)
            choose(e.dataTransfer.files?.[0])
          }}
          className={cn(
            'mt-4 flex cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed px-4 py-6 text-center transition-colors',
            dragging ? 'border-action bg-action/5' : 'border-border hover:border-action/60',
          )}
        >
          <span className="font-semibold text-navy">Drop your résumé here, or choose a file</span>
          <span className="text-xs text-muted-foreground">PDF or Word (.docx), up to 4 MB</span>
          <input
            ref={inputRef}
            type="file"
            accept={ACCEPT}
            className="sr-only"
            aria-label="Choose your résumé file"
            onChange={(e) => {
              const f = e.target.files?.[0]
              e.target.value = '' // so the same file can be chosen again after a refusal
              choose(f)
            }}
          />
        </label>
      )}

      {fileProblem && !file && !saved && <p role="alert" className="mt-3 text-sm text-destructive">{fileProblem}</p>}

      {file && scoring && (
        <p role="status" className="mt-4 text-sm font-medium text-navy">Reading {file.name} and comparing it with this job…</p>
      )}

      {(scoreState?.error || saveState?.error) && !busy && (
        <div className="mt-3">
          <p role="alert" className="text-sm text-destructive">{saveState?.error ?? scoreState?.error}</p>
          {!saveState?.error && (
            <button type="button" onClick={() => setFile(null)} className="mt-1 text-sm font-medium text-brand underline underline-offset-4">
              Choose a different file
            </button>
          )}
        </div>
      )}

      {result && (
        <div className="mt-4">
          <div className="flex flex-wrap items-baseline gap-x-3">
            <p className={cn('text-4xl font-bold tabular-nums', BAND_STYLE[result.band])}>{result.score}%</p>
            <p className="text-lg font-semibold text-navy">{result.bandLabel}</p>
          </div>
          <p className="mt-1 text-sm">
            Your résumé mentions {result.matched.length} of the {result.compared} things this posting stresses.
            {result.titleInResume === false && ' The job title itself is not on your résumé.'}
          </p>
          <p className="mt-2 text-sm font-medium text-navy">{NEXT_STEP[result.band]}</p>
          {similarHref && (result.band === 'weak' || result.band === 'partial') && (
            <a
              href={similarHref}
              onClick={() => posthog.capture('resume_match_similar_clicked', { ...track, score: result.score, band: result.band })}
              className="mt-1 inline-block text-sm font-medium text-brand underline underline-offset-4"
            >
              See similar jobs
            </a>
          )}
          {result.missing.length > 0 && (
            <div className="mt-3">
              <p className="text-sm font-semibold text-navy">Not on your résumé yet</p>
              <ul className="mt-2 flex flex-wrap gap-2">
                {(saved ? result.missing : result.missing.slice(0, SHOWN_FREE)).map((m) => (
                  <li key={m.term} className="rounded-full bg-amber-50 px-3 py-1 text-sm text-amber-900">
                    {m.term}
                    {m.required && <span className="ml-1 text-xs opacity-70">required</span>}
                  </li>
                ))}
                {!saved && result.missing.length > SHOWN_FREE && (
                  <li className="rounded-full bg-off-white px-3 py-1 text-sm text-muted-foreground">+{result.missing.length - SHOWN_FREE} more</li>
                )}
              </ul>
            </div>
          )}
        </div>
      )}

      {file && !saved && (placement === 'layoff' || result) && (
        <form
          action={save}
          noValidate
          className="mt-4"
          onSubmit={(e) => {
            const email = String(new FormData(e.currentTarget).get('email') ?? '').trim()
            posthog.capture('resume_match_email_submitted', { ...track, score: result?.score ?? null, used_prefilled_email: !!scoreState?.email && email.toLowerCase() === scoreState.email })
            if (!email) e.preventDefault()
          }}
        >
          <input type="hidden" name="placement" value={placement} />
          {jobId && <input type="hidden" name="jobId" value={jobId} />}
          {layoffSlug && <input type="hidden" name="layoffSlug" value={layoffSlug} />}
          {placement === 'layoff' && <input type="hidden" name="layoffName" value={company} />}
          <FileField file={file} />
          <div className="hidden" aria-hidden>
            <label htmlFor={`rmb-website-${placement}`}>Website</label>
            <input id={`rmb-website-${placement}`} name="website" type="text" tabIndex={-1} autoComplete="off" />
          </div>
          {placement === 'layoff' && <p className="text-sm text-navy">Résumé: {file.name}</p>}
          <label htmlFor={`rmb-email-${placement}`} className="mt-2 block text-sm font-medium text-navy">
            {placement === 'layoff'
              ? 'We can’t help you if we don’t know you. Where should we send your ranked jobs?'
              : hasMore
                ? `Enter your email to see all ${result?.missing.length ?? 0} now.`
                : 'Where should we send your result?'}
          </label>
          <div className={cn('mt-1 flex flex-col gap-2', placement === 'layoff' && 'sm:flex-row')}>
            <input
              ref={emailRef}
              id={`rmb-email-${placement}`}
              name="email"
              type="email"
              inputMode="email"
              autoComplete="email"
              required
              defaultValue={saveState?.email ?? scoreState?.email ?? undefined}
              placeholder="you@example.com"
              aria-invalid={saveState?.error ? true : undefined}
              className="h-11 w-full shrink-0 rounded-lg border border-border bg-white px-3 text-base sm:shrink"
            />
            <Button type="submit" disabled={saving} className="h-11 rounded-full bg-action px-5 text-action-foreground hover:brightness-95">
              {saving ? 'Sending…' : placement === 'layoff' ? 'Show me the jobs I fit' : hasMore ? 'Show me the full list' : 'Email me my result'}
            </Button>
          </div>
          {placement !== 'layoff' && (
            <p className="mt-2 text-sm text-muted-foreground">We also email you this result, jobs like this one, and a link to your free account, which ranks open jobs by how well you fit.</p>
          )}
          <p className="mt-2 text-xs text-muted-foreground">We keep your résumé private and never share it. Unsubscribe any time.</p>
        </form>
      )}

      {saved && (
        <div role="status" className={cn(result ? 'mt-4 border-t border-border pt-4' : '')}>
          <p className="font-semibold text-navy">Check your inbox{saveState?.email ? ` (${saveState.email})` : ''}.</p>
          <p className="mt-1 text-sm">
            {result
              ? 'The full list is above. Your result is on its way too, with jobs like this one and the link to your free account.'
              : 'Your link is on its way. Open it and every open job comes back ranked by how well you fit.'}
          </p>
          {props.afterSaved}
        </div>
      )}
    </section>
  )
}

/** Carries the chosen file into the email form's submit (a file input cannot be given a File any other way than a DataTransfer). */
function FileField({ file }: { file: File }) {
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (!ref.current) return
    try {
      const dt = new DataTransfer()
      dt.items.add(file)
      ref.current.files = dt.files
    } catch {}
  }, [file])
  return <input ref={ref} type="file" name="file" hidden aria-hidden tabIndex={-1} />
}
