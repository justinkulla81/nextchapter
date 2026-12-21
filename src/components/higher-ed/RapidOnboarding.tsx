'use client'

// One rapid response's onboarding, for its staff (owner brief, 2026-12-21): invite the employer's list, see how far each person
// has got, and remind anyone who has not started. Built in src/app/dev-preview/rapid-onboarding first, with sample data.
// The one primary action is sending the roster's invitations (the bulk invite form's Send); reminders are secondary.

import Link from 'next/link'
import { useCallback, useState, useTransition } from 'react'
import posthog from 'posthog-js'
import { Button } from '@/components/ui/button'
import { CopyButton } from '@/components/ui/copy-button'
import { SpinnerCursor } from '@/components/ui/spinner-cursor'
import { cn } from '@/lib/utils'
import type { RosterRow } from '@/lib/workforce/bulk-invite'
import { reportCountText } from '@/lib/privacy/reporting'
import { PROGRESS_STEPS, RETRAINING_SEAT_USD, furthestStep, nextReminderAt, notStarted, progressCounts, reminderDue, seatsCost, shareableSummary, type ProgressPerson, type RetrainingSeats } from '@/lib/workforce/rapid-onboarding-shared'
import { BulkInviteForm } from './BulkInviteForm'

type Result = { ok?: boolean; error?: string; message?: string }

export interface RapidOnboardingSummary {
  id: string
  title: string
  employer: string
  seats: number | null
  signedUpCount: number
  isActive: boolean
  signUpUrl: string
}

const SHOWN = 200
const day = (d: Date | string | null) => (d ? new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(new Date(d)) : '—')
const STEP_LABEL = Object.fromEntries(PROGRESS_STEPS.map((s) => [s.key, s.label])) as Record<string, string>

export function RapidOnboardingView({
  slug,
  summary,
  people,
  canEdit,
  backHref,
  actions,
  retraining = null,
  now = new Date(),
}: {
  slug: string
  summary: RapidOnboardingSummary
  people: ProgressPerson[]
  canEdit: boolean
  backHref: string
  actions: {
    check: (text: string) => Promise<{ rows: RosterRow[]; error?: string }>
    invite: (text: string) => Promise<Result>
    remind: (memberIds: string[] | null) => Promise<Result>
  }
  /** Retraining seats offered and started for this layoff (distinct people); null hides the line. */
  retraining?: RetrainingSeats | null
  now?: Date
}) {
  const counts = progressCounts(people)
  const waiting = notStarted(people)
  const dueNow = waiting.filter((p) => reminderDue(p.lastEmailAt ? new Date(p.lastEmailAt) : null, now))
  const [filter, setFilter] = useState<'all' | 'waiting'>('all')
  const shown = (filter === 'waiting' ? waiting : people).slice(0, SHOWN)
  const onChecked = useCallback((s: { rows: number; ok: number; skipped: number }) => posthog.capture('rapid_roster_previewed', { rapidResponseId: summary.id, slug, ...s }), [summary.id, slug])
  const check = useCallback((text: string) => actions.check(text), [actions])
  const seatsLeft = summary.seats ? Math.max(0, summary.seats - summary.signedUpCount) : null

  return (
    <div className="space-y-8">
      <div className="space-y-1">
        <Link href={backHref} className="text-sm font-medium text-primary hover:underline">
          All layoffs
        </Link>
        <h2 className="text-xl font-semibold tracking-tight">Onboard the {summary.employer} layoff</h2>
        <p className="text-sm text-muted-foreground">
          {summary.title}
          {summary.seats ? ` · ${summary.signedUpCount.toLocaleString()} of ${summary.seats.toLocaleString()} seats used` : ''}
          {summary.isActive ? '' : ' · sign-ups closed'} ·{' '}
          <a href={summary.signUpUrl} target="_blank" rel="noreferrer" className="text-primary hover:underline">
            Public sign-up page
          </a>
        </p>
      </div>

      {canEdit ? (
        <section aria-labelledby="rr-roster" className="space-y-3 rounded-lg border border-amber-200 bg-amber-50/60 p-4 dark:border-amber-900 dark:bg-amber-950/20">
          <div>
            <h3 id="rr-roster" className="text-base font-semibold">
              Invite the employer’s list
            </h3>
            <p className="max-w-2xl text-sm text-muted-foreground">
              Paste or upload the list the employer gave you. Each person gets one email from you with a personal link: it opens their free account with the layoff
              filled in, then their résumé, plan, matched jobs nearby, their state’s benefits and the weekly jobs email. Nothing is sent until you press Send.
              {seatsLeft !== null ? ` ${seatsLeft.toLocaleString()} seats left.` : ''}
            </p>
          </div>
          <BulkInviteForm kind="roster" slug={slug} check={check} onChecked={onChecked} run={(text) => actions.invite(text)} />
        </section>
      ) : (
        <p className="text-sm text-muted-foreground">Your access shows progress only. An administrator, a full colleague or the rapid response team can invite the employer’s list.</p>
      )}

      <section aria-labelledby="rr-progress" className="space-y-4 rounded-lg border border-sky-200 bg-sky-50/50 p-4 dark:border-sky-900 dark:bg-sky-950/20">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 id="rr-progress" className="text-base font-semibold">
              Who has started
            </h3>
            <p className="text-xs text-muted-foreground">Résumé, plan and applied count only people who share their search with you; hired, only those who share their outcome. Updated every few minutes.</p>
          </div>
          {canEdit && waiting.length > 0 && (
            <RemindButton
              label={`Remind ${dueNow.length.toLocaleString()} who haven’t started`}
              confirm={`Email a reminder to ${dueNow.length.toLocaleString()} ${dueNow.length === 1 ? 'person' : 'people'}?`}
              disabledReason={dueNow.length ? null : 'Everyone who hasn’t started was emailed in the last 7 days. One reminder a week at most.'}
              onRun={() => actions.remind(null)}
              idKey="all"
            />
          )}
        </div>
        <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
          {PROGRESS_STEPS.map((s) => (
            <li key={s.key} className="rounded-lg border border-border bg-card p-3">
              <p className="text-xs font-medium text-muted-foreground">{s.label}</p>
              <p className="mt-1 text-xl font-semibold tabular-nums">{counts[s.key].toLocaleString()}</p>
            </li>
          ))}
        </ol>

        {retraining && (
          <p className="text-sm">
            <span className="font-medium">Retraining seats:</span> {retraining.offered.toLocaleString()} offered, {retraining.started.toLocaleString()} started
            {retraining.started > 0 && <> · ${seatsCost(retraining.started, RETRAINING_SEAT_USD).toLocaleString()} at ${RETRAINING_SEAT_USD} a seat started</>}
            <span className="block text-xs text-muted-foreground">
              A seat is offered on the plan of anyone whose role is highly AI-exposed when your catalog has a short course for it, and counts as started when they open the course. Only seats started are charged.
            </span>
          </p>
        )}

        {people.length ? (
          <div className="space-y-2">
            <div role="group" aria-label="Show" className="flex gap-2">
              <Button size="sm" variant={filter === 'all' ? 'secondary' : 'outline'} aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>
                Everyone ({people.length.toLocaleString()})
              </Button>
              <Button size="sm" variant={filter === 'waiting' ? 'secondary' : 'outline'} aria-pressed={filter === 'waiting'} onClick={() => setFilter('waiting')}>
                Not started ({waiting.length.toLocaleString()})
              </Button>
            </div>
            <div className="max-h-[28rem] overflow-auto rounded-lg border border-border bg-card">
              <table className="w-full text-left text-sm">
                <thead className="sticky top-0 bg-muted text-xs text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2 font-medium">Name</th>
                    <th className="px-3 py-2 font-medium">Title</th>
                    <th className="px-3 py-2 font-medium">Furthest step</th>
                    <th className="px-3 py-2 font-medium">Last email</th>
                    <th className="px-3 py-2 font-medium">
                      <span className="sr-only">Reminder</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((p) => {
                    const step = furthestStep(p)
                    const last = p.lastEmailAt ? new Date(p.lastEmailAt) : null
                    const waitingFor = !p.signedUp && !p.suppressed && !!p.invitedAt
                    const due = reminderDue(last, now)
                    return (
                      <tr key={p.memberId} className="border-t border-border align-top">
                        <td className="px-3 py-2">
                          <span className="font-medium">{p.name}</span>
                          <span className="block break-all text-xs text-muted-foreground">{p.email}</span>
                        </td>
                        <td className="px-3 py-2 text-muted-foreground">{p.title ?? '—'}</td>
                        <td className="px-3 py-2">
                          {p.suppressed ? <span className="text-muted-foreground">Unsubscribed</span> : step ? STEP_LABEL[step] : <span className="text-muted-foreground">Not invited yet</span>}
                          {p.signedUp && !p.sharesSearch && <span className="block text-xs text-muted-foreground">Keeps their search private</span>}
                        </td>
                        <td className="px-3 py-2 text-muted-foreground">{day(last)}</td>
                        <td className="px-3 py-2">
                          {canEdit && waitingFor && (
                            <RemindButton
                              size="sm"
                              label="Remind"
                              confirm={`Email ${p.name} a reminder?`}
                              disabledReason={due ? null : `Emailed ${day(last)}. Next reminder from ${day(nextReminderAt(last))}.`}
                              onRun={() => actions.remind([p.memberId])}
                              idKey={p.memberId}
                            />
                          )}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
            {(filter === 'waiting' ? waiting : people).length > SHOWN && <p className="text-xs text-muted-foreground">Showing the first {SHOWN} people.</p>}
          </div>
        ) : (
          <p className="rounded-lg border border-dashed border-border p-6 text-sm text-muted-foreground">No one yet. Invite the employer’s list above, or share the public sign-up page.</p>
        )}
      </section>

      <section aria-labelledby="rr-share" className="space-y-2 rounded-lg border border-border bg-muted/40 p-4">
        <h3 id="rr-share" className="text-base font-semibold">
          To share outside your team
        </h3>
        <p className="text-xs text-muted-foreground">Counts only, with any count under 10 held back, so no one can be picked out. Fine to send the employer or your board.</p>
        <div className="flex flex-wrap items-start gap-3">
          <pre className="whitespace-pre-wrap rounded-md bg-card p-3 text-xs">{shareableSummary(summary.employer, counts, (n) => reportCountText(n), retraining)}</pre>
          <CopyButton
            text={shareableSummary(summary.employer, counts, (n) => reportCountText(n), retraining)}
            label="Copy the summary"
            onCopy={() => posthog.capture('rapid_summary_copied', { rapidResponseId: summary.id, slug })}
          />
        </div>
      </section>
    </div>
  )
}

function RemindButton({
  label,
  confirm,
  disabledReason,
  onRun,
  size,
  idKey,
}: {
  label: string
  confirm: string
  disabledReason: string | null
  onRun: () => Promise<Result>
  size?: 'sm'
  idKey: string
}) {
  const [confirming, setConfirming] = useState(false)
  const [pending, start] = useTransition()
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null)
  const id = `remind-${idKey}`
  return (
    <div className={cn('space-y-1', pending && 'cursor-wait')}>
      <SpinnerCursor active={pending} />
      {confirming ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm">{confirm}</span>
          <Button
            size={size}
            disabled={pending}
            onClick={() =>
              start(async () => {
                const r = await onRun()
                setMessage(r.error ? { text: r.error, error: true } : { text: r.message ?? 'Sent.', error: false })
                setConfirming(false)
              })
            }
          >
            {pending ? 'Sending…' : 'Send reminder'}
          </Button>
          <Button size={size} variant="ghost" onClick={() => setConfirming(false)} disabled={pending} autoFocus>
            Cancel
          </Button>
        </div>
      ) : (
        <Button size={size} variant="outline" onClick={() => setConfirming(true)} disabled={!!disabledReason} aria-describedby={disabledReason ? id : undefined}>
          {label}
        </Button>
      )}
      {disabledReason && !confirming && (
        <p id={id} className="max-w-xs text-xs text-muted-foreground">
          {disabledReason}
        </p>
      )}
      {message && (
        <p role={message.error ? 'alert' : 'status'} className={cn('text-xs', message.error ? 'text-destructive' : 'text-muted-foreground')}>
          {message.text}
        </p>
      )}
    </div>
  )
}
