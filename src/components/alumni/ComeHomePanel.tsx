'use client'

// A partner college's "Come home" section in its partner space (Your partnership): start the campaign with one click, share it in
// the alumni newsletter, or send one invitation from an alumni list; then the counts of alumni who came home, and what the full
// college product adds. Act-on-this first (warm), the counts next, the upgrade last (grey). src/lib/alumni/come-home.ts.

import { useActionState, useState, useTransition } from 'react'
import posthog from 'posthog-js'
import { Button } from '@/components/ui/button'
import { CopyButton } from '@/components/ui/copy-button'
import { SubmitButton } from '@/components/ui/submit-button'
import { SpinnerCursor } from '@/components/ui/spinner-cursor'
import { BulkInviteForm } from '@/components/higher-ed/BulkInviteForm'
import { COLLEGE_PLAN, COUNT_NOTE, type ComeHomeLine } from '@/lib/alumni/come-home'
import type { RosterRow } from '@/lib/workforce/bulk-invite'
import { cn } from '@/lib/utils'

type Result = { ok?: boolean; error?: string; message?: string } | undefined

export interface ComeHomePanelProps {
  slug: string
  partnerId: string
  college: string
  org: string
  region: string
  /** The campaign link to share, once started. */
  url: string | null
  newsletter: string | null
  invited: number
  lines: ComeHomeLine[]
  remindable: number
  /** The college runs NextChapter's college product and this person is on its staff: its alumni list can be used. */
  collegeList: boolean
  readOnly: boolean
  actions: {
    start: (prev: Result, f: FormData) => Promise<Result>
    preview: (text: string) => Promise<{ rows: RosterRow[]; error?: string }>
    invite: (text: string, option: string, rows: number) => Promise<Result>
    previewCollegeList: () => Promise<{ error?: string; ready: number; skipped: number; total: number }>
    inviteCollegeList: (prev: Result, f: FormData) => Promise<Result>
    remind: (prev: Result, f: FormData) => Promise<Result>
  }
}

function Said({ r }: { r: Result }) {
  if (!r) return null
  return (
    <p role={r.error ? 'alert' : 'status'} className={cn('text-sm', r.error ? 'text-destructive' : 'text-emerald-700 dark:text-emerald-400')}>
      {r.error ?? r.message}
    </p>
  )
}

function CollegeList({ p }: { p: ComeHomePanelProps }) {
  const [preview, setPreview] = useState<{ error?: string; ready: number; skipped: number; total: number } | null>(null)
  const [checking, startCheck] = useTransition()
  const [sent, send] = useActionState<Result, FormData>(p.actions.inviteCollegeList, undefined)
  return (
    <div className={cn('space-y-2', checking && 'cursor-wait')}>
      <SpinnerCursor active={checking} />
      {!preview ? (
        <Button type="button" variant="outline" onClick={() => startCheck(async () => setPreview(await p.actions.previewCollegeList()))} disabled={checking}>
          {checking ? 'Checking your list…' : 'Check my NextChapter alumni list'}
        </Button>
      ) : preview.error ? (
        <p role="alert" className="text-sm text-destructive">{preview.error}</p>
      ) : (
        <form action={send} className="space-y-2">
          <p className="text-sm" role="status">
            <span className="font-medium">{preview.ready.toLocaleString('en-US')} alumni</span> on your list live outside {p.region} and can be invited
            {preview.skipped > 0 && <span className="text-muted-foreground"> · {preview.skipped.toLocaleString('en-US')} skipped (in the region, unsubscribed, already invited or joined)</span>}.
          </p>
          <SubmitButton pendingLabel="Sending…" disabled={preview.ready === 0 || p.readOnly}>
            Send {preview.ready.toLocaleString('en-US')} {preview.ready === 1 ? 'invitation' : 'invitations'}
          </SubmitButton>
          {preview.ready === 0 && <p className="text-xs text-muted-foreground">No one on your list can be invited yet: alumni need a city on file outside {p.region}.</p>}
          <Said r={sent} />
        </form>
      )}
    </div>
  )
}

export function ComeHomePanel(p: ComeHomePanelProps) {
  const [started, start] = useActionState<Result, FormData>(p.actions.start, undefined)
  const [reminded, remind] = useActionState<Result, FormData>(p.actions.remind, undefined)
  const track = (what: string) => posthog.capture('come_home_copied', { partnerId: p.partnerId, slug: p.slug, what })

  if (!p.url) {
    return (
      <section aria-labelledby="ch-h" className="space-y-3 rounded-lg border border-amber-200 bg-amber-50/60 p-5 dark:border-amber-900 dark:bg-amber-950/20">
        <h2 id="ch-h" className="text-lg font-semibold">Bring your alumni home to {p.region}</h2>
        <p className="text-sm text-muted-foreground">
          Your alumni who left {p.region} are the region’s best recruits: they know the city, and many have family here. One click gives {p.college} a “Come home” page in {p.org}’s
          program: jobs in their field, pay after housing next to where they live now, and the help for people who move back. You see how many came home.
        </p>
        {p.readOnly ? (
          <p className="text-sm text-muted-foreground">Starting it is off in the preview.</p>
        ) : (
          <form action={start} className="flex flex-wrap items-center gap-3">
            <SubmitButton size="lg" pendingLabel="Starting…">Start our Come home campaign</SubmitButton>
            <Said r={started} />
          </form>
        )}
      </section>
    )
  }

  return (
    <div className="space-y-6">
      <section aria-labelledby="ch-h" className="space-y-4 rounded-lg border border-amber-200 bg-amber-50/60 p-5 dark:border-amber-900 dark:bg-amber-950/20">
        <div>
          <h2 id="ch-h" className="text-lg font-semibold">Come home to {p.region}: reach your alumni</h2>
          <p className="text-sm text-muted-foreground">Two ways, no staff time at {p.org}. Sign-ups through either count for {p.college}.</p>
        </div>
        <Said r={started} />
        <div className="space-y-2">
          <h3 className="text-sm font-semibold">1. Put it in your alumni newsletter</h3>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <code className="break-all rounded bg-white px-2 py-1 dark:bg-background">{p.url}</code>
            <CopyButton text={p.url} label="Copy the link" onCopy={() => track('link')} />
          </div>
          {p.newsletter && (
            <div className="space-y-1">
              <pre className="whitespace-pre-wrap rounded-md border border-border bg-white p-3 font-sans text-sm dark:bg-background">{p.newsletter}</pre>
              <CopyButton text={p.newsletter} label="Copy the newsletter text" onCopy={() => track('newsletter')} />
            </div>
          )}
        </div>
        <div className="space-y-2">
          <h3 className="text-sm font-semibold">2. Or send one invitation from {p.college}</h3>
          <p className="text-sm text-muted-foreground">
            One email each, in your college’s name, to alumni living outside {p.region}. Replies come to you. Anyone unsubscribed, already invited or already on NextChapter is skipped.
          </p>
          {p.readOnly ? (
            <p className="text-sm text-muted-foreground">Sending is off in the preview.</p>
          ) : (
            <>
              {p.collegeList && <CollegeList p={p} />}
              <details className="rounded-lg border border-border bg-white p-4 dark:bg-background" open={!p.collegeList && p.invited === 0}>
                <summary className="cursor-pointer text-sm font-medium">Upload an alumni list (CSV)</summary>
                <div className="pt-3">
                  <BulkInviteForm kind="alumni" slug={p.slug} run={p.actions.invite} check={p.actions.preview} />
                </div>
              </details>
            </>
          )}
          {p.invited > 0 && (
            <form action={remind} className="flex flex-wrap items-center gap-3 pt-1 text-sm">
              <span className="text-muted-foreground">{p.invited.toLocaleString('en-US')} invited.</span>
              {p.remindable > 0 && !p.readOnly ? (
                <SubmitButton size="sm" variant="outline" pendingLabel="Sending…">
                  Send one reminder to {p.remindable.toLocaleString('en-US')} who haven’t joined
                </SubmitButton>
              ) : (
                <span className="text-xs text-muted-foreground">Each alum can get one reminder, a week or more after their invitation, if they have not joined.</span>
              )}
              <Said r={reminded} />
            </form>
          )}
        </div>
      </section>

      <section aria-labelledby="ch-counts" className="space-y-3 rounded-lg border border-sky-200 bg-sky-50/60 p-5 dark:border-sky-900 dark:bg-sky-950/20">
        <h2 id="ch-counts" className="text-base font-semibold">{p.college} alumni who came home</h2>
        <dl className="grid gap-3 sm:grid-cols-3">
          {p.lines.map((l) => (
            <div key={l.key} className="rounded-md bg-white p-3 dark:bg-background">
              <dt className="text-xs text-muted-foreground">{l.label}</dt>
              <dd className="text-xl font-semibold tabular-nums">{l.text}</dd>
            </div>
          ))}
        </dl>
        <p className="text-xs text-muted-foreground">{COUNT_NOTE} Moves and hires come from {p.org}’s check-ins with people who planned to move.</p>
      </section>

      <section aria-labelledby="ch-plan" className="space-y-2 rounded-lg border border-border bg-muted/40 p-5">
        <h2 id="ch-plan" className="text-base font-semibold">{COLLEGE_PLAN.headline}</h2>
        <ul className="list-inside list-disc space-y-1 text-sm text-muted-foreground">
          {COLLEGE_PLAN.points.map((x) => (
            <li key={x}>{x}</li>
          ))}
        </ul>
        <p className="text-sm">{COLLEGE_PLAN.why}</p>
        <a
          href={COLLEGE_PLAN.href}
          onClick={() => posthog.capture('come_home_college_plan_clicked', { partnerId: p.partnerId, slug: p.slug })}
          className="inline-block text-sm font-medium text-[color:var(--accent-text,var(--primary))] hover:underline"
        >
          {COLLEGE_PLAN.button}
        </a>
      </section>
    </div>
  )
}
