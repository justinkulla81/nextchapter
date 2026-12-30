'use client'

import { useActionState, useEffect, useSyncExternalStore } from 'react'
import { SpinnerCursor } from '@/components/ui/spinner-cursor'
import { submitJourneyLead, type JourneyState } from '@/lib/leads/actions'
import { AFTER_LAYOFF_UNTAGGED, afterLayoffSource } from '@/lib/marketing/after-layoff-source'
import { QUESTIONS_START_HREF } from '@/lib/onboarding/resume-rule'

const noSubscribe = () => () => {}

/**
 * The one ask on /after-a-layoff: an email. It sends the first-week plan and goes straight into registration, with no question between
 * (November 2026: 8 people left an email this way and 7 finished registering). `homeState` is the state shown in the plan beside the form.
 */
export function AfterLayoffForm({ homeState }: { homeState: string }) {
  // Read from the address rather than useSearchParams, so the form is in the page's HTML and does not pop in after it loads.
  const query = useSyncExternalStore(noSubscribe, () => window.location.search, () => null)
  const source = query === null ? AFTER_LAYOFF_UNTAGGED : afterLayoffSource(new URLSearchParams(query).get('utm_source'))
  const next = `${QUESTIONS_START_HREF}&from=${encodeURIComponent(source)}`
  const [state, action, pending] = useActionState<JourneyState, FormData>(submitJourneyLead, undefined)

  // The registration page fills in "laid off" from the source on the link, and the cookie the action set prefills their email there.
  // A full page load, not the router: registration is on another host, which the router cannot fetch from.
  useEffect(() => {
    if (state?.done && query !== null) window.location.replace(next)
  }, [state, query, next])

  if (state?.done) {
    return (
      <p role="status" className="rounded-2xl bg-white p-5 text-base font-semibold text-ink">
        Got it. Opening your next step…{' '}
        <a href={next} className="text-brand underline underline-offset-4">Continue</a>
      </p>
    )
  }

  return (
    <form action={action} noValidate>
      <SpinnerCursor active={pending} />
      <input type="hidden" name="situation" value="laid-off" />
      <input type="hidden" name="source" value={source} />
      <input type="hidden" name="homeState" value={homeState} />
      <div className="hidden" aria-hidden>
        <label htmlFor="fired-website">Website</label>
        <input id="fired-website" name="website" type="text" tabIndex={-1} autoComplete="off" />
      </div>
      <div className="flex flex-col gap-3 sm:flex-row">
        <label className="sr-only" htmlFor="fired-email">Email address</label>
        <input
          id="fired-email"
          name="email"
          type="email"
          inputMode="email"
          autoComplete="email"
          maxLength={200}
          defaultValue={state?.email}
          placeholder="you@example.com"
          aria-invalid={state?.error ? true : undefined}
          aria-describedby={state?.error ? 'fired-error' : undefined}
          className="h-16 w-full min-w-0 rounded-full border border-border bg-white px-7 text-lg text-ink shadow-sm"
        />
        <button type="submit" disabled={pending} className="inline-flex h-16 shrink-0 items-center justify-center rounded-full bg-action px-8 text-lg font-semibold text-action-foreground hover:brightness-95">
          {pending ? 'Starting…' : 'Start my plan'}
        </button>
      </div>
      {state?.error && <p id="fired-error" role="alert" className="mt-3 text-sm font-medium text-destructive">{state.error}</p>}
    </form>
  )
}
