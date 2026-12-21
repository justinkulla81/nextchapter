'use client'

// The standing setup to-do list (owner, 2026-12-21): everything not finished stays here until it is done or dismissed. One compact
// card at the top of the organization's home and of Admin › Overview. Dismiss needs no confirmation because "Show dismissed"
// brings it back. Above them, what is happening now: layoffs in the region nobody has reached yet and relocators waiting on
// the organization (EventTodo, from layoff-outreach.ts and relocators.ts). Those leave when the work is done, not by dismissal.

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import posthog from 'posthog-js'
import { Button, buttonVariants } from '@/components/ui/button'
import { CopyButton } from '@/components/ui/copy-button'
import { SpinnerCursor } from '@/components/ui/spinner-cursor'
import { cn } from '@/lib/utils'
import type { DraftKind, EventTodo, Todo } from '@/lib/workforce/program-builder'

type Result = { ok?: boolean; error?: string; message?: string; failed?: { label: string; reason: string }[]; links?: { org: string; url: string }[] } | undefined

export interface SetupTodosActions {
  send: (kind: DraftKind) => Promise<Result>
  done: (key: string, kind: string) => Promise<Result>
  dismiss: (key: string, kind: string, dismissed: boolean) => Promise<Result>
}


export function SetupTodos({ orgId, todos, dismissed, progress, actions, demo, onOpenStep, limit = 5, events = [] }: {
  orgId: string
  events?: EventTodo[]
  todos: Todo[]
  dismissed: Todo[]
  progress: { on: number; total: number; line: string }
  actions: SetupTodosActions | null
  demo: boolean
  /** Opens a step in place (Admin › Overview); elsewhere the step's link is followed. */
  onOpenStep?: (step: string) => void
  limit?: number
}) {
  const [hidden, setHidden] = useState<Set<string>>(new Set())
  const [restored, setRestored] = useState<Set<string>>(new Set())
  const [showAll, setShowAll] = useState(false)
  const [showDismissed, setShowDismissed] = useState(false)
  const [result, setResult] = useState<Result>(undefined)
  const [pending, start] = useTransition()
  const router = useRouter()
  const open = [...todos, ...dismissed.filter((t) => restored.has(t.key))].filter((t) => !hidden.has(t.key))
  const stillDismissed = dismissed.filter((t) => !restored.has(t.key))
  const shown = showAll ? open : open.slice(0, limit)

  const act = (t: Todo) => {
    posthog.capture('setup_todo_clicked', { orgId, kind: t.kind, key: t.key })
    if (t.action.run) {
      if (demo || !actions) { setResult({ error: 'This is a demo: nothing is sent.' }); return }
      start(async () => {
        const r = await actions.send(t.action.run!)
        setResult(r)
        if (r?.ok) { setHidden(new Set([...hidden, t.key])); posthog.capture('setup_todo_completed', { orgId, kind: t.kind, via: 'send' }); router.refresh() }
      })
      return
    }
    if (t.doneOnClick) {
      setHidden(new Set([...hidden, t.key]))
      posthog.capture('setup_todo_completed', { orgId, kind: t.kind, via: 'click' })
      if (!demo && actions) void actions.done(t.key, t.kind)
    }
  }
  const dismiss = (t: Todo, on: boolean) => {
    posthog.capture(on ? 'setup_todo_dismissed' : 'setup_todo_restored', { orgId, kind: t.kind, key: t.key })
    if (on) { setHidden(new Set([...hidden, t.key])); setRestored(new Set([...restored].filter((k) => k !== t.key))) }
    else setRestored(new Set([...restored, t.key]))
    if (!demo && actions) void actions.dismiss(t.key, t.kind, on)
  }

  return (
    <section aria-labelledby="setup-todos" className={cn('space-y-3 rounded-xl border border-amber-200 bg-amber-50/60 p-4', pending && 'cursor-wait')} aria-busy={pending}>
      <SpinnerCursor active={pending} />
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="setup-todos" className="text-base font-semibold">{open.length ? `To finish your program · ${open.length}` : 'Your program is set up'}</h2>
        <p className="text-sm text-muted-foreground">{progress.line}</p>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-amber-100" aria-hidden>
        <div className="h-full rounded-full bg-emerald-600 transition-all" style={{ width: `${Math.round((progress.on / Math.max(1, progress.total)) * 100)}%` }} />
      </div>
      {events.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-sm font-semibold">Happening now · {events.length}</h3>
          <ul className="divide-y divide-amber-200">
            {events.slice(0, limit).map((e) => (
              <li key={e.key} className="flex flex-wrap items-center justify-between gap-3 py-2">
                <div className="min-w-0">
                  <p className="text-sm font-medium">{e.title}</p>
                  <p className="text-xs text-muted-foreground">{e.why}</p>
                </div>
                <a href={e.href} className={buttonVariants({ size: 'sm', variant: 'outline' })} onClick={() => posthog.capture('event_todo_clicked', { orgId, source: e.source, key: e.key })}>Open</a>
              </li>
            ))}
          </ul>
        </div>
      )}
      {open.length === 0 && <p className="text-sm text-muted-foreground">Nothing left to set up. New things to act on show in your feed.</p>}
      <ul className="divide-y divide-amber-200/70">
        {shown.map((t, i) => (
          <li key={t.key} className="flex flex-wrap items-start gap-3 py-2.5">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">{t.title}</p>
              <p className="text-xs text-muted-foreground">{t.why}</p>
            </div>
            <div className="flex items-center gap-3">
              {t.action.run ? (
                <Button type="button" size="sm" variant={i === 0 ? 'cta' : 'outline'} disabled={pending} onClick={() => act(t)}>{pending ? 'Sending…' : t.action.label}</Button>
              ) : t.action.step && onOpenStep ? (
                <Button type="button" size="sm" variant={i === 0 ? 'cta' : 'outline'} onClick={() => { act(t); onOpenStep(t.action.step!) }}>{t.action.label}</Button>
              ) : t.action.href ? (
                <a href={t.action.href} onClick={() => act(t)} className={buttonVariants({ size: 'sm', variant: i === 0 ? 'cta' : 'outline' })}>{t.action.label}</a>
              ) : null}
              {t.draft && <CopyButton text={t.draft.body} label={`Copy the draft: ${t.title}`} onCopy={() => posthog.capture('setup_todo_draft_copied', { orgId, kind: t.kind })} />}
              <button type="button" className="text-xs text-muted-foreground hover:underline" onClick={() => dismiss(t, true)} aria-label={`Dismiss: ${t.title}`}>Dismiss</button>
            </div>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-4 text-xs">
        {open.length > limit && <button type="button" className="font-medium text-primary hover:underline" onClick={() => setShowAll(!showAll)}>{showAll ? 'Show fewer' : `Show all (${open.length})`}</button>}
        {stillDismissed.length > 0 && <button type="button" className="text-muted-foreground hover:underline" onClick={() => setShowDismissed(!showDismissed)}>{showDismissed ? 'Hide dismissed' : `Show dismissed (${stillDismissed.length})`}</button>}
      </div>
      {showDismissed && stillDismissed.length > 0 && (
        <ul className="space-y-1 text-xs text-muted-foreground">
          {stillDismissed.map((t) => (
            <li key={t.key} className="flex items-center justify-between gap-2">
              <span>{t.title}</span>
              <button type="button" className="font-medium text-primary hover:underline" onClick={() => dismiss(t, false)}>Bring back</button>
            </li>
          ))}
        </ul>
      )}
      {result?.error && <p role="alert" className="text-sm text-destructive">{result.error}</p>}
      {result?.message && <p role="status" className="text-sm text-emerald-700">{result.message}</p>}
      {!!result?.failed?.length && <ul className="text-xs text-muted-foreground">{result.failed.map((f) => <li key={f.label}><span className="font-medium text-foreground">{f.label}</span>: {f.reason}</li>)}</ul>}
      {!!result?.links?.length && (
        <ul className="divide-y divide-border rounded-lg border border-border bg-white text-xs">
          {result.links.map((l) => (
            <li key={l.url} className="flex flex-wrap items-center gap-2 px-3 py-2"><span className="font-medium">{l.org}</span><span className="min-w-0 flex-1 truncate text-muted-foreground">{l.url}</span><CopyButton text={l.url} label={`Copy the link for ${l.org}`} /></li>
          ))}
        </ul>
      )}
    </section>
  )
}
