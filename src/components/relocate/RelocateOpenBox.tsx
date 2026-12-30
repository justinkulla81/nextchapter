'use client'

import { startTransition, useActionState, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { posthog } from '@/lib/posthog/client'
import { cn } from '@/lib/utils'
import { saveRelocateInterest, scoreResumeForAnyPlace, type AnyPlaceScoreState, type RelocateSaveState } from '@/lib/relocate/resume-actions'
import { resumeFileProblem } from '@/lib/resume/upload-file'

// The one ask on the cities-that-pay-you-to-move list, in place of the next-step box (owner, 2026-12-10): "I would consider
// relocating". Same steps as the résumé box on a job page (components/capture/ResumeMatchBox): drop a résumé, see in seconds the
// places on the list whose open jobs it fits best, then give an email for the matches; the welcome email carries the account link.
// The file stays in the browser between the two steps and is stored only with the email.

const ACCEPT = '.pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document'
const BAND_STYLE = { strong: 'text-green-700', good: 'text-green-700', partial: 'text-amber-700', weak: 'text-red-700' } as const

export function RelocateOpenBox({ places }: { /** Each place's slug, name and page, for the result list. */ places: Record<string, { name: string; href: string }> }) {
  const [file, setFile] = useState<File | null>(null)
  const [dragging, setDragging] = useState(false)
  const [fileProblem, setFileProblem] = useState<string | null>(null)
  const [scoreState, score, scoring] = useActionState<AnyPlaceScoreState, FormData>(scoreResumeForAnyPlace, undefined)
  const [saveState, save, saving] = useActionState<RelocateSaveState, FormData>(saveRelocateInterest, undefined)
  const emailRef = useRef<HTMLInputElement>(null)
  const fileFieldRef = useRef<HTMLInputElement>(null)
  const shown = useRef(false)
  const result = scoreState?.result
  const saved = !!saveState?.saved
  const busy = scoring || saving
  const fits = (result?.places ?? []).filter((p) => places[p.slug])

  useEffect(() => {
    if (shown.current) return
    shown.current = true
    posthog.capture('relocate_open_box_shown', {})
  }, [])

  useEffect(() => {
    if (result) {
      posthog.capture('relocate_open_scored', { looked: result.looked, places: result.places.map((p) => p.slug), topScore: result.places[0]?.best ?? null })
      emailRef.current?.focus()
    }
    if (scoreState?.error) posthog.capture('relocate_open_failed', { step: 'score', error: scoreState.error.slice(0, 80) })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scoreState])

  useEffect(() => {
    if (saveState?.saved) posthog.capture('relocate_open_saved', { places: fits.map((p) => p.slug), shared: !!saveState.shared })
    if (saveState?.error) posthog.capture('relocate_open_failed', { step: 'save', error: saveState.error.slice(0, 80) })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saveState])

  // The chosen file rides along in the save form, so the server stores the same file that was scored.
  useEffect(() => {
    if (!file || !fileFieldRef.current) return
    try {
      const dt = new DataTransfer()
      dt.items.add(file)
      fileFieldRef.current.files = dt.files
    } catch {}
  }, [file, result])

  function choose(f: File | null | undefined) {
    if (!f) return
    const why = resumeFileProblem(f)
    setFileProblem(why)
    if (why) {
      posthog.capture('relocate_open_failed', { step: 'file', error: why.slice(0, 80), sizeKb: Math.round(f.size / 1024) })
      return
    }
    setFile(f)
    posthog.capture('relocate_open_file_chosen', { sizeKb: Math.round(f.size / 1024), type: f.name.split('.').pop()?.toLowerCase() ?? '' })
    const fd = new FormData()
    fd.set('file', f)
    startTransition(() => score(fd))
  }

  return (
    // aria-label, not aria-labelledby: the ranking pages' "scene" styles repaint every section[aria-labelledby] as a white panel.
    <section id="get-started" aria-label="Open to relocating" className={cn('mt-4 scroll-mt-6 rounded-3xl bg-navy p-4 text-white sm:p-5', busy && 'cursor-wait')}>
      {!saved ? (
        <>
          <h2 className="text-lg font-semibold tracking-tight sm:text-xl">Would you consider relocating? See where your résumé fits</h2>
          <p className="mt-1 max-w-3xl text-sm text-white/85">
            Drop your résumé and we compare it with the open jobs in every place on this list, in seconds, and show you the places and jobs you fit best. Free, no account needed.
          </p>
        </>
      ) : (
        <div role="status">
          <h2 className="text-lg font-semibold tracking-tight sm:text-xl">Check your inbox{saveState?.email ? ` (${saveState.email})` : ''}.</h2>
          <p className="mt-1 max-w-3xl text-sm text-white/85">
            Your matches are on their way, with the link to your free account, which ranks every open job by how well you fit.
            {saveState?.shared ? ' You agreed to let us share your résumé with the workforce boards in those places.' : ''}
          </p>
        </div>
      )}

      {!file && !saved && (
        <label
          onDragOver={(e) => { e.preventDefault(); setDragging(true) }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => { e.preventDefault(); setDragging(false); choose(e.dataTransfer.files?.[0]) }}
          className={cn('mt-3 flex cursor-pointer flex-col items-center justify-center gap-1 rounded-2xl border-2 border-dashed bg-white px-4 py-5 text-center transition-colors', dragging ? 'border-action' : 'border-white/40 hover:border-action')}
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

      {fileProblem && !file && !saved && <p role="alert" className="mt-3 rounded-2xl bg-white p-3 text-sm text-destructive">{fileProblem}</p>}

      {file && scoring && <p role="status" className="mt-3 text-sm font-medium">Reading {file.name} and comparing it with the open jobs in every place on the list…</p>}

      {(scoreState?.error || saveState?.error) && !busy && (
        <div className="mt-3 rounded-2xl bg-white p-3">
          <p role="alert" className="text-sm text-destructive">{saveState?.error ?? scoreState?.error}</p>
          {!saveState?.error && (
            <button type="button" onClick={() => setFile(null)} className="mt-1 text-sm font-medium text-brand underline underline-offset-4">Choose a different file</button>
          )}
        </div>
      )}

      {result && !saved && (
        <div className="mt-3 rounded-2xl bg-white p-4 text-foreground sm:p-5">
          {fits.length === 0 ? (
            <p className="text-sm">
              We looked at {result.looked.toLocaleString('en-US')} open jobs across the list and none has a title your résumé speaks to yet. Leave your email and we will tell you when one opens.
            </p>
          ) : (
            <>
              <p className="text-sm font-semibold text-navy">The places you fit best, out of {result.looked.toLocaleString('en-US')} open jobs on the list</p>
              <ol className="mt-2 divide-y divide-border rounded-xl border border-border">
                {fits.map((p) => (
                  <li key={p.slug} className="px-3 py-2 text-sm">
                    <div className="flex items-baseline justify-between gap-3">
                      <Link prefetch={false} href={places[p.slug].href} onClick={() => posthog.capture('relocate_place_opened', { slug: p.slug, from: 'open_box', score: p.best })} className="font-semibold text-brand underline underline-offset-4">{places[p.slug].name}</Link>
                      <span className={cn('shrink-0 font-semibold tabular-nums', BAND_STYLE[p.band])}>{p.best}%</span>
                    </div>
                    <ul className="mt-0.5 text-muted-foreground">
                      {p.matches.map((m) => (
                        <li key={m.jobId}>
                          <Link prefetch={false} href={`/jobs/${m.jobId}?from=relocate_open`} onClick={() => posthog.capture('relocate_match_job_opened', { slug: p.slug, jobId: m.jobId, score: m.score, from: 'open_box' })} className="underline underline-offset-2 hover:text-foreground">{m.title}</Link>
                          {' · '}{m.company}{m.city ? `, ${m.city}` : ''} ({m.score}%)
                        </li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ol>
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
              posthog.capture('relocate_open_email_submitted', { places: fits.map((p) => p.slug), shareWithBoard: fd.get('shareWithBoard') === 'on' })
            }}
          >
            <input type="hidden" name="slug" value="any" />
            <input type="hidden" name="places" value={fits.map((p) => p.slug).join(',')} />
            <input type="hidden" name="topScore" value={fits[0]?.best ?? ''} />
            <input ref={fileFieldRef} type="file" name="file" className="hidden" aria-hidden tabIndex={-1} />
            <div className="hidden" aria-hidden>
              <label htmlFor="relocate-open-website">Website</label>
              <input id="relocate-open-website" name="website" type="text" tabIndex={-1} autoComplete="off" />
            </div>
            <label htmlFor="relocate-open-email" className="block text-sm font-medium text-navy">Email me my matches and keep me in mind for a move</label>
            <div className="mt-1 flex flex-col gap-2 sm:flex-row">
              <input ref={emailRef} id="relocate-open-email" name="email" type="email" inputMode="email" required autoComplete="email" defaultValue={saveState?.email ?? ''} placeholder="you@example.com" aria-invalid={saveState?.error ? true : undefined} className="h-11 w-full rounded-lg border border-border bg-white px-3 text-base sm:flex-1" />
              <Button type="submit" disabled={saving} className={cn('h-11 rounded-full bg-action px-5 text-action-foreground hover:brightness-95', saving && 'cursor-wait')}>{saving ? 'Sending…' : 'Email me my matches'}</Button>
            </div>
            {fits.length > 0 && (
              <label className="mt-3 flex items-start gap-2 text-sm">
                <input type="checkbox" name="shareWithBoard" className="mt-1" />
                <span>Share my résumé with the public workforce boards in these places, so local employers they work with can find me.</span>
              </label>
            )}
            <p className="mt-2 text-xs text-muted-foreground">We keep your résumé private and share it only if you tick the box. Unsubscribe any time.</p>
          </form>
        </div>
      )}
    </section>
  )
}
