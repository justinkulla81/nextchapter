'use client'

// Talent Hub › Board curation, Board results and Newsletter and posts: the region board's owner tools (src/lib/regions/board-owner.ts).
// Presentational: the data and the server actions come in as props, so the dev preview (src/app/dev-preview/board-owner) renders
// the same screens with sample data.

import { useActionState, useMemo, useState } from 'react'
import posthog from 'posthog-js'
import { Input } from '@/components/ui/input'
import { SubmitButton } from '@/components/ui/submit-button'
import { buttonVariants } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { MAX_PINNED, employerKey, shownCount, sumMonths, type BoardCuration, type BoardEmployer, type BoardMonth, type FilledAnswer, type NewsletterBlock } from '@/lib/regions/board-owner'
import type { BoardResult } from '@/app/i/[slug]/(portal)/board-owner-actions'

type Action = (prev: BoardResult, f: FormData) => Promise<BoardResult>

function Msg({ r }: { r: BoardResult }) {
  if (!r?.error && !r?.message) return null
  return (
    <p role={r.error ? 'alert' : 'status'} className={cn('text-xs', r.error ? 'text-destructive' : 'text-muted-foreground')}>
      {r.error ?? r.message}
    </p>
  )
}

function Tile({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="rounded-lg border border-border bg-white p-4">
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums">{value}</p>
      {note && <p className="mt-1 text-xs text-muted-foreground">{note}</p>}
    </div>
  )
}

const ReadOnlyNote = () => <p className="text-xs text-muted-foreground">You have view-only access. An administrator of your organization can change these.</p>

// ── Board curation ───────────────────────────────────────────────────────────

export interface CurationJob {
  id: string
  title: string
  company: string
  city: string
  pinned: boolean
}

export interface BoardCurationViewProps {
  regionName: string
  boardUrl: string
  embedUrl: string
  curation: BoardCuration
  employers: BoardEmployer[]
  jobs: CurationJob[]
  pinnedJobs: CurationJob[]
  shown: number
  total: number
  readOnly: boolean
  /** A demo organization: its choices show here, never on the live public board. */
  demo?: boolean
  actions: { mode: Action; employer: Action; pin: Action; filledAsk: Action }
}

function ModeChoice({ mode, action, disabled }: { mode: BoardCuration['mode']; action: Action; disabled: boolean }) {
  const [state, submit] = useActionState<BoardResult, FormData>(action, undefined)
  return (
    <form action={submit} className="space-y-2">
      <div role="group" aria-label="Which employers the board shows" className="inline-flex flex-wrap gap-2">
        <SubmitButton size="sm" variant={mode === 'all' ? 'default' : 'outline'} name="mode" value="all" aria-pressed={mode === 'all'} disabled={disabled} pendingLabel="Saving…">
          Every employer, except the ones I hide
        </SubmitButton>
        <SubmitButton size="sm" variant={mode === 'only' ? 'default' : 'outline'} name="mode" value="only" aria-pressed={mode === 'only'} disabled={disabled} pendingLabel="Saving…">
          Only the employers I choose
        </SubmitButton>
      </div>
      <Msg r={state} />
    </form>
  )
}

function EmployerRow({ e, shown, mode, action, disabled }: { e: BoardEmployer; shown: boolean; mode: BoardCuration['mode']; action: Action; disabled: boolean }) {
  const [state, submit] = useActionState<BoardResult, FormData>(action, undefined)
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
      <div className="min-w-0">
        <p className="font-medium text-ink">{e.name}</p>
        <p className="text-xs text-muted-foreground">
          {e.jobs.toLocaleString('en-US')} open {e.jobs === 1 ? 'job' : 'jobs'} · {shown ? 'On the board' : 'Not on the board'}
        </p>
      </div>
      <form action={submit} className="flex items-center gap-2">
        <input type="hidden" name="name" value={e.name} />
        <input type="hidden" name="show" value={shown ? '0' : '1'} />
        <SubmitButton size="sm" variant="outline" disabled={disabled} pendingLabel="Saving…" aria-label={`${shown ? (mode === 'only' ? 'Remove' : 'Hide') : mode === 'only' ? 'Add' : 'Show'} ${e.name}`}>
          {shown ? (mode === 'only' ? 'Remove' : 'Hide') : mode === 'only' ? 'Add to the board' : 'Show again'}
        </SubmitButton>
        <Msg r={state} />
      </form>
    </li>
  )
}

function PinButton({ job, action, disabled, full }: { job: CurationJob; action: Action; disabled: boolean; full: boolean }) {
  const [state, submit] = useActionState<BoardResult, FormData>(action, undefined)
  return (
    <form action={submit} className="flex items-center gap-2">
      <input type="hidden" name="id" value={job.id} />
      <input type="hidden" name="pin" value={job.pinned ? '0' : '1'} />
      <SubmitButton size="sm" variant="outline" disabled={disabled || (!job.pinned && full)} pendingLabel="Saving…" aria-label={`${job.pinned ? 'Unpin' : 'Pin'} ${job.title}`}>
        {job.pinned ? 'Unpin' : 'Pin to top'}
      </SubmitButton>
      {!job.pinned && full && <span className="text-xs text-muted-foreground">{MAX_PINNED} pinned: unpin one first</span>}
      <Msg r={state} />
    </form>
  )
}

function FilledAskChoice({ on, action, disabled }: { on: boolean; action: Action; disabled: boolean }) {
  const [state, submit] = useActionState<BoardResult, FormData>(action, undefined)
  return (
    <form action={submit} className="space-y-2">
      <div role="group" aria-label="Ask employers whether the job was filled" className="inline-flex gap-2">
        <SubmitButton size="sm" variant={on ? 'default' : 'outline'} name="on" value="1" aria-pressed={on} disabled={disabled} pendingLabel="Saving…">
          Ask employers
        </SubmitButton>
        <SubmitButton size="sm" variant={on ? 'outline' : 'default'} name="on" value="0" aria-pressed={!on} disabled={disabled} pendingLabel="Saving…">
          Do not ask
        </SubmitButton>
      </div>
      <Msg r={state} />
    </form>
  )
}

export function BoardCurationView(p: BoardCurationViewProps) {
  const [q, setQ] = useState('')
  const [jq, setJq] = useState('')
  const c = p.curation
  const isShown = (name: string) => (c.mode === 'only' ? c.include.includes(employerKey(name)) : !c.hide.includes(employerKey(name)))
  const employers = useMemo(() => {
    const s = q.trim().toLowerCase()
    const list = s ? p.employers.filter((e) => e.name.toLowerCase().includes(s)) : p.employers
    // Listed employers first (the ones the owner already chose), then the most jobs.
    const listed = new Set(c.mode === 'only' ? c.include : c.hide)
    return [...list.filter((e) => listed.has(e.key)), ...list.filter((e) => !listed.has(e.key))].slice(0, 40)
  }, [q, p.employers, c])
  const jobs = useMemo(() => {
    const s = jq.trim().toLowerCase()
    return (s ? p.jobs.filter((j) => `${j.title} ${j.company}`.toLowerCase().includes(s)) : p.jobs).filter((j) => !j.pinned).slice(0, 8)
  }, [jq, p.jobs])
  const full = c.pinned.length >= MAX_PINNED
  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <p className="max-w-3xl text-sm text-muted-foreground">
          Choose which employers your {p.regionName} job board and its embed show, and pin up to {MAX_PINNED} jobs to the top. The board now shows{' '}
          <span className="font-semibold text-ink">{p.shown.toLocaleString('en-US')}</span> of {p.total.toLocaleString('en-US')} open jobs. Changes show within the hour.
        </p>
        <a href={p.boardUrl} target="_blank" rel="noreferrer" onClick={() => posthog.capture('board_owner_board_opened', { from: 'curation' })} className={cn(buttonVariants({ variant: 'outline', size: 'sm' }))}>
          Open the board
        </a>
      </div>
      {p.readOnly && <ReadOnlyNote />}
      {p.demo && (
        <p role="note" className="rounded-lg bg-tint-sun px-4 py-3 text-sm text-ink">
          This is a demo. Your choices show on this page, but the live public board and its embed show every employer until your organization’s own account runs it.
        </p>
      )}

      <section className="space-y-3">
        <h2 className="text-base font-semibold text-ink">Employers on the board</h2>
        <ModeChoice mode={c.mode} action={p.actions.mode} disabled={p.readOnly} />
        <label htmlFor="bc-employer" className="sr-only">
          Find an employer
        </label>
        <Input id="bc-employer" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find an employer" className="max-w-sm" />
        {employers.length === 0 ? (
          <p className="rounded-lg border border-dashed border-border p-5 text-sm text-muted-foreground">{q ? 'No employer on the board matches that name.' : 'No open jobs on the board yet.'}</p>
        ) : (
          <ul className="divide-y divide-border rounded-lg border border-border bg-white">
            {employers.map((e) => (
              <EmployerRow key={e.key} e={e} shown={isShown(e.name)} mode={c.mode} action={p.actions.employer} disabled={p.readOnly} />
            ))}
          </ul>
        )}
        <p className="text-xs text-muted-foreground">Showing up to 40. Find an employer by name to see the rest.</p>
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold text-ink">Pinned jobs ({c.pinned.length} of {MAX_PINNED})</h2>
        {p.pinnedJobs.length > 0 ? (
          <ul className="divide-y divide-border rounded-lg border border-border bg-white">
            {p.pinnedJobs.map((j) => (
              <li key={j.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
                <p className="min-w-0 text-sm">
                  <span className="font-medium text-ink">{j.title}</span> <span className="text-muted-foreground">· {j.company} · {j.city}</span>
                </p>
                <PinButton job={j} action={p.actions.pin} disabled={p.readOnly} full={full} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">No pinned jobs. Pinned jobs lead the board and the embed, marked Featured.</p>
        )}
        <label htmlFor="bc-job" className="sr-only">
          Find a job to pin
        </label>
        <Input id="bc-job" value={jq} onChange={(e) => setJq(e.target.value)} placeholder="Find a job to pin, by title or employer" className="max-w-sm" />
        {jobs.length > 0 && (
          <ul className="divide-y divide-border rounded-lg border border-border bg-white">
            {jobs.map((j) => (
              <li key={j.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
                <p className="min-w-0 text-sm">
                  <span className="font-medium text-ink">{j.title}</span> <span className="text-muted-foreground">· {j.company} · {j.city}</span>
                </p>
                <PinButton job={j} action={p.actions.pin} disabled={p.readOnly} full={full} />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold text-ink">“Filled?” email to employers</h2>
        <p className="max-w-3xl text-sm text-muted-foreground">
          When a job an employer posted through your board closes, or 30 days after it was posted, we email them one question with one-click answers: was it filled, and through your board? The answers fill in Board results.
        </p>
        <FilledAskChoice on={c.filledAsk} action={p.actions.filledAsk} disabled={p.readOnly} />
      </section>

      <p className="text-xs text-muted-foreground">
        Embed address for your site: <code className="rounded bg-muted px-1">{p.embedUrl}</code>
      </p>
    </div>
  )
}

// ── Board results ────────────────────────────────────────────────────────────

export interface ResultJob {
  id: string
  title: string
  company: string
  posted: string
  open: boolean
  views: number | null
  applications: number
  filled: FilledAnswer | null
  viaBoard: FilledAnswer | null
  asked: boolean
}

const ANSWER: Record<FilledAnswer, string> = { yes: 'Yes', no: 'No', unsure: 'Not sure' }
const monthLabel = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' })

export function BoardResultsView({ months, jobs, staff, tracking, csvHref }: { months: BoardMonth[]; jobs: ResultJob[]; staff: boolean; tracking: boolean; csvHref: string }) {
  const t = sumMonths(months)
  const n = (v: number) => shownCount(v, staff)
  const viaShare = t.filled >= 10 || staff ? (t.filled ? `${Math.round((t.filledViaBoard / t.filled) * 100)}% of filled` : undefined) : undefined
  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-3xl text-sm text-muted-foreground">
          The last 12 months of jobs posted through your board: employers who signed up, jobs, views, applications, and what employers told us when we asked whether the job was filled.
          {!staff && ' Counts under 10 show as “Fewer than 10”.'}
        </p>
        <a href={csvHref} onClick={() => posthog.capture('board_results_csv_downloaded', { months: months.length })} className={cn(buttonVariants({ size: 'sm' }))}>
          Download CSV
        </a>
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-6">
        <Tile label="Employers signed up" value={n(t.employers)} />
        <Tile label="Jobs posted" value={n(t.jobs)} />
        <Tile label="Views" value={tracking ? n(t.views) : 'Not tracked yet'} />
        <Tile label="Applications" value={n(t.applications)} note="Apply clicks and applications on our site" />
        <Tile label="Filled" value={n(t.filled)} note="Employer said yes" />
        <Tile label="Filled through the board" value={n(t.filledViaBoard)} note={viaShare} />
      </div>
      <div className="overflow-x-auto rounded-lg border border-border bg-white">
        <table className="w-full text-sm">
          <caption className="sr-only">Board results by month</caption>
          <thead className="bg-muted/50">
            <tr>
              {['Month', 'Employers signed up', 'Jobs posted', 'Views', 'Applications', 'Filled', 'Through the board'].map((h) => (
                <th key={h} scope="col" className="px-3 py-2 text-left font-medium">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {[...months].reverse().map((m) => (
              <tr key={m.month} className="border-t border-border tabular-nums">
                <th scope="row" className="px-3 py-2 text-left font-medium">
                  {monthLabel(m.month)}
                </th>
                <td className="px-3 py-2">{n(m.employers)}</td>
                <td className="px-3 py-2">{n(m.jobs)}</td>
                <td className="px-3 py-2">{tracking ? n(m.views) : '—'}</td>
                <td className="px-3 py-2">{n(m.applications)}</td>
                <td className="px-3 py-2">{n(m.filled)}</td>
                <td className="px-3 py-2">{n(m.filledViaBoard)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted-foreground">A job counts in the month it was posted, with all its views and applications since. The CSV always holds back counts under 10, so it can be shared.</p>
      {staff && (
        <section className="space-y-3">
          <h2 className="text-base font-semibold text-ink">Jobs posted through the board</h2>
          {jobs.length === 0 ? (
            <p className="rounded-lg border border-dashed border-border p-5 text-sm text-muted-foreground">No jobs posted through your board in the last 12 months. Jobs your staff or member employers post to the public board appear here.</p>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-border bg-white">
              <table className="w-full text-sm">
                <thead className="bg-muted/50">
                  <tr>
                    {['Job', 'Employer', 'Posted', 'Views', 'Applications', 'Filled?', 'Through the board?'].map((h) => (
                      <th key={h} scope="col" className="px-3 py-2 text-left font-medium">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {jobs.map((j) => (
                    <tr key={j.id} className="border-t border-border">
                      <td className="min-w-48 px-3 py-2 font-medium">
                        {j.title}
                        {!j.open && <span className="ml-2 text-xs font-normal text-muted-foreground">Closed</span>}
                      </td>
                      <td className="px-3 py-2">{j.company}</td>
                      <td className="whitespace-nowrap px-3 py-2 tabular-nums text-muted-foreground">{j.posted}</td>
                      <td className="px-3 py-2 tabular-nums">{j.views ?? '—'}</td>
                      <td className="px-3 py-2 tabular-nums">{j.applications}</td>
                      <td className="px-3 py-2">{j.filled ? ANSWER[j.filled] : <span className="text-muted-foreground">{j.asked ? 'Asked, no answer' : 'Not asked yet'}</span>}</td>
                      <td className="px-3 py-2">{j.filled === 'yes' ? (j.viaBoard ? ANSWER[j.viaBoard] : <span className="text-muted-foreground">No answer</span>) : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  )
}

// ── Newsletter and posts ─────────────────────────────────────────────────────

function CopyButton({ text, label, event, props }: { text: string; label: string; event: string; props: Record<string, unknown> }) {
  const [done, setDone] = useState<'idle' | 'copied' | 'failed'>('idle')
  return (
    <span className="inline-flex items-center gap-2">
      <button
        type="button"
        onClick={async () => {
          try {
            document.body.style.cursor = 'wait'
            await navigator.clipboard.writeText(text)
            setDone('copied')
            posthog.capture(event, props)
          } catch {
            setDone('failed')
          } finally {
            document.body.style.cursor = ''
          }
        }}
        className={cn(buttonVariants({ size: 'sm', variant: 'outline' }))}
      >
        {label}
      </button>
      <span role="status" className="text-xs text-muted-foreground">
        {done === 'copied' ? 'Copied' : done === 'failed' ? 'Your browser blocked copying. Select the text and copy it.' : ''}
      </span>
    </span>
  )
}

export function BoardNewsView({ block, monthLabel: month, alertCount, alertsUrl, staff }: { block: NewsletterBlock; monthLabel: string; alertCount: number; alertsUrl: string; staff: boolean }) {
  return (
    <div className="space-y-8">
      <p className="max-w-3xl text-sm text-muted-foreground">
        A ready block for your {month} newsletter (top new jobs, employers hiring, one stat) and three social post drafts. Copy them into your own tools; nothing is sent or posted from here.
      </p>
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-ink">Newsletter block</h2>
          <div className="flex flex-wrap gap-3">
            <CopyButton text={block.html} label="Copy as HTML" event="board_newsletter_copied" props={{ format: 'html', month }} />
            <CopyButton text={block.text} label="Copy as text" event="board_newsletter_copied" props={{ format: 'text', month }} />
          </div>
        </div>
        {/* The block as it reads in an email: built from our own escaped text (board-owner.ts newsletterBlock). */}
        <div className="rounded-lg border border-border bg-white p-5 text-sm text-ink [&_a]:text-brand [&_a]:underline [&_h2]:text-lg [&_h2]:font-semibold [&_h2]:text-navy [&_li]:my-1 [&_p]:my-2 [&_ul]:list-disc [&_ul]:pl-5" dangerouslySetInnerHTML={{ __html: block.html }} />
      </section>
      <section className="space-y-3">
        <h2 className="text-base font-semibold text-ink">Social post drafts</h2>
        <div className="grid gap-3 lg:grid-cols-3">
          {block.social.map((s) => (
            <div key={s.channel} className="flex flex-col justify-between gap-3 rounded-lg border border-border bg-white p-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{s.channel}</p>
                <p className="mt-2 whitespace-pre-line text-sm text-ink [overflow-wrap:anywhere]">{s.text}</p>
              </div>
              <CopyButton text={s.text} label={`Copy ${s.channel} post`} event="board_social_draft_copied" props={{ channel: s.channel, month }} />
            </div>
          ))}
        </div>
      </section>
      <section className="space-y-2">
        <h2 className="text-base font-semibold text-ink">Weekly job email for residents</h2>
        <p className="max-w-3xl text-sm text-muted-foreground">
          Residents sign up for a weekly email of new jobs on your board, by keyword or field. {staff ? `${shownCount(alertCount, true)} people get it now.` : `${shownCount(alertCount, false)} people get it now.`} Share the sign-up page:
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <code className="rounded bg-muted px-2 py-1 text-xs">{alertsUrl}</code>
          <CopyButton text={alertsUrl} label="Copy the link" event="board_alerts_link_copied" props={{ month }} />
        </div>
      </section>
    </div>
  )
}
