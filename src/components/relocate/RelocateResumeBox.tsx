'use client'

import { startTransition, useActionState, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { posthog } from '@/lib/posthog/client'
import { cn } from '@/lib/utils'
import { saveRelocateInterest, scoreResumeForPlace, type PlaceScoreState, type RelocateSaveState } from '@/lib/relocate/resume-actions'
import { resumeFileProblem } from '@/lib/resume/upload-file'

// The one ask on a cities-that-pay-you-to-move page: drop a résumé, see in seconds which of the area's open jobs it fits, then
// give an email to keep the move on file and, if the person ticks the box, agree to have the résumé shared with the area's public
// workforce board. The file stays in the browser between the two steps and is stored only with the email.

const ACCEPT = '.pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document'
const BAND_STYLE = { strong: 'text-green-700', good: 'text-green-700', partial: 'text-amber-700', weak: 'text-red-700' } as const

export function RelocateResumeBox({ slug, place, board }: { slug: string; place: string; board: { name: string } | null }) {
  const [file, setFile] = useState<File | null>(null)
  const [dragging, setDragging] = useState(false)
  const [fileProblem, setFileProblem] = useState<string | null>(null)
  const [scoreState, score, scoring] = useActionState<PlaceScoreState, FormData>(scoreResumeForPlace, undefined)
  const [saveState, save, saving] = useActionState<RelocateSaveState, FormData>(saveRelocateInterest, undefined)
  const emailRef = useRef<HTMLInputElement>(null)
  const fileFieldRef = useRef<HTMLInputElement>(null)
  const shown = useRef(false)
  const result = scoreState?.result
  const saved = !!saveState?.saved
  const busy = scoring || saving
  const track = { slug, place }

  useEffect(() => {
    if (shown.current) return
    shown.current = true
    posthog.capture('relocate_resume_box_shown', track)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (result) {
      posthog.capture('relocate_resume_scored', { ...track, looked: result.looked, compared: result.compared, topScore: result.matches[0]?.score ?? null })
      emailRef.current?.focus()
    }
    if (scoreState?.error) posthog.capture('relocate_resume_failed', { ...track, step: 'score', error: scoreState.error.slice(0, 80) })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scoreState])

  useEffect(() => {
    if (saveState?.error) posthog.capture('relocate_resume_failed', { ...track, step: 'save', error: saveState.error.slice(0, 80) })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saveState])

  // The chosen file rides along in the save form, so the server stores the same file that was scored.
  useEffect(() => {
    if (!file || !fileFieldRef.current) return
    const dt = new DataTransfer()
    dt.items.add(file)
    fileFieldRef.current.files = dt.files
  }, [file, result])

  function choose(f: File | null | undefined) {
    if (!f) return
    const why = resumeFileProblem(f)
    setFileProblem(why)
    if (why) {
      posthog.capture('relocate_resume_failed', { ...track, step: 'file', error: why.slice(0, 80), sizeKb: Math.round(f.size / 1024) })
      return
    }
    setFile(f)
    posthog.capture('relocate_resume_file_chosen', { ...track, sizeKb: Math.round(f.size / 1024), type: f.name.split('.').pop()?.toLowerCase() ?? '' })
    const fd = new FormData()
    fd.set('file', f)
    fd.set('slug', slug)
    startTransition(() => score(fd))
  }

  return (
    <section aria-labelledby="relocate-resume" className={cn('rounded-2xl border-2 border-action/40 bg-white p-5', busy && 'cursor-wait')}>
      {!saved && (
        <>
          <h2 id="relocate-resume" className="text-lg font-semibold text-navy">Thinking of moving to {place}? See which jobs there fit you</h2>
          <p className="mt-1 text-sm text-muted-foreground">Drop your résumé and we compare it with the open jobs in the area, in seconds. Free, no account needed.</p>
        </>
      )}

      {!file && !saved && (
        <label
          onDragOver={(e) => { e.preventDefault(); setDragging(true) }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => { e.preventDefault(); setDragging(false); choose(e.dataTransfer.files?.[0]) }}
          className={cn('mt-4 flex cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed px-4 py-6 text-center transition-colors', dragging ? 'border-action bg-action/5' : 'border-border hover:border-action/60')}
        >
          <span className="font-semibold text-navy">Drop your résumé here, or choose a file</span>
          <span className="text-xs text-muted-foreground">PDF or Word (.docx), up to 4 MB</span>
          <input type="file" accept={ACCEPT} className="sr-only" aria-label="Choose your résumé file" onChange={(e) => {
              const f = e.target.files?.[0]
              e.target.value = '' // so the same file can be chosen again after a refusal
              choose(f)
            }} />
        </label>
      )}

      {fileProblem && !file && !saved && <p role="alert" className="mt-3 text-sm text-destructive">{fileProblem}</p>}

      {file && scoring && <p role="status" className="mt-4 text-sm font-medium text-navy">Reading {file.name} and comparing it with the jobs open in {place}…</p>}

      {(scoreState?.error || saveState?.error) && !busy && (
        <div className="mt-3">
          <p role="alert" className="text-sm text-destructive">{saveState?.error ?? scoreState?.error}</p>
          {!saveState?.error && (
            <button type="button" onClick={() => setFile(null)} className="mt-1 text-sm font-medium text-brand underline underline-offset-4">Choose a different file</button>
          )}
        </div>
      )}

      {result && !saved && (
        <div className="mt-4">
          {result.matches.length === 0 ? (
            <p className="text-sm">
              We looked at {result.looked.toLocaleString('en-US')} open jobs in the area and none has a title your résumé speaks to yet. You can still keep your move on file below.
            </p>
          ) : (
            <>
              <p className="text-sm font-semibold text-navy">Your closest matches out of {result.looked.toLocaleString('en-US')} open jobs</p>
              <ul className="mt-2 divide-y divide-border rounded-xl border border-border">
                {result.matches.map((m) => (
                  <li key={m.jobId} className="flex items-baseline justify-between gap-3 px-3 py-2 text-sm">
                    <span>
                      <Link prefetch={false} href={`/jobs/${m.jobId}?from=relocate_${slug}`} onClick={() => posthog.capture('relocate_match_job_opened', { ...track, jobId: m.jobId, score: m.score })} className="font-medium text-brand underline underline-offset-4">{m.title}</Link>
                      <span className="text-muted-foreground"> · {m.company}{m.city ? `, ${m.city}` : ''}</span>
                    </span>
                    <span className={cn('shrink-0 font-semibold tabular-nums', BAND_STYLE[m.band])}>{m.score}%</span>
                  </li>
                ))}
              </ul>
              {result.gaps.length > 0 && (
                <p className="mt-3 text-sm">These jobs ask for things your résumé does not say: <span className="font-medium text-navy">{result.gaps.join(', ')}</span>. Add the ones you have really done.</p>
              )}
            </>
          )}

          <form
            action={save}
            noValidate
            className="mt-4 border-t border-border pt-4"
            onSubmit={(e) => {
              const fd = new FormData(e.currentTarget)
              if (!String(fd.get('email') ?? '').trim()) { e.preventDefault(); emailRef.current?.focus(); return }
              posthog.capture('relocate_resume_email_submitted', { ...track, shareWithBoard: fd.get('shareWithBoard') === 'on' })
            }}
          >
            <input type="hidden" name="slug" value={slug} />
            <input type="hidden" name="topScore" value={result.matches[0]?.score ?? ''} />
            <input ref={fileFieldRef} type="file" name="file" className="hidden" aria-hidden tabIndex={-1} />
            <div className="hidden" aria-hidden>
              <label htmlFor="relocate-website">Website</label>
              <input id="relocate-website" name="website" type="text" tabIndex={-1} autoComplete="off" />
            </div>
            <label htmlFor="relocate-email" className="block text-sm font-medium text-navy">Keep my move to {place} on file</label>
            <div className="mt-2 flex flex-col gap-2 sm:flex-row">
              <input ref={emailRef} id="relocate-email" name="email" type="email" required autoComplete="email" defaultValue={saveState?.email ?? ''} placeholder="you@example.com" className="min-w-0 flex-1 rounded-md border border-border px-3 py-2 text-sm" />
              <Button type="submit" disabled={saving} className={cn(saving && 'cursor-wait')}>{saving ? 'Saving…' : 'Save my résumé for this move'}</Button>
            </div>
            {board && (
              <label className="mt-3 flex items-start gap-2 text-sm">
                <input type="checkbox" name="shareWithBoard" className="mt-1" />
                <span>Share my résumé with {board.name}, the public workforce board for the area, so local employers it works with can find me.</span>
              </label>
            )}
          </form>
        </div>
      )}

      {saved && (
        <div role="status">
          <h2 id="relocate-resume" className="text-lg font-semibold text-navy">Saved. Your move to {place} is on file.</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Saved under {saveState?.email}.{saveState?.shared && board ? ` You agreed to let us share your résumé with ${board.name}.` : ''}
          </p>
        </div>
      )}
    </section>
  )
}
